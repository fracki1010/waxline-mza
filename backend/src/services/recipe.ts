import type { ProductDoc } from "../models/product.js";
import type { RecipeLine } from "../models/service.js";
import type { SaleConsumption } from "../models/sale.js";
import type { VehicleTypeDoc } from "../models/vehicle-type.js";
import { autoEquivalents, fromMilli, toMilli, unitsFor } from "./consumption.js";

export interface ProductInfo {
  unitCost: number | null; // whole pesos
  yieldAutos: string | null; // 3-decimal string, null when the product has no yield
}

export interface RecipeContext {
  products: Map<string, ProductInfo>;
  weights: Record<string, string>; // vehicle type id → weight as a 3-decimal string
}

export interface RecipeView {
  recipe: Array<Record<string, unknown>>;
  cost: number | null; // whole pesos; null when any part of the cost is unknown
  costKnown: boolean;
}

export interface RecipeConsumption {
  items: SaleConsumption[] | null; // null when an amount cannot be computed (no yield, unknown weight)
  lineCost: number | null; // whole pesos for the whole line; null while any unit cost is unknown
}

interface RecipeModels {
  products: { list(): Promise<ProductDoc[]> };
  vehicleTypes: { list(): Promise<VehicleTypeDoc[]> };
}

// Loads what the recipe math needs: product costs and yields, vehicle weights.
export async function loadRecipeContext(models: RecipeModels): Promise<RecipeContext> {
  const [productDocs, typeDocs] = await Promise.all([
    models.products.list(),
    models.vehicleTypes.list(),
  ]);
  return {
    products: new Map(
      productDocs.map((p) => [
        p._id.toHexString(),
        {
          unitCost: p.unitCost ?? null,
          yieldAutos: p.yieldAutos ? p.yieldAutos.toString() : null,
        },
      ]),
    ),
    weights: Object.fromEntries(typeDocs.map((t) => [t._id.toHexString(), t.weight.toString()])),
  };
}

// Amount of product used per job, or null while it cannot be computed (no yield, unknown weight).
function amountOf(line: RecipeLine, ctx: RecipeContext): string | null {
  if (line.mode === "direct") return fromMilli(toMilli(line.amount.toString()));
  const product = ctx.products.get(line.productId.toHexString());
  if (!product?.yieldAutos) return null;
  try {
    return unitsFor(autoEquivalents(line.counts, ctx.weights), product.yieldAutos);
  } catch {
    return null;
  }
}

// Cost = Σ amount × unit cost, rounded half-up to whole pesos (money rule).
export function evaluateRecipe(lines: RecipeLine[], ctx: RecipeContext): RecipeView {
  let totalMilli = 0n;
  let known = true;
  const recipe = lines.map((line) => {
    const productId = line.productId.toHexString();
    const amount = amountOf(line, ctx);
    const unitCost = ctx.products.get(productId)?.unitCost ?? null;
    if (amount === null || unitCost === null) {
      known = false;
    } else {
      totalMilli += toMilli(amount) * BigInt(unitCost);
    }
    const base = { productId, mode: line.mode, amount };
    return line.mode === "vehicles" ? { ...base, counts: line.counts } : base;
  });
  return {
    recipe,
    costKnown: known,
    cost: known ? Number((totalMilli + 500n) / 1000n) : null,
  };
}

// What one sold service line takes from stock: each recipe amount times the quantity, frozen for the sale.
export function consumeRecipe(
  lines: RecipeLine[],
  ctx: RecipeContext,
  quantity: number,
): RecipeConsumption {
  const items: SaleConsumption[] = [];
  let totalMilli = 0n;
  let known = true;
  for (const line of lines) {
    const amount = amountOf(line, ctx);
    if (amount === null) return { items: null, lineCost: null };
    const unitCost = ctx.products.get(line.productId.toHexString())?.unitCost ?? null;
    const milli = toMilli(amount) * BigInt(quantity);
    items.push({ productId: line.productId, amount: fromMilli(milli), unitCost });
    if (unitCost === null) known = false;
    else totalMilli += milli * BigInt(unitCost);
  }
  return { items, lineCost: known ? Number((totalMilli + 500n) / 1000n) : null };
}

// An appointment is one vehicle of its type: vehicle-unit lines count that single vehicle.
export function projectRecipe(lines: RecipeLine[], vehicleTypeId: string): RecipeLine[] {
  return lines.map((line) =>
    line.mode === "vehicles" ? { ...line, counts: { [vehicleTypeId]: 1 } } : line,
  );
}
