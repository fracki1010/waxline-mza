import express, { Router, type Request, type RequestHandler, type Response } from "express";
import { ObjectId } from "mongodb";
import { sendError } from "../middleware/errors.js";
import { MAX_PHOTOS, type CustomerDoc, type VehicleDoc } from "../models/customer.js";
import { isDuplicateKey, parseClientId } from "../models/client-id.js";
import { cleanPhoto, MAX_PHOTO_BYTES } from "../services/clean-photo.js";
import { PhotoStoreError, type PhotoStore } from "../services/photo-store.js";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_TEXT = 100;
const MAX_NAME = 60;
const MAX_DESCRIPTION = 500;
const MAX_SEARCH = 100;

function parseText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
}

// Left out or blank is "" (not given); anything else must be text within the limit, else null.
function parseOptional(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length <= max ? text : null;
}

function vehicleJson(vehicle: VehicleDoc) {
  return {
    id: vehicle._id.toHexString(),
    plate: vehicle.plate,
    name: vehicle.name ?? null,
    model: vehicle.model,
    description: vehicle.description ?? "",
    vehicleTypeId: vehicle.vehicleTypeId?.toHexString() ?? null,
    photos: (vehicle.photos ?? []).map((photo) => ({ id: photo.id })),
  };
}

// Each customer comes back with its vehicles, so one search answers "who is this and what do they drive".
async function withVehicles(
  customers: CustomerDoc[],
  lookup: (ids: ObjectId[]) => Promise<VehicleDoc[]>,
) {
  const ids = customers.map((c) => c._id);
  const owned = ids.length > 0 ? await lookup(ids) : [];
  return customers.map((c) => ({
    id: c._id.toHexString(),
    name: c.name,
    phone: c.phone,
    vehicles: owned.filter((v) => v.customerId.equals(c._id)).map(vehicleJson),
  }));
}

