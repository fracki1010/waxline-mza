import { ObjectId, type Db } from "mongodb";

const CUSTOMERS = "customers";
const VEHICLES = "vehicles";
const SEARCH_LIMIT = 50;

export interface CustomerDoc {
  _id: ObjectId;
  name: string;
  phone: string;
  clientId?: string;
  createdBy: string;
  createdAt: Date;
}

export interface VehicleDoc {
  _id: ObjectId;
  customerId: ObjectId;
  plate: string;
  name?: string; // vehicles stored before names existed have none
  model: string; // "" when only a name was given
  description?: string;
  photos?: { id: string; createdBy: string; createdAt: Date }[];
  vehicleTypeId?: ObjectId; // legacy vehicles have none; new ones always store it
  clientId?: string;
  createdBy: string;
  createdAt: Date;
  updatedBy?: string;
  updatedAt?: Date;
}

export const MAX_PHOTOS = 6;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function createCustomerModel(db: Db) {
  const customers = db.collection<CustomerDoc>(CUSTOMERS);
  const vehicles = db.collection<VehicleDoc>(VEHICLES);

  return {
    async findById(id: ObjectId): Promise<CustomerDoc | null> {
      return customers.findOne({ _id: id });
    },

    async vehiclesOf(customerIds: ObjectId[]): Promise<VehicleDoc[]> {
      return vehicles
        .find({ customerId: { $in: customerIds } })
        .sort({ plate: 1 })
        .toArray();
    },

    // Matches name or phone, or a customer who owns a vehicle with that plate.
    async search(term: string): Promise<CustomerDoc[]> {
      const pattern = new RegExp(escapeRegex(term), "i");
      const byPlate = await vehicles.find({ plate: pattern }).project({ customerId: 1 }).toArray();
      const plateOwners = byPlate.map((v) => v.customerId);
      return customers
        .find({ $or: [{ name: pattern }, { phone: pattern }, { _id: { $in: plateOwners } }] })
        .sort({ name: 1 })
        .limit(SEARCH_LIMIT)
        .toArray();
    },

    async list(): Promise<CustomerDoc[]> {
      return customers.find({}).sort({ name: 1 }).limit(SEARCH_LIMIT).toArray();
    },

    async findByClientId(clientId: string): Promise<CustomerDoc | null> {
      return customers.findOne({ clientId });
    },

    async findVehicleByClientId(clientId: string): Promise<VehicleDoc | null> {
      return vehicles.findOne({ clientId });
    },

    async insert(
      input: { name: string; phone: string },
      by: string,
      now: Date,
      clientId?: string,
    ): Promise<CustomerDoc> {
      const doc: Omit<CustomerDoc, "_id"> = {
        ...input,
        ...(clientId ? { clientId } : {}),
        createdBy: by,
        createdAt: now,
      };
      const { insertedId } = await customers.insertOne(doc as CustomerDoc);
      return { ...doc, _id: insertedId } as CustomerDoc;
    },

    async insertVehicle(
      customerId: ObjectId,
      input: {
        plate: string;
        name: string;
        model: string;
        description: string;
        vehicleTypeId: ObjectId;
      },
      by: string,
      now: Date,
      clientId?: string,
    ): Promise<VehicleDoc> {
      const { name, ...rest } = input;
      const doc: Omit<VehicleDoc, "_id"> = {
        customerId,
        ...rest,
        ...(name ? { name } : {}),
        ...(clientId ? { clientId } : {}),
        createdBy: by,
        createdAt: now,
      };
      const { insertedId } = await vehicles.insertOne(doc as VehicleDoc);
      return { ...doc, _id: insertedId } as VehicleDoc;
    },

    // Always by customer too, so an id from another customer or company finds nothing.
    async findVehicle(customerId: ObjectId, vehicleId: ObjectId): Promise<VehicleDoc | null> {
      return vehicles.findOne({ _id: vehicleId, customerId });
    },

    async updateVehicle(
      customerId: ObjectId,
      vehicleId: ObjectId,
      input: { name: string; model: string; description: string },
      by: string,
      now: Date,
    ): Promise<VehicleDoc | null> {
      return vehicles.findOneAndUpdate(
        { _id: vehicleId, customerId },
        { $set: { ...input, updatedBy: by, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    // One conditional update, so simultaneous requests can never leave more than the limit.
    async addPhoto(
      customerId: ObjectId,
      vehicleId: ObjectId,
      photoId: string,
      by: string,
      now: Date,
    ): Promise<VehicleDoc | null> {
      return vehicles.findOneAndUpdate(
        {
          _id: vehicleId,
          customerId,
          "photos.id": { $ne: photoId },
          [`photos.${MAX_PHOTOS - 1}`]: { $exists: false },
        },
        { $push: { photos: { id: photoId, createdBy: by, createdAt: now } } },
        { returnDocument: "after" },
      );
    },

    async removePhoto(
      customerId: ObjectId,
      vehicleId: ObjectId,
      photoId: string,
    ): Promise<VehicleDoc | null> {
      return vehicles.findOneAndUpdate(
        { _id: vehicleId, customerId },
        { $pull: { photos: { id: photoId } } },
        { returnDocument: "after" },
      );
    },
  };
}
