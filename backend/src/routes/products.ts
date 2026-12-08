import { Router } from "express";
import { Decimal128, ObjectId } from "mongodb";
import { sendError } from "../middleware/errors.js";
import { toDecimal, type ProductDoc } from "../models/product.js";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_NAME = 100;
const MAX_UNIT = 20;
const MAX_INT = 1_000_000_000;
const MAX_REASON = 200;

// Quantities leave the API as strings with 3 decimals: never a JS float, never a Decimal128 object.
function formatQuantity(quantity: Decimal128): string {
  return Number(quantity.toString()).toFixed(3);
}

function toJson(doc: ProductDoc) {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    unit: doc.unit,
    price: doc.price,
    quantity: formatQuantity(doc.quantity),
    unitCost: doc.unitCost ?? null,
    yieldAutos: doc.yieldAutos ? formatQuantity(doc.yieldAutos) : null,
    active: doc.active,
  };
}

// A yield must be more than zero: a unit that covers no autos cannot be used in vehicle entries.
function parseYield(value: unknown): number | null {
  if (typeof value !== "number" || !isDecimal3(value)) return null;
  return value > 0 && value <= MAX_INT ? value : null;
}

// Up to 3 decimal places; the round trip rejects anything finer.
function isDecimal3(value: number): boolean {
  return Number.isFinite(value) && Number(value.toFixed(3)) === value;
}

function parseDecimal(value: unknown, min: number): number | null {
  if (typeof value !== "number" || !isDecimal3(value)) return null;
  return value >= min && value <= MAX_INT ? value : null;
}

function parseText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
}

// Empty or missing text becomes null; anything that is not text, or is too long, returns undefined.
function parseOptionalText(value: unknown, max: number): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || value.trim().length > max) return undefined;
  const text = value.trim();
  return text.length > 0 ? text : null;
}

function parseWhole(value: unknown, min: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= min && value <= MAX_INT ? value : null;
}

export function createProductsRouter(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { products } = req.app.locals.services;
    const docs = await products.listActive();
    res.json({ products: docs.map(toJson) });
  });

  router.post("/", async (req, res) => {
    const { products } = req.app.locals.services;
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const name = parseText(raw.name, MAX_NAME);
    const unit = parseText(raw.unit, MAX_UNIT);
    const price = parseWhole(raw.price, 0);
    const quantity = raw.quantity === undefined ? 0 : parseDecimal(raw.quantity, 0);
    const unitCost = raw.unitCost === undefined ? null : parseWhole(raw.unitCost, 0);
    const yieldAutos = raw.yieldAutos === undefined ? null : parseYield(raw.yieldAutos);
    if (name === null || unit === null || price === null || quantity === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Name, unit, price and quantity are required.");
      return;
    }
    if (unitCost === null && raw.unitCost !== undefined) {
      sendError(res, 400, "VALIDATION_ERROR", "Unit cost must be whole pesos.");
      return;
    }
    if (yieldAutos === null && raw.yieldAutos !== undefined) {
      sendError(res, 400, "VALIDATION_ERROR", "Yield must be more than 0 autos.");
      return;
    }
    const doc = await products.insert(
      { name, unit, price, quantity, unitCost, yieldAutos },
      res.locals.staff.id,
      res.locals.now,
    );
    res.status(201).json(toJson(doc));
  });

  router.patch("/:id", async (req, res) => {
    const { products } = req.app.locals.services;
    if (!HEX24.test(req.params.id)) {
      sendError(res, 404, "NOT_FOUND", "Product not found.");
      return;
    }
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const changes: {
      name?: string;
      unit?: string;
      price?: number;
      active?: boolean;
      unitCost?: number | null;
      yieldAutos?: Decimal128 | null;
      archivedAt?: Date;
    } = {};
    // Archiving is one-way: the product leaves the list and cannot be brought back from the app.
    if ("archived" in raw) {
      if (raw.archived !== true) {
        sendError(res, 400, "VALIDATION_ERROR", "Archived can only be set to true.");
        return;
      }
      changes.archivedAt = res.locals.now;
    }
    if ("unitCost" in raw) {
      const unitCost = parseWhole(raw.unitCost, 0);
      if (unitCost === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Unit cost must be whole pesos.");
        return;
      }
      changes.unitCost = unitCost;
    }
    if ("yieldAutos" in raw) {
      const yieldAutos = parseYield(raw.yieldAutos);
      if (yieldAutos === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Yield must be more than 0 autos.");
        return;
      }
      changes.yieldAutos = toDecimal(yieldAutos);
    }
    if ("name" in raw) {
      const name = parseText(raw.name, MAX_NAME);
      if (name === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Product name is required.");
        return;
      }
      changes.name = name;
    }
    if ("unit" in raw) {
      const unit = parseText(raw.unit, MAX_UNIT);
      if (unit === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Unit is required.");
        return;
      }
      changes.unit = unit;
    }
    if ("price" in raw) {
      const price = parseWhole(raw.price, 0);
      if (price === null) {
        sendError(res, 400, "VALIDATION_ERROR", "Price must be whole pesos.");
        return;
      }
      changes.price = price;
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
    const doc = await products.update(
      new ObjectId(req.params.id),
      changes,
      res.locals.staff.id,
      res.locals.now,
    );
    if (doc === null) {
      sendError(res, 404, "NOT_FOUND", "Product not found.");
      return;
    }
    res.json(toJson(doc));
  });

  router.post("/:id/adjust", async (req, res) => {
    const { products } = req.app.locals.services;
    if (!HEX24.test(req.params.id)) {
      sendError(res, 404, "NOT_FOUND", "Product not found.");
      return;
    }
    const body = (req.body ?? {}) as { delta?: unknown; reason?: unknown };
    const delta = body.delta;
    if (
      typeof delta !== "number" ||
      !isDecimal3(delta) ||
      delta === 0 ||
      Math.abs(delta) > MAX_INT
    ) {
      sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Delta must be a non-zero number with up to 3 decimals.",
      );
      return;
    }
    // The reason is optional; when sent it must be text of at most MAX_REASON characters.
    const reason = body.reason === undefined ? null : parseOptionalText(body.reason, MAX_REASON);
    if (reason === undefined) {
      sendError(res, 400, "VALIDATION_ERROR", "Reason must be up to 200 characters.");
      return;
    }
    const id = new ObjectId(req.params.id);
    const result = await products.adjust(id, delta, res.locals.staff.id, res.locals.now);
    if (result.status === "not_found") {
      sendError(res, 404, "NOT_FOUND", "Product not found.");
      return;
    }
    if (result.status === "insufficient") {
      sendError(res, 409, "INSUFFICIENT_STOCK", "Not enough stock for this change.");
      return;
    }
    await products.logAdjustment(
      { productId: id, delta, reason },
      res.locals.staff.id,
      res.locals.now,
    );
    res.json(toJson(result.doc));
  });

  return router;
}
