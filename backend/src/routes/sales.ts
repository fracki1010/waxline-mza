import { Router, type Request } from "express";
import { ObjectId } from "mongodb";
import { sendError } from "../middleware/errors.js";
import {
  PAYMENT_CHANNELS,
  type PaymentChannel,
  type SaleConsumption,
  type SaleDoc,
  type SaleLine,
  type SalePayment,
} from "../models/sale.js";
import { isDuplicateKey, parseClientId } from "../models/client-id.js";
import { consumeRecipe, loadRecipeContext, type RecipeContext } from "../services/recipe.js";
import { marginOf } from "../services/margin.js";

const HEX24 = /^[0-9a-f]{24}$/i;
const MAX_LINES = 50;
const MAX_QUANTITY = 999;

function saleJson(doc: SaleDoc) {
  return {
    id: doc._id.toHexString(),
    customerId: doc.customerId.toHexString(),
    vehicleId: doc.vehicleId.toHexString(),
    appointmentId: doc.appointmentId?.toHexString() ?? null,
    lines: doc.lines.map((line) => ({
      kind: line.kind,
      refId: line.refId.toHexString(),
      name: line.name,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      lineCost: line.lineCost ?? null,
      consumption: (line.consumption ?? []).map((c) => ({
        productId: c.productId.toHexString(),
        amount: c.amount,
        unitCost: c.unitCost,
      })),
    })),
    total: doc.total,
    cost: doc.cost ?? null,
    costKnown: doc.costKnown ?? false,
    margin: marginOf(doc.total, doc.cost ?? null),
    payment: doc.payment ?? null,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
  };
}

function parseId(value: unknown): ObjectId | null {
  return typeof value === "string" && HEX24.test(value) ? new ObjectId(value) : null;
}

function parseQuantity(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_QUANTITY
    ? value
    : null;
}

// undefined: not sent; null: sent but not a valid payment; otherwise only the known fields.
function parsePayment(value: unknown): SalePayment | undefined | null {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { method, channel } = value as Record<string, unknown>;
  if (method === "cash") return channel === undefined ? { method } : null;
  if (method === "transfer" && PAYMENT_CHANNELS.includes(channel as PaymentChannel)) {
    return { method, channel: channel as PaymentChannel };
  }
  return null;
}

// One stock movement of a sale: a product line sells its quantity, a service line takes its recipe.
interface Take {
  productId: ObjectId;
  amount: number;
}

function takesOf(lines: SaleLine[]): Take[] {
  return lines.flatMap((line) =>
    line.kind === "product"
      ? [{ productId: line.refId, amount: line.quantity }]
      : (line.consumption ?? []).map((c: SaleConsumption) => ({
          productId: c.productId,
          amount: Number(c.amount),
        })),
  );
}

