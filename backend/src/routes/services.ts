import { Router } from "express";
import { ObjectId } from "mongodb";
import { sendError } from "../middleware/errors.js";
import {
  SERVICE_CATEGORIES,
  type ServiceCategory,
  type ServiceDoc,
  type ServiceFields,
} from "../models/service.js";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_NAME = 100;
const MAX_PRICE = 1_000_000_000;
const MAX_DURATION = 1440; // one day, in minutes

function toJson(doc: ServiceDoc) {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    active: doc.active,
    price: doc.price ?? null,
    category: doc.category ?? null,
    durationMinutes: doc.durationMinutes ?? null,
  };
}

// Returns one of the known categories, or null when the input is anything else.
function parseCategory(value: unknown): ServiceCategory | null {
  return SERVICE_CATEGORIES.find((category) => category === value) ?? null;
}

// Returns whole minutes between 1 and one day, or null when the input is anything else.
function parseDuration(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 1 && value <= MAX_DURATION ? value : null;
}

// Returns the trimmed name, or null when the input is missing, empty, too long or not text.
function parseName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length > 0 && name.length <= MAX_NAME ? name : null;
}

// Returns whole pesos, or null when the input is not a whole, non-negative number.
function parsePrice(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 0 && value <= MAX_PRICE ? value : null;
}

export function createServicesRouter(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { serviceCatalog } = req.app.locals.services;
    const docs = await serviceCatalog.list();
    res.json({ services: docs.map(toJson) });
  });

  router.post("/", async (req, res) => {
    const { serviceCatalog } = req.app.locals.services;
    const raw = (req.body ?? {}) as {
      name?: unknown;
      price?: unknown;
      category?: unknown;
      durationMinutes?: unknown;
    };
    const name = parseName(raw.name);
    if (name === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Service name is required.");
      return;
    }
    const price = raw.price === undefined ? undefined : parsePrice(raw.price);
    if (price === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Price must be whole pesos.");
      return;
    }
    const category = raw.category === undefined ? undefined : parseCategory(raw.category);
    if (category === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Category must be lavados or detailing.");
      return;
    }
    const durationMinutes =
      raw.durationMinutes === undefined ? undefined : parseDuration(raw.durationMinutes);
    if (durationMinutes === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Duration must be whole minutes, up to one day.");
      return;
    }
    const doc = await serviceCatalog.insert(
      {
        name,
        ...(price === undefined ? {} : { price }),
        ...(category === undefined ? {} : { category }),
        ...(durationMinutes === undefined ? {} : { durationMinutes }),
      },
      res.locals.staff.id,
      res.locals.now,
    );
    res.status(201).json(toJson(doc));
  });

  router.patch("/:id", async (req, res) => {
    const { serviceCatalog } = req.app.locals.services;
    if (!HEX24.test(req.params.id)) {
      sendError(res, 404, "NOT_FOUND", "Service not found.");
      return;
    }
    const raw = (req.body ?? {}) as {
      name?: unknown;
      active?: unknown;
      price?: unknown;
      category?: unknown;
      durationMinutes?: unknown;
    };
    const changes: ServiceFields = {};
    if ("name" in raw) {
      const name = parseName(raw.name);
      if (name === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Service name is required.");
        return;
      }
      changes.name = name;
    }
    if ("active" in raw) {
      if (typeof raw.active !== "boolean") {
        sendError(res, 400, "VALIDATION_ERROR", "Active must be true or false.");
        return;
      }
      changes.active = raw.active;
    }
    if ("price" in raw) {
      const price = parsePrice(raw.price);
      if (price === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Price must be whole pesos.");
        return;
      }
      changes.price = price;
    }
    if ("category" in raw) {
      const category = parseCategory(raw.category);
      if (category === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Category must be lavados or detailing.");
        return;
      }
      changes.category = category;
    }
    if ("durationMinutes" in raw) {
      const durationMinutes = parseDuration(raw.durationMinutes);
      if (durationMinutes === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Duration must be whole minutes, up to one day.");
        return;
      }
      changes.durationMinutes = durationMinutes;
    }
    if (Object.keys(changes).length === 0) {
      sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Send a name, an active flag, a price, a category or a duration.",
      );
      return;
    }
    const doc = await serviceCatalog.update(
      new ObjectId(req.params.id),
      changes,
      res.locals.staff.id,
      res.locals.now,
    );
    if (doc === null) {
      sendError(res, 404, "NOT_FOUND", "Service not found.");
      return;
    }
    res.json(toJson(doc));
  });

  return router;
}
