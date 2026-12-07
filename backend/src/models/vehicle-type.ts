import { Decimal128, ObjectId, type Db } from "mongodb";

const COLLECTION = "vehicle_types";
export const DEFAULT_VEHICLE_TYPE = "auto";

export interface VehicleTypeDoc {
  _id: ObjectId;
  name: string;
  weight: Decimal128; // autos per vehicle, exact decimal, > 0 and <= 10
  active: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export function createVehicleTypeModel(db: Db) {
  const types = db.collection<VehicleTypeDoc>(COLLECTION);

  return {
    // Seeds the default type on first use; later calls change nothing.
    async ensureDefault(by: string, now: Date): Promise<void> {
      await types.updateOne(
        { name: DEFAULT_VEHICLE_TYPE },
        {
          $setOnInsert: {
            name: DEFAULT_VEHICLE_TYPE,
            weight: Decimal128.fromString("1.000"),
            active: true,
            createdBy: by,
            updatedBy: by,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );
    },

    // Resolves the type a vehicle or appointment names, or the default when none is named.
    // Null when the id is malformed, unknown or inactive.
    async resolve(requested: unknown, by: string, now: Date): Promise<ObjectId | null> {
      await this.ensureDefault(by, now);
      if (requested === undefined) {
        const fallback = await types.findOne(
          { name: DEFAULT_VEHICLE_TYPE },
          { projection: { _id: 1 } },
        );
        return fallback?._id ?? null;
      }
      if (typeof requested !== "string" || !/^[0-9a-f]{24}$/i.test(requested)) return null;
      const id = new ObjectId(requested);
      const found = await types.countDocuments({ _id: id, active: true }, { limit: 1 });
      return found > 0 ? id : null;
    },

    async list(): Promise<VehicleTypeDoc[]> {
      return types.find({}).sort({ name: 1 }).toArray();
    },

    async findById(id: ObjectId): Promise<VehicleTypeDoc | null> {
      return types.findOne({ _id: id });
    },

    async insert(
      input: { name: string; weight: Decimal128 },
      by: string,
      now: Date,
    ): Promise<VehicleTypeDoc> {
      const doc: Omit<VehicleTypeDoc, "_id"> = {
        ...input,
        active: true,
        createdBy: by,
        updatedBy: by,
        createdAt: now,
        updatedAt: now,
      };
      const { insertedId } = await types.insertOne(doc as VehicleTypeDoc);
      return { ...doc, _id: insertedId } as VehicleTypeDoc;
    },

    // Only the given fields change. Changing a weight affects future reads, never past sales.
    async update(
      id: ObjectId,
      changes: { weight?: Decimal128; active?: boolean },
      by: string,
      now: Date,
    ): Promise<VehicleTypeDoc | null> {
      return types.findOneAndUpdate(
        { _id: id },
        { $set: { ...changes, updatedBy: by, updatedAt: now } },
        { returnDocument: "after" },
      );
    },
  };
}
