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
