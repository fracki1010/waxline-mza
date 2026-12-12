import { type Decimal128, ObjectId, type Db } from "mongodb";

const COLLECTION = "services";

export const SERVICE_CATEGORIES = ["lavados", "detailing"] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export interface ServiceFields {
  name?: string;
  active?: boolean;
  price?: number;
  category?: ServiceCategory;
  durationMinutes?: number;
}

// One way per line (decision D1): a direct amount in product units, or vehicle counts that are converted on read.
export type RecipeLine =
  | { productId: ObjectId; mode: "direct"; amount: Decimal128 }
  | { productId: ObjectId; mode: "vehicles"; counts: Record<string, number> };

export interface ServiceDoc {
  _id: ObjectId;
  name: string;
  active: boolean;
  price?: number; // whole pesos; services recorded before pricing have none
  category?: ServiceCategory; // services recorded before categories have none
  durationMinutes?: number; // services recorded before durations have none
  recipe?: RecipeLine[]; // missing or empty: the service uses no stock
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export function createServiceModel(db: Db) {
  const services = db.collection<ServiceDoc>(COLLECTION);

  return {
    async list(): Promise<ServiceDoc[]> {
      return services.find({}).sort({ name: 1 }).toArray();
    },

    async findById(id: ObjectId): Promise<ServiceDoc | null> {
      return services.findOne({ _id: id });
    },

    async findNames(ids: ObjectId[]): Promise<Map<string, string>> {
      const docs = await services.find({ _id: { $in: ids } }).toArray();
      return new Map(docs.map((doc) => [doc._id.toHexString(), doc.name]));
    },

    async insert(
      input: { name: string; price?: number; category?: ServiceCategory; durationMinutes?: number },
      by: string,
      now: Date,
    ): Promise<ServiceDoc> {
      const doc: Omit<ServiceDoc, "_id"> = {
        name: input.name,
        active: true,
        ...(input.price === undefined ? {} : { price: input.price }),
        ...(input.category === undefined ? {} : { category: input.category }),
        ...(input.durationMinutes === undefined ? {} : { durationMinutes: input.durationMinutes }),
        createdBy: by,
        updatedBy: by,
        createdAt: now,
        updatedAt: now,
      };
      const { insertedId } = await services.insertOne(doc as ServiceDoc);
      return { ...doc, _id: insertedId } as ServiceDoc;
    },

    // The whole recipe is replaced at once, so a service never holds half of an old and half of a new recipe.
    async setRecipe(
      id: ObjectId,
      recipe: RecipeLine[],
      by: string,
      now: Date,
    ): Promise<ServiceDoc | null> {
      return services.findOneAndUpdate(
        { _id: id },
        { $set: { recipe, updatedBy: by, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    // Only the fields given change; services are never deleted, so old appointments keep their name.
    async update(
      id: ObjectId,
      changes: ServiceFields,
      by: string,
      now: Date,
    ): Promise<ServiceDoc | null> {
      return services.findOneAndUpdate(
        { _id: id },
        { $set: { ...changes, updatedBy: by, updatedAt: now } },
        { returnDocument: "after" },
      );
    },
  };
}