// Runs a photo route with the store, or answers 424 when there is none or it fails.
// The store's error carries no detail, so nothing of Cloudinary reaches the answer or the log.
function withStore(
  photos: PhotoStore | undefined,
  run: (store: PhotoStore, req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return async (req, res) => {
    try {
      if (photos === undefined) throw new PhotoStoreError();
      await run(photos, req, res);
    } catch (error) {
      if (!(error instanceof PhotoStoreError)) throw error;
      console.error("Photo store request failed.");
      sendError(res, 424, "PHOTOS_UNAVAILABLE", "Photos are not available right now.");
    }
  };
}

export function createCustomersRouter(photos?: PhotoStore): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { customers } = res.locals.services;
    const term = typeof req.query.q === "string" ? req.query.q.trim().slice(0, MAX_SEARCH) : "";
    const found = term.length > 0 ? await customers.search(term) : await customers.list();
    const json = await withVehicles(found, (ids) => customers.vehiclesOf(ids));
    res.json({ customers: json });
  });

  router.post("/", async (req, res) => {
    const { customers } = res.locals.services;
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const clientId = parseClientId(raw.clientId);
    if (clientId === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Client id must be a UUID.");
      return;
    }
    // A replayed offline write returns the customer created the first time, with 200 and no new row.
    const replayed = clientId ? await customers.findByClientId(clientId) : null;
    if (replayed !== null) {
      const [json] = await withVehicles([replayed], (ids) => customers.vehiclesOf(ids));
      res.json(json);
      return;
    }
    const name = parseText(raw.name, MAX_TEXT);
    const phone = parseText(raw.phone, MAX_TEXT);
    if (name === null || phone === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Name and phone are required.");
      return;
    }
    let doc: CustomerDoc;
    try {
      doc = await customers.insert({ name, phone }, res.locals.staff.id, res.locals.now, clientId);
    } catch (error) {
      const winner =
        clientId && isDuplicateKey(error) ? await customers.findByClientId(clientId) : null;
      if (winner === null) throw error;
      const [json] = await withVehicles([winner], (ids) => customers.vehiclesOf(ids));
      res.json(json);
      return;
    }
    res
      .status(201)
      .json({ id: doc._id.toHexString(), name: doc.name, phone: doc.phone, vehicles: [] });
  });

  // One customer with what they drive, what they bought and what is booked for their plates.
  // Stats cover the latest sales the list returns, which is capped by the sales model.
  router.get("/:id", async (req, res) => {
    const { customers, sales, appointments, serviceCatalog } = res.locals.services;
    if (!HEX24.test(req.params.id)) {
      sendError(res, 404, "NOT_FOUND", "Customer not found.");
      return;
    }
    const customerId = new ObjectId(req.params.id);
    const customer = await customers.findById(customerId);
    if (customer === null) {
      sendError(res, 404, "NOT_FOUND", "Customer not found.");
      return;
    }
    const vehicles = (await customers.vehiclesOf([customerId])).map(vehicleJson);
    const plateById = new Map(vehicles.map((v) => [v.id, v.plate]));

    const docs = await sales.listByCustomer(customerId);
    const done = docs.filter((doc) => doc.status === "active");
    const spent = done.reduce((sum, doc) => sum + doc.total, 0);

    const booked = await appointments.listByPlates(vehicles.map((v) => v.plate));
    const names = await serviceCatalog.findNames(booked.map((a) => a.serviceId));

    res.json({
      customer: {
        id: customer._id.toHexString(),
        name: customer.name,
        phone: customer.phone,
        vehicles,
      },
      stats: {
        salesCount: done.length,
        spent,
        lastVisit: done[0]?.createdAt.toISOString() ?? null,
      },
      sales: docs.map((doc) => ({
        id: doc._id.toHexString(),
        createdAt: doc.createdAt.toISOString(),
        status: doc.status,
        total: doc.total,
        vehiclePlate: plateById.get(doc.vehicleId.toHexString()) ?? null,
        lines: doc.lines.map((line) => ({
          kind: line.kind,
          name: line.name,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        })),
      })),
      appointments: booked.map((a) => ({
        id: a._id.toHexString(),
        start: a.start.toISOString(),
        end: a.end.toISOString(),
        status: a.status,
        plate: a.plate,
        model: a.model,
        serviceName: names.get(a.serviceId.toHexString()) ?? "",
      })),
    });
  });

  router.post("/:id/vehicles", async (req, res) => {
    const { customers } = res.locals.services;
    if (!HEX24.test(req.params.id)) {
      sendError(res, 404, "NOT_FOUND", "Customer not found.");
      return;
    }
    const customerId = new ObjectId(req.params.id);
    const customer = await customers.findById(customerId);
    if (customer === null) {
      sendError(res, 404, "NOT_FOUND", "Customer not found.");
      return;
    }
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const clientId = parseClientId(raw.clientId);
    if (clientId === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Client id must be a UUID.");
      return;
    }
    const replayed = clientId ? await customers.findVehicleByClientId(clientId) : null;
    if (replayed !== null) {
      res.json(vehicleJson(replayed));
      return;
    }
    const plate = parseText(raw.plate, 20);
    const name = parseOptional(raw.name, MAX_NAME);
    const model = parseOptional(raw.model, MAX_TEXT);
    const description = parseOptional(raw.description, MAX_DESCRIPTION);
    if (plate === null || name === null || model === null || description === null) {
      sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Plate is required; name, model or description is too long.",
      );
      return;
    }
    // Vehicles queued on a phone before names existed carry a model and no name.
    if (name === "" && model === "") {
      sendError(res, 400, "VALIDATION_ERROR", "Name or model is required.");
      return;
    }
    const vehicleTypeId = await res.locals.services.vehicleTypes.resolve(
      raw.vehicleTypeId,
      res.locals.staff.id,
      res.locals.now,
    );
    if (vehicleTypeId === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Vehicle type is unknown or inactive.");
      return;
    }
    let vehicle: VehicleDoc;
    try {
      vehicle = await customers.insertVehicle(
        customerId,
        { plate, name, model, description, vehicleTypeId },
        res.locals.staff.id,
        res.locals.now,
        clientId,
      );
    } catch (error) {
      const winner =
        clientId && isDuplicateKey(error) ? await customers.findVehicleByClientId(clientId) : null;
      if (winner === null) throw error;
      res.json(vehicleJson(winner));
      return;
    }
    res.status(201).json(vehicleJson(vehicle));
  });

  router.patch("/:id/vehicles/:vehicleId", async (req, res) => {
    const { customers } = res.locals.services;
    if (!HEX24.test(req.params.id) || !HEX24.test(req.params.vehicleId)) {
      sendError(res, 404, "NOT_FOUND", "Vehicle not found.");
      return;
    }
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const name = parseText(raw.name, MAX_NAME);
    const model = parseOptional(raw.model, MAX_TEXT);
    const description = parseOptional(raw.description, MAX_DESCRIPTION);
    if (name === null || model === null || description === null) {
      sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Name is required; model or description is too long.",
      );
      return;
    }
    // Plate and type are not read: appointments and stock forecasts depend on them.
    const vehicle = await customers.updateVehicle(
      new ObjectId(req.params.id),
      new ObjectId(req.params.vehicleId),
      { name, model, description },
      res.locals.staff.id,
      res.locals.now,
    );
    if (vehicle === null) {
      sendError(res, 404, "NOT_FOUND", "Vehicle not found.");
      return;
    }
    res.json(vehicleJson(vehicle));
  });

  // The ids of one photo route, or null when any is malformed: the answer is then a plain 404.
  const photoIds = (req: Request) => {
    const [id = "", vehicleId = ""] = [req.params.id, req.params.vehicleId].map(String);
    const photoId = parseClientId(req.params.photoId)?.toLowerCase();
    if (!HEX24.test(id) || !HEX24.test(vehicleId) || !photoId) return null;
    return { customerId: new ObjectId(id), vehicleId: new ObjectId(vehicleId), photoId };
  };
  const keyOf = (res: Response, ids: { vehicleId: ObjectId; photoId: string }) =>
    `waxline/${res.locals.company.id}/${ids.vehicleId.toHexString()}/${ids.photoId}`;
  const notFound = (res: Response) => sendError(res, 404, "NOT_FOUND", "Photo not found.");

  // The photo reader is on this route only and runs after the session gate that mounts this router.
  router.put(
    "/:id/vehicles/:vehicleId/photos/:photoId",
    express.raw({ type: "image/jpeg", limit: MAX_PHOTO_BYTES }),
    withStore(photos, async (store, req, res) => {
      const { customers } = res.locals.services;
      const ids = photoIds(req);
      const vehicle = ids && (await customers.findVehicle(ids.customerId, ids.vehicleId));
      if (!ids || !vehicle) return notFound(res);
      if (vehicle.photos?.some((photo) => photo.id === ids.photoId)) {
        res.json(vehicleJson(vehicle));
        return;
      }
      if ((vehicle.photos?.length ?? 0) >= MAX_PHOTOS) {
        sendError(res, 409, "PHOTO_LIMIT", `A vehicle holds up to ${MAX_PHOTOS} photos.`);
        return;
      }
      const clean = Buffer.isBuffer(req.body) ? await cleanPhoto(req.body) : null;
      if (clean === null) {
        sendError(res, 400, "INVALID_PHOTO", "The file is not a photo that can be kept.");
        return;
      }
      const key = keyOf(res, ids);
      await store.put(key, clean);
      const { customerId, vehicleId, photoId } = ids;
      const added = await customers.addPhoto(
        customerId,
        vehicleId,
        photoId,
        res.locals.staff.id,
        res.locals.now,
      );
      if (added !== null) {
        res.status(201).json(vehicleJson(added));
        return;
      }
      // Refused by the conditional update: a simultaneous request took this id or the last place.
      const current = await customers.findVehicle(customerId, vehicleId);
      if (current?.photos?.some((photo) => photo.id === photoId)) {
        res.json(vehicleJson(current));
        return;
      }
      await store.remove(key);
      sendError(res, 409, "PHOTO_LIMIT", `A vehicle holds up to ${MAX_PHOTOS} photos.`);
    }),
  );

  router.get(
    "/:id/vehicles/:vehicleId/photos/:photoId",
    withStore(photos, async (store, req, res) => {
      const ids = photoIds(req);
      const vehicle =
        ids && (await res.locals.services.customers.findVehicle(ids.customerId, ids.vehicleId));
      if (!ids || !vehicle || !vehicle.photos?.some((photo) => photo.id === ids.photoId)) {
        return notFound(res);
      }
      const bytes = await store.get(keyOf(res, ids));
      if (bytes === null) return notFound(res);
      res.set("X-Content-Type-Options", "nosniff").type("image/jpeg").send(bytes);
    }),
  );

  router.delete(
    "/:id/vehicles/:vehicleId/photos/:photoId",
    withStore(photos, async (store, req, res) => {
      const { customers } = res.locals.services;
      const ids = photoIds(req);
      const vehicle = ids && (await customers.findVehicle(ids.customerId, ids.vehicleId));
      if (!ids || !vehicle || !vehicle.photos?.some((photo) => photo.id === ids.photoId)) {
        return notFound(res);
      }
      // The store first: a photo is never reported deleted while it still exists.
      await store.remove(keyOf(res, ids));
      const updated = await customers.removePhoto(ids.customerId, ids.vehicleId, ids.photoId);
      if (updated === null) return notFound(res);
      res.json(vehicleJson(updated));
    }),
  );

  return router;
}
