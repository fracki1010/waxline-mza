import { MongoServerError, ObjectId, type Db } from "mongodb";
import { assertValidNow } from "../services/clock.js";
import { normaliseUsername } from "../services/username.js";
import { isDuplicateKey } from "./client-id.js";

const COLLECTION = "companies";
// Atlas free and Flex clusters refuse database names over 38 bytes.
const DB_NAME = /^[A-Za-z0-9_-]{1,38}$/;
const MONGO_OWN_DBS = new Set(["admin", "local", "config"]);
const OBJECT_ID = /^[0-9a-f]{24}$/i;
const MAX_NAME = 100;
// The unique index key that failed, as the field a caller knows it by.
const UNIQUE_FIELDS = {
  usernames: "username",
  nameKey: "name",
  dbName: "dbName",
  requestId: "requestId",
} as const;

// "provisioning" means creation has not finished: no lookup returns such a company.
export type CompanyStatus = "provisioning" | "active" | "suspended";

interface CompanyDoc {
  name: string;
  nameKey: string;
  // Normalised usernames of its staff. What makes them unique across companies and finds the company at sign-in.
  usernames: string[];
  dbName: string;
  requestId?: string;
  status: CompanyStatus;
  createdAt: Date;
}

export interface Company {
  id: string;
  name: string;
  dbName: string;
  status: CompanyStatus;
  createdAt: Date;
}

export interface NewCompany {
  name: string;
  usernames: readonly string[];
  dbName: string;
  requestId?: string;
  status: CompanyStatus;
}

export class DuplicateCompanyError extends Error {
  constructor(readonly field: (typeof UNIQUE_FIELDS)[keyof typeof UNIQUE_FIELDS]) {
    super(`Company ${field} already exists`);
    this.name = "DuplicateCompanyError";
  }
}

export const isValidDbName = (name: string): boolean =>
  DB_NAME.test(name) && !MONGO_OWN_DBS.has(name.toLowerCase());

// Null for anything that cannot be a company name.
export function normaliseCompanyName(name: unknown): string | null {
  if (typeof name !== "string" || !name.isWellFormed()) return null;
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_NAME ? trimmed : null;
}

// Names that read the same are the same: case, repeated spaces and accent encoding do not count.
const nameKeyOf = (name: string): string =>
  name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export async function ensureCompanyListIndexes(control: Db): Promise<void> {
  const companies = control.collection<CompanyDoc>(COLLECTION);
  await Promise.all([
    // Multikey. MongoDB indexes an empty list as missing, so a company must always hold a username.
    companies.createIndex({ usernames: 1 }, { unique: true }),
    companies.createIndex({ nameKey: 1 }, { unique: true }),
    companies.createIndex({ dbName: 1 }, { unique: true }),
    companies.createIndex(
      { requestId: 1 },
      { unique: true, partialFilterExpression: { requestId: { $type: "string" } } },
    ),
  ]);
}

const view = (doc: CompanyDoc & { _id: ObjectId }): Company => ({
  id: doc._id.toHexString(),
  name: doc.name,
  dbName: doc.dbName,
  status: doc.status,
  createdAt: doc.createdAt,
});

const duplicateError = (error: unknown): unknown => {
  if (!isDuplicateKey(error)) return error;
  const key = Object.keys((error as MongoServerError).keyPattern as Record<string, unknown>)[0];
  const field = UNIQUE_FIELDS[key as keyof typeof UNIQUE_FIELDS];
  return field === undefined ? error : new DuplicateCompanyError(field);
};

