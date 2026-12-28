import { MongoServerError, ObjectId, type Db } from "mongodb";
import { assertValidNow } from "../services/clock.js";
import { normaliseUsername } from "../services/username.js";

const COLLECTION = "staff";
const MAX_USERNAME = 64;
const MAX_DISPLAY_NAME = 100;
const DUPLICATE_KEY = 11000;
const OBJECT_ID = /^[0-9a-f]{24}$/i;

interface Staff {
  username: string;
  displayName: string;
  passwordHash: string;
  createdAt: Date;
  // Raised by a password change or a disable, which ends every session opened before. Missing reads as 0.
  authVersion?: number;
  disabledAt?: Date;
}

// What the panel shows of an account. Never its credentials.
export interface StaffAccount {
  id: string;
  displayName: string;
  username: string;
  active: boolean;
}

export class DuplicateUsernameError extends Error {
  constructor() {
    super("Username already exists");
    this.name = "DuplicateUsernameError";
  }
}

export function isValidUsername(value: unknown): value is string {
  if (typeof value !== "string" || !value.isWellFormed()) return false;
  const { length } = normaliseUsername(value);
  return length > 0 && length <= MAX_USERNAME;
}

export function isValidDisplayName(value: unknown): value is string {
  if (typeof value !== "string" || !value.isWellFormed()) return false;
  const { length } = value.trim();
  return length > 0 && length <= MAX_DISPLAY_NAME;
}

const ACCOUNT_FIELDS = { displayName: 1, username: 1, disabledAt: 1 } as const;

const accountOf = (doc: Staff & { _id: ObjectId }): StaffAccount => ({
  id: doc._id.toHexString(),
  displayName: doc.displayName,
  username: doc.username,
  active: doc.disabledAt === undefined,
});

const objectIdOf = (id: unknown): ObjectId | null =>
  // `ObjectId.isValid` also accepts any 12-character string, so the format is checked explicitly.
  typeof id === "string" && OBJECT_ID.test(id) ? new ObjectId(id) : null;

export async function ensureStaffIndexes(db: Db, collection = COLLECTION): Promise<void> {
  await db.collection<Staff>(collection).createIndex({ username: 1 }, { unique: true });
}

export function createStaffModel(db: Db, collection = COLLECTION) {
  const staff = db.collection<Staff>(collection);

  return {
    async findByUsername(username: string): Promise<{
      id: string;
      displayName: string;
      passwordHash: string;
      authVersion: number;
      disabled: boolean;
    } | null> {
      // Unknown or malformed input is "no such member", so sign-in answers 401 instead of failing with a 500.
      if (typeof username !== "string") return null;
      const doc = await staff.findOne({ username: normaliseUsername(username) });
      if (doc === null) return null;
      return {
        id: doc._id.toHexString(),
        displayName: doc.displayName,
        passwordHash: doc.passwordHash,
        authVersion: doc.authVersion ?? 0,
        disabled: doc.disabledAt !== undefined,
      };
    },

    // What a session needs to stay valid. Null for a disabled or unknown account.
    async findForGate(
      id: string,
    ): Promise<{ id: string; displayName: string; authVersion: number } | null> {
      const _id = objectIdOf(id);
      if (_id === null) return null;
      const doc = await staff.findOne(
        { _id, disabledAt: { $exists: false } },
        { projection: { displayName: 1, authVersion: 1 } },
      );
      if (doc === null) return null;
      return {
        id: doc._id.toHexString(),
        displayName: doc.displayName,
        authVersion: doc.authVersion ?? 0,
      };
    },

    // Disabled people included: existing appointments still show their name.
    async findById(id: string): Promise<{ id: string; displayName: string } | null> {
      const _id = objectIdOf(id);
      if (_id === null) return null;
      const doc = await staff.findOne({ _id }, { projection: { displayName: 1 } });
      return doc === null ? null : { id: doc._id.toHexString(), displayName: doc.displayName };
    },

    // Names and state only, sorted for display. Disabled people included, credentials never.
    async list(): Promise<{ id: string; displayName: string; active: boolean }[]> {
      const docs = await staff
        .find({}, { projection: { displayName: 1, disabledAt: 1 } })
        .sort({ displayName: 1 })
        .toArray();
      return docs.map((doc) => ({
        id: doc._id.toHexString(),
        displayName: doc.displayName,
        active: doc.disabledAt === undefined,
      }));
    },

    // The two below are for the panel only. Disabled people included.
    async listAccounts(): Promise<StaffAccount[]> {
      const docs = await staff
        .find({}, { projection: ACCOUNT_FIELDS })
        .sort({ displayName: 1 })
        .toArray();
      return docs.map(accountOf);
    },

    async findAccount(id: string): Promise<StaffAccount | null> {
      const _id = objectIdOf(id);
      if (_id === null) return null;
      const doc = await staff.findOne({ _id }, { projection: ACCOUNT_FIELDS });
      return doc === null ? null : accountOf(doc);
    },

    // Disabled people included.
    async count(): Promise<number> {
      return staff.countDocuments();
    },

    // The three below answer whether anything changed.
    async setPassword(id: string, passwordHash: string): Promise<boolean> {
      if (typeof passwordHash !== "string" || passwordHash.length === 0) {
        throw new TypeError("Invalid password hash");
      }
      const _id = objectIdOf(id);
      if (_id === null) return false;
      const { matchedCount } = await staff.updateOne(
        { _id },
        { $set: { passwordHash }, $inc: { authVersion: 1 } },
      );
      return matchedCount === 1;
    },

    async disable(id: string, now: Date): Promise<boolean> {
      assertValidNow(now);
      const _id = objectIdOf(id);
      if (_id === null) return false;
      const { matchedCount } = await staff.updateOne(
        { _id, disabledAt: { $exists: false } },
        { $set: { disabledAt: now }, $inc: { authVersion: 1 } },
      );
      return matchedCount === 1;
    },

    async enable(id: string): Promise<boolean> {
      const _id = objectIdOf(id);
      if (_id === null) return false;
      const { matchedCount } = await staff.updateOne(
        { _id, disabledAt: { $exists: true } },
        { $unset: { disabledAt: "" } },
      );
      return matchedCount === 1;
    },

    async createStaff(
      input: { username: string; displayName: string; passwordHash: string },
      now: Date,
    ): Promise<{ id: string }> {
      assertValidNow(now);
      if (!isValidUsername(input.username)) throw new TypeError("Invalid username");
      const username = normaliseUsername(input.username);
      if (!isValidDisplayName(input.displayName)) throw new TypeError("Invalid display name");
      if (typeof input.passwordHash !== "string" || input.passwordHash.length === 0) {
        throw new TypeError("Invalid password hash");
      }
      try {
        const { insertedId } = await staff.insertOne({
          username,
          displayName: input.displayName.trim(),
          passwordHash: input.passwordHash,
          createdAt: now,
        });
        return { id: insertedId.toHexString() };
      } catch (error) {
        if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) {
          throw new DuplicateUsernameError();
        }
        throw error;
      }
    },
  };
}
