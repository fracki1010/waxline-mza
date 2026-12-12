import { Router, type Request } from "express";
import { Decimal128, ObjectId } from "mongodb";
import { sendError } from "../middleware/errors.js";
import {
  SERVICE_CATEGORIES,
  type RecipeLine,
  type ServiceCategory,
  type ServiceDoc,
  type ServiceFields,
} from "../models/service.js";
import { evaluateRecipe, loadRecipeContext, type RecipeContext } from "../services/recipe.js";
import { marginOf } from "../services/margin.js";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_NAME = 100;
const MAX_PRICE = 1_000_000_000;
const MAX_DURATION = 1440; // one day, in minutes
const MAX_LINES = 20;
const MAX_COUNT = 999;
const MAX_AMOUNT = 1_000_000;

function isDecimal3(value: number): boolean {
  return Number.isFinite(value) && Number(value.toFixed(3)) === value;
}

function contextFor(req: Request): Promise<RecipeContext> {
  return loadRecipeContext(req.app.locals.services);
}

function toJson(doc: ServiceDoc, ctx: RecipeContext) {
  const view = evaluateRecipe(doc.recipe ?? [], ctx);
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    active: doc.active,
    price: doc.price ?? null,
    category: doc.category ?? null,
    durationMinutes: doc.durationMinutes ?? null,
    margin: doc.price === undefined ? null : marginOf(doc.price, view.cost),
    recipe: view.recipe,
    cost: view.cost,
    costKnown: view.costKnown,
  };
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

// Returns one of the known categories, or null when the input is anything else.
function parseCategory(value: unknown): ServiceCategory | null {
  return SERVICE_CATEGORIES.find((category) => category === value) ?? null;
}

// Returns whole minutes between 1 and one day, or null when the input is anything else.
function parseDuration(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 1 && value <= MAX_DURATION ? value : null;
}

// One recipe line: an active product plus either a direct amount or vehicle counts over active types.
async function parseLine(
  item: unknown,
  req: Request,
  by: string,
  now: Date,
): Promise<RecipeLine | null> {
  const { products, vehicleTypes } = req.app.locals.services;
  const raw = (item ?? {}) as Record<string, unknown>;
  if (typeof raw.productId !== "string" || !HEX24.test(raw.productId)) return null;
  const product = await products.findById(new ObjectId(raw.productId));
  if (product === null || !product.active) return null;
  const productId = product._id;

  if (raw.mode === "direct") {
    if (typeof raw.amount !== "number" || !isDecimal3(raw.amount)) return null;
    if (raw.amount < 0 || raw.amount > MAX_AMOUNT) return null;
    return { productId, mode: "direct", amount: Decimal128.fromString(raw.amount.toFixed(3)) };
  }

  if (raw.mode === "vehicles") {
    // Vehicle units convert through the product's yield (decision D2): without one the amount is undefined.
    if (product.yieldAutos == null) return null;
    if (typeof raw.counts !== "object" || raw.counts === null || Array.isArray(raw.counts)) {
      return null;
    }
    const entries = Object.entries(raw.counts as Record<string, unknown>);
    if (entries.length === 0) return null;
    const counts: Record<string, number> = {};
    for (const [typeId, count] of entries) {
      if (!HEX24.test(typeId)) return null;
      const type = await vehicleTypes.resolve(typeId, by, now);
      if (type === null) return null;
      if (typeof count !== "number" || !Number.isInteger(count)) return null;
      if (count < 0 || count > MAX_COUNT) return null;
      counts[typeId] = count;
    }
    return { productId, mode: "vehicles", counts };
  }

  return null;
}

export function createServicesRouter(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { serviceCatalog } = req.app.locals.services;
    const ctx = await contextFor(req);
    const docs = await serviceCatalog.list();
    res.json({ services: docs.map((doc) => toJson(doc, ctx)) });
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
    res.status(201).json(toJson(doc, await contextFor(req)));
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
    res.json(toJson(doc, await contextFor(req)));
  });

  // The recipe is sent whole; each line is validated before anything is saved.
  router.put("/:id/recipe", async (req, res) => {
    const { serviceCatalog } = req.app.locals.services;
    if (!HEX24.test(req.params.id)) {
      sendError(res, 404, "NOT_FOUND", "Service not found.");
      return;
    }
    const raw = (req.body ?? {}) as { lines?: unknown };
    if (!Array.isArray(raw.lines) || raw.lines.length > MAX_LINES) {
      sendError(res, 400, "VALIDATION_ERROR", "Send a recipe of up to 20 lines.");
      return;
    }
    const lines: RecipeLine[] = [];
    const seen = new Set<string>();
    for (const item of raw.lines as unknown[]) {
      const line = await parseLine(item, req, res.locals.staff.id, res.locals.now);
      if (line === null) {
        sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Each line needs an active product and a valid amount or vehicle counts.",
        );
        return;
      }
      const key = line.productId.toHexString();
      if (seen.has(key)) {
        sendError(res, 400, "VALIDATION_ERROR", "A product can appear only once in a recipe.");
        return;
      }
      seen.add(key);
      lines.push(line);
    }
    const doc = await serviceCatalog.setRecipe(
      new ObjectId(req.params.id),
      lines,
      res.locals.staff.id,
      res.locals.now,
    );
    if (doc === null) {
      sendError(res, 404, "NOT_FOUND", "Service not found.");
      return;
    }
    res.json(toJson(doc, await contextFor(req)));
  });

  return router;
}
