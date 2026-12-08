import { Decimal128, ObjectId, type Db } from "mongodb";

const COLLECTION = "products";
const ADJUSTMENTS = "stockAdjustments";

// Exact decimal with up to 3 places, so 1.4 shampoo is stored without float drift (O2).
export function toDecimal(value: number): Decimal128 {
  return Decimal128.fromString(value.toFixed(3));
}

export interface ProductDoc {
  _id: ObjectId;
  name: string;
  unit: string;
  price: number; // whole pesos
  quantity: Decimal128; // exact decimal, up to 3 places, never below zero
  unitCost?: number | null; // whole pesos paid per unit; null until known
  yieldAutos?: Decimal128 | null; // autos one unit covers; needed only for vehicle-unit entries
  active: boolean;
  archivedAt?: Date; // set when the product is removed from the list; old sales keep pointing at it
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export type AdjustResult =
  { status: "ok"; doc: ProductDoc } | { status: "insufficient" } | { status: "not_found" };

// Why stock was added or taken by hand. Sales and cancellations move stock too, but they are not logged here.
export interface StockAdjustmentDoc {
  _id: ObjectId;
  productId: ObjectId;
  delta: Decimal128;
  reason: string | null;
  createdBy: string;
  createdAt: Date;
}

export function createProductModel(db: Db) {
  const products = db.collection<ProductDoc>(COLLECTION);
  const adjustments = db.collection<StockAdjustmentDoc>(ADJUSTMENTS);

  return {
    async logAdjustment(
      input: { productId: ObjectId; delta: number; reason: string | null },
      by: string,
      now: Date,
    ): Promise<void> {
      await adjustments.insertOne({
        _id: new ObjectId(),
        productId: input.productId,
        delta: toDecimal(input.delta),
        reason: input.reason,
        createdBy: by,
        createdAt: now,
      });
    },

    async list(): Promise<ProductDoc[]> {
      return products.find({}).sort({ name: 1 }).toArray();
    },

    // What the product screens show: archived products are left out. Recipes and sales still read every product.
    async listActive(): Promise<ProductDoc[]> {
      return products
        .find({ archivedAt: { $exists: false } })
        .sort({ name: 1 })
        .toArray();
    },

    async findById(id: ObjectId): Promise<ProductDoc | null> {
      return products.findOne({ _id: id });
    },

    async insert(
      input: {
        name: string;
        unit: string;
        price: number;
        quantity: number;
        unitCost: number | null;
        yieldAutos: number | null;
      },
      by: string,
      now: Date,
    ): Promise<ProductDoc> {
      const doc: Omit<ProductDoc, "_id"> = {
        ...input,
        quantity: toDecimal(input.quantity),
        yieldAutos: input.yieldAutos === null ? null : toDecimal(input.yieldAutos),
        active: true,
        createdBy: by,
        updatedBy: by,
        createdAt: now,
        updatedAt: now,
      };
      const { insertedId } = await products.insertOne(doc as ProductDoc);
      return { ...doc, _id: insertedId } as ProductDoc;
    },

    // Only the given fields change. Products are never deleted, so old sales keep their name and price.
    async update(
      id: ObjectId,
      changes: {
        name?: string;
        unit?: string;
        price?: number;
        active?: boolean;
        unitCost?: number | null;
        yieldAutos?: Decimal128 | null;
        archivedAt?: Date;
      },
      by: string,
      now: Date,
    ): Promise<ProductDoc | null> {
      return products.findOneAndUpdate(
        { _id: id },
        { $set: { ...changes, updatedBy: by, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    // A removal is conditional on enough stock, so two sales can never take the same last unit.
    async adjust(id: ObjectId, delta: number, by: string, now: Date): Promise<AdjustResult> {
      const filter = delta < 0 ? { _id: id, quantity: { $gte: toDecimal(-delta) } } : { _id: id };
      const doc = await products.findOneAndUpdate(
        filter,
        { $inc: { quantity: toDecimal(delta) }, $set: { updatedBy: by, updatedAt: now } },
        { returnDocument: "after" },
      );
      if (doc) return { status: "ok", doc };
      const exists = await products.countDocuments({ _id: id }, { limit: 1 });
      return { status: exists > 0 ? "insufficient" : "not_found" };
    },
  };
}
