import { Router } from "express";
import { Decimal128, ObjectId } from "mongodb";
import { sendError } from "../middleware/errors.js";
import type { VehicleTypeDoc } from "../models/vehicle-type.js";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_NAME = 30;
const MAX_WEIGHT = 10;

function formatWeight(weight: Decimal128): string {
  return Number(weight.toString()).toFixed(3);
}

function toJson(doc: VehicleTypeDoc) {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    weight: formatWeight(doc.weight),
    active: doc.active,
  };
}

function parseText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
}

// Greater than 0 and at most 10, with up to 3 decimals (spec: vehicle types and weights).
function parseWeight(value: unknown): Decimal128 | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (Number(value.toFixed(3)) !== value) return null;
  if (value <= 0 || value > MAX_WEIGHT) return null;
  return Decimal128.fromString(value.toFixed(3));
}

export function createVehicleTypesRouter(): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    const { vehicleTypes } = res.app.locals.services;
    await vehicleTypes.ensureDefault(res.locals.staff.id, res.locals.now);
    const docs = await vehicleTypes.list();
    res.json({ vehicleTypes: docs.map(toJson) });
  });

  router.post("/", async (req, res) => {
    const { vehicleTypes } = req.app.locals.services;
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const name = parseText(raw.name, MAX_NAME);
    if (name === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Name is required.");
      return;
    }
    const weight = parseWeight(raw.weight);
    if (weight === null) {
      sendError(res, 400, "INVALID_WEIGHT", "Weight must be more than 0 and at most 10.");
      return;
    }
    const doc = await vehicleTypes.insert({ name, weight }, res.locals.staff.id, res.locals.now);
    res.status(201).json(toJson(doc));
  });

  router.patch("/:id", async (req, res) => {
    const { vehicleTypes } = req.app.locals.services;
    if (!HEX24.test(req.params.id)) {
      sendError(res, 404, "NOT_FOUND", "Vehicle type not found.");
      return;
    }
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const changes: { weight?: Decimal128; active?: boolean } = {};
    if ("weight" in raw) {
      const weight = parseWeight(raw.weight);
      if (weight === null) {
        sendError(res, 400, "INVALID_WEIGHT", "Weight must be more than 0 and at most 10.");
        return;
      }
      changes.weight = weight;
    }
    if ("active" in raw) {
      if (typeof raw.active !== "boolean") {
        sendError(res, 400, "VALIDATION_ERROR", "Active must be true or false.");
        return;
      }
      changes.active = raw.active;
    }
    if (Object.keys(changes).length === 0) {
      sendError(res, 400, "VALIDATION_ERROR", "Send a field to change.");
      return;
    }
    const doc = await vehicleTypes.update(
      new ObjectId(req.params.id),
      changes,
      res.locals.staff.id,
      res.locals.now,
    );
    if (doc === null) {
      sendError(res, 404, "NOT_FOUND", "Vehicle type not found.");
      return;
    }
    res.json(toJson(doc));
  });

  return router;
}