export function createCompanyModel(control: Db) {
  const companies = control.collection<CompanyDoc>(COLLECTION);
  const finished = { status: { $ne: "provisioning" } } as const;

  return {
    // Never a company that is still being created. Anything that is not text finds nothing.
    async findByUsername(username: string): Promise<Company | null> {
      if (typeof username !== "string") return null;
      const doc = await companies.findOne({ usernames: normaliseUsername(username), ...finished });
      return doc === null ? null : view(doc);
    },

    async findById(id: string): Promise<Company | null> {
      if (typeof id !== "string" || !OBJECT_ID.test(id)) return null;
      const doc = await companies.findOne({ _id: new ObjectId(id), ...finished });
      return doc === null ? null : view(doc);
    },

    async list(): Promise<Company[]> {
      return (await companies.find(finished).sort({ nameKey: 1 }).toArray()).map(view);
    },

    // The two below answer null when nothing changed: it was already so, or there is no such company.
    async rename(id: string, name: string): Promise<Company | null> {
      const nameKey = nameKeyOf(name);
      // A creation that never finished must not keep a name for ever.
      await companies.deleteMany({ status: "provisioning", nameKey });
      try {
        const doc = await companies.findOneAndUpdate(
          { _id: new ObjectId(id), ...finished, name: { $ne: name } },
          { $set: { name, nameKey } },
          { returnDocument: "after" },
        );
        return doc === null ? null : view(doc);
      } catch (error) {
        throw duplicateError(error);
      }
    },

    async setStatus(id: string, status: "active" | "suspended"): Promise<Company | null> {
      const doc = await companies.findOneAndUpdate(
        { _id: new ObjectId(id), status: status === "active" ? "suspended" : "active" },
        { $set: { status } },
        { returnDocument: "after" },
      );
      return doc === null ? null : view(doc);
    },

    async findByRequestId(requestId: string): Promise<Company | null> {
      const doc = await companies.findOne({ requestId, ...finished });
      return doc === null ? null : view(doc);
    },

    // Whether a finished company holds this normalised username or this name.
    async isTaken(by: { username: string } | { name: string }): Promise<boolean> {
      const filter =
        "username" in by ? { usernames: by.username } : { nameKey: nameKeyOf(by.name) };
      return (await companies.countDocuments({ ...filter, ...finished }, { limit: 1 })) > 0;
    },

    // Drops creations that never finished and would block this one. It may stop one still under way,
    // which then finds nothing to activate.
    async discardUnfinished(by: {
      requestId: string;
      username: string;
      name: string;
    }): Promise<void> {
      await companies.deleteMany({
        status: "provisioning",
        $or: [
          { requestId: by.requestId },
          { usernames: by.username },
          { nameKey: nameKeyOf(by.name) },
        ],
      });
    },

    // False when another company holds the username, or when there is no such finished company. A creation that never finished does not count.
    async reserveUsername(id: string, username: string): Promise<boolean> {
      const normalised = normaliseUsername(username);
      await companies.deleteMany({ status: "provisioning", usernames: normalised });
      try {
        const { matchedCount } = await companies.updateOne(
          { _id: new ObjectId(id), ...finished },
          { $addToSet: { usernames: normalised } },
        );
        return matchedCount === 1;
      } catch (error) {
        if (isDuplicateKey(error)) return false;
        throw error;
      }
    },

    // The last step of a creation, which makes it visible. Null when it was discarded meanwhile.
    async activate(id: string): Promise<Company | null> {
      const doc = await companies.findOneAndUpdate(
        { _id: new ObjectId(id), status: "provisioning" },
        { $set: { status: "active" } },
        { returnDocument: "after" },
      );
      return doc === null ? null : view(doc);
    },

    async insert(input: NewCompany, now: Date): Promise<Company> {
      assertValidNow(now);
      const { usernames } = input;
      if (!Array.isArray(usernames) || usernames.length === 0) {
        throw new TypeError("A company needs at least one username");
      }
      if (!usernames.every((u) => typeof u === "string")) throw new TypeError("Invalid username");
      const name = normaliseCompanyName(input.name);
      if (name === null) throw new TypeError("Invalid company name");
      // A company on the control database could read who may enter every other one.
      const isControl = input.dbName.toLowerCase() === control.databaseName.toLowerCase();
      if (!isValidDbName(input.dbName) || isControl) throw new TypeError("Invalid database name");
      const doc: CompanyDoc = {
        name,
        nameKey: nameKeyOf(name),
        usernames: [...new Set(usernames.map(normaliseUsername))],
        dbName: input.dbName,
        ...(input.requestId === undefined ? {} : { requestId: input.requestId }),
        status: input.status,
        createdAt: now,
      };
      try {
        const { insertedId } = await companies.insertOne(doc);
        return view({ ...doc, _id: insertedId });
      } catch (error) {
        throw duplicateError(error);
      }
    },
  };
}
