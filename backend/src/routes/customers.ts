import { Router } from "express";
import { ObjectId } from "mongodb";
import { sendError } from "../middleware/errors.js";
import type { CustomerDoc, VehicleDoc } from "../models/customer.js";
import { isDuplicateKey, parseClientId } from "../models/client-id.js";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_TEXT = 100;
const MAX_SEARCH = 100;

function parseText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
}

function vehicleJson(vehicle: VehicleDoc) {
  return {
    id: vehicle._id.toHexString(),
    plate: vehicle.plate,
    model: vehicle.model,
    vehicleTypeId: vehicle.vehicleTypeId?.toHexString() ?? null,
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

export function createCustomersRouter(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { customers } = req.app.locals.services;
    const term = typeof req.query.q === "string" ? req.query.q.trim().slice(0, MAX_SEARCH) : "";
    const found = term.length > 0 ? await customers.search(term) : await customers.list();
    const json = await withVehicles(found, (ids) => customers.vehiclesOf(ids));
    res.json({ customers: json });
  });

  router.post("/", async (req, res) => {
    const { customers } = req.app.locals.services;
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
    const { customers, sales, appointments, serviceCatalog } = req.app.locals.services;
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
    const washes = done.reduce(
      (sum, doc) =>
        sum +
        doc.lines
          .filter((line) => line.kind === "service")
          .reduce((count, line) => count + line.quantity, 0),
      0,
    );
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
        washes,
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
    const { customers } = req.app.locals.services;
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
    const model = parseText(raw.model, MAX_TEXT);
    if (plate === null || model === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Plate and model are required.");
      return;
    }
    const vehicleTypeId = await req.app.locals.services.vehicleTypes.resolve(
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
        { plate, model, vehicleTypeId },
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

  return router;
}