export function createSalesRouter(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { sales } = res.locals.services;
    const from = typeof req.query.from === "string" ? new Date(req.query.from) : null;
    const to = typeof req.query.to === "string" ? new Date(req.query.to) : null;
    if (!from || !to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      sendError(res, 400, "VALIDATION_ERROR", "Send a from and a to date, with from before to.");
      return;
    }
    const docs = await sales.list(from, to);
    res.json({ sales: docs.map(saleJson) });
  });

  router.get("/:id", async (req: Request, res) => {
    const id = parseId(req.params.id);
    const doc = id === null ? null : await res.locals.services.sales.findById(id);
    if (doc === null) {
      sendError(res, 404, "NOT_FOUND", "Sale not found.");
      return;
    }
    res.json(saleJson(doc));
  });

  router.post("/", async (req, res) => {
    const services = res.locals.services;
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const customerId = parseId(raw.customerId);
    const vehicleId = parseId(raw.vehicleId);
    const appointmentId = raw.appointmentId === undefined ? undefined : parseId(raw.appointmentId);
    if (
      customerId === null ||
      vehicleId === null ||
      appointmentId === null ||
      !Array.isArray(raw.lines)
    ) {
      sendError(res, 400, "VALIDATION_ERROR", "Customer, vehicle and lines are required.");
      return;
    }
    if (raw.lines.length === 0 || raw.lines.length > MAX_LINES) {
      sendError(res, 400, "VALIDATION_ERROR", "A sale needs between 1 and 50 lines.");
      return;
    }
    const clientId = parseClientId(raw.clientId);
    if (clientId === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Client id must be a UUID.");
      return;
    }
    const payment = parsePayment(raw.payment);
    if (payment === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Payment must be cash or a transfer with a channel.");
      return;
    }
    // A replayed offline sale returns the sale created first. It takes no stock again.
    const replayed = clientId ? await services.sales.findByClientId(clientId) : null;
    if (replayed !== null) {
      res.json(saleJson(replayed));
      return;
    }

    const customer = await services.customers.findById(customerId);
    if (customer === null) {
      sendError(res, 404, "NOT_FOUND", "Customer not found.");
      return;
    }
    const owned = await services.customers.vehiclesOf([customerId]);
    if (!owned.some((v) => v._id.equals(vehicleId))) {
      sendError(res, 404, "NOT_FOUND", "Vehicle not found for this customer.");
      return;
    }

    // Validate every line before touching stock, so a bad line never leaves a half-made sale.
    let ctx: RecipeContext | null = null;
    const lines: SaleLine[] = [];
    for (const item of raw.lines as Record<string, unknown>[]) {
      const refId = parseId(item.refId);
      const quantity = parseQuantity(item.quantity);
      if (
        refId === null ||
        quantity === null ||
        (item.kind !== "service" && item.kind !== "product")
      ) {
        sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Each line needs a kind, an id and a quantity from 1 to 999.",
        );
        return;
      }
      if (item.kind === "service") {
        const service = await services.serviceCatalog.findById(refId);
        if (service === null) {
          sendError(res, 404, "NOT_FOUND", "Service not found.");
          return;
        }
        if (!service.active) {
          sendError(res, 409, "INACTIVE_SERVICE", "This service is no longer offered.");
          return;
        }
        if (service.price === undefined) {
          sendError(res, 400, "VALIDATION_ERROR", `${service.name} has no price yet.`);
          return;
        }
        ctx ??= await loadRecipeContext(services);
        const { items, lineCost } = consumeRecipe(service.recipe ?? [], ctx, quantity);
        if (items === null) {
          sendError(
            res,
            400,
            "VALIDATION_ERROR",
            `${service.name} has a recipe that cannot be computed yet.`,
          );
          return;
        }
        lines.push({
          kind: "service",
          refId,
          name: service.name,
          quantity,
          unitPrice: service.price,
          lineTotal: service.price * quantity,
          consumption: items,
          lineCost,
        });
      } else {
        const product = await services.products.findById(refId);
        if (product === null) {
          sendError(res, 404, "NOT_FOUND", "Product not found.");
          return;
        }
        if (!product.active || product.archivedAt !== undefined) {
          sendError(res, 409, "INACTIVE_PRODUCT", "This product is no longer sold.");
          return;
        }
        lines.push({
          kind: "product",
          refId,
          name: product.name,
          quantity,
          unitPrice: product.price,
          lineTotal: product.price * quantity,
          lineCost: product.unitCost == null ? null : product.unitCost * quantity,
        });
      }
    }

    const takes = takesOf(lines);

    // Stock first: each take is a conditional update. If one fails, the earlier ones are given back.
    const taken: Take[] = [];
    const giveBack = async () => {
      for (const take of taken) {
        await services.products.adjust(
          take.productId,
          take.amount,
          res.locals.staff.id,
          res.locals.now,
        );
      }
    };
    for (const take of takes) {
      const result = await services.products.adjust(
        take.productId,
        -take.amount,
        res.locals.staff.id,
        res.locals.now,
      );
      if (result.status !== "ok") {
        await giveBack();
        if (result.status === "not_found") {
          sendError(res, 404, "NOT_FOUND", "Product not found.");
        } else {
          const name = (await services.products.findById(take.productId))?.name ?? "a product";
          sendError(res, 409, "INSUFFICIENT_STOCK", `Not enough stock of ${name}.`);
        }
        return;
      }
      taken.push(take);
    }

    try {
      const total = lines.reduce((sum, line) => sum + line.lineTotal, 0);
      const costKnown = lines.every((line) => line.lineCost != null);
      const doc = await services.sales.insert(
        {
          customerId,
          vehicleId,
          ...(appointmentId ? { appointmentId } : {}),
          ...(clientId ? { clientId } : {}),
          ...(payment ? { payment } : {}),
          lines,
          total,
          cost: costKnown ? lines.reduce((sum, line) => sum + (line.lineCost ?? 0), 0) : null,
          costKnown,
        },
        res.locals.staff.id,
        res.locals.now,
      );
      res.status(201).json(saleJson(doc));
    } catch (error) {
      await giveBack();
      // Two identical sales raced: the unique client id kept one, and this request's stock is given back above.
      const winner =
        clientId && isDuplicateKey(error) ? await services.sales.findByClientId(clientId) : null;
      if (winner === null) throw error;
      res.json(saleJson(winner));
    }
  });

  router.post("/:id/cancel", async (req: Request, res) => {
    const services = res.locals.services;
    const id = parseId(req.params.id);
    if (id === null) {
      sendError(res, 404, "NOT_FOUND", "Sale not found.");
      return;
    }
    const result = await services.sales.cancel(id, res.locals.staff.id, res.locals.now);
    if (result.status === "not_found") {
      sendError(res, 404, "NOT_FOUND", "Sale not found.");
      return;
    }
    if (result.status === "already_cancelled") {
      sendError(res, 409, "ALREADY_CANCELLED", "This sale is already cancelled.");
      return;
    }
    // Gives back what the sale took at sale time (the snapshot), not what the recipe says today.
    // A failed increment does not stop the others; the sale id is logged so the stock can be fixed by hand.
    for (const take of takesOf(result.doc.lines)) {
      const restored = await services.products.adjust(
        take.productId,
        take.amount,
        res.locals.staff.id,
        res.locals.now,
      );
      if (restored.status !== "ok") {
        console.error(
          `Sale ${id.toHexString()} cancelled but stock was not restored for product ${take.productId.toHexString()}.`,
        );
      }
    }
    res.json(saleJson(result.doc));
  });

  return router;
}
