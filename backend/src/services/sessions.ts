import { createHash, randomBytes } from "node:crypto";
import type { Db } from "mongodb";
import { assertValidNow } from "./clock.js";

export const SESSION_DAYS = 14;
export const TOUCH_AFTER_MS = 3_600_000;

const SESSION_MS = SESSION_DAYS * 86_400_000;
const COLLECTION = "staffSessions";
const ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// Who a session belongs to. Its fields are stored next to the dates, in the session document.
type SubjectFields = Record<string, string | number>;

interface Session {
  _id: string;
  createdAt: Date;
  lastUsedAt: Date;
  expireAt: Date;
}

const hashId = (id: string): string => createHash("sha256").update(id).digest("hex");
export const isValidSessionId = (id: unknown): id is string =>
  typeof id === "string" && ID_PATTERN.test(id);

// Stored in the same document, so a subject may not use them.
const OWN_FIELDS = ["_id", "createdAt", "lastUsedAt", "expireAt"] as const;

const isSubject = (subject: unknown): subject is SubjectFields => {
  if (typeof subject !== "object" || subject === null) return false;
  const values = Object.values(subject);
  return (
    values.length > 0 &&
    OWN_FIELDS.every((field) => !(field in subject)) &&
    values.every((v) => (typeof v === "string" ? v.length > 0 : Number.isSafeInteger(v)))
  );
};

export async function ensureSessionIndexes(db: Db, collection = COLLECTION): Promise<void> {
  // Housekeeping only: MongoDB purges roughly once a minute, so expiry is decided in code.
  await db.collection<Session>(collection).createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 });
}

// Each kind of session has its own collection, so an id of one kind never resolves as the other.
export function createSessions<Subject extends SubjectFields>(db: Db, collection = COLLECTION) {
  const sessions = db.collection<Session>(collection);

  return {
    async create(subject: Subject, now: Date): Promise<{ id: string }> {
      assertValidNow(now);
      if (!isSubject(subject)) throw new TypeError("Invalid session subject");
      const id = randomBytes(32).toString("base64url");
      await sessions.insertOne({
        ...subject,
        _id: hashId(id),
        createdAt: now,
        lastUsedAt: now,
        expireAt: new Date(now.getTime() + SESSION_MS),
      });
      return { id };
    },

    async resolve(id: string, now: Date): Promise<{ subject: Subject; touched: boolean } | null> {
      assertValidNow(now);
      if (!isValidSessionId(id)) return null;
      const nowLit = { $literal: now };
      const before = await sessions.findOneAndUpdate(
        { _id: hashId(id), lastUsedAt: { $gte: new Date(now.getTime() - SESSION_MS) } },
        [
          {
            $set: {
              lastUsedAt: {
                $cond: [
                  { $gte: [{ $subtract: [nowLit, "$lastUsedAt"] }, TOUCH_AFTER_MS] },
                  nowLit,
                  "$lastUsedAt",
                ],
              },
            },
          },
          { $set: { expireAt: { $add: ["$lastUsedAt", SESSION_MS] } } },
        ],
        { returnDocument: "before" },
      );
      if (!before) return null;
      const { lastUsedAt } = before;
      const subject: Partial<Session> = { ...before };
      for (const field of OWN_FIELDS) delete subject[field];
      return {
        subject: subject as unknown as Subject,
        touched: now.getTime() - lastUsedAt.getTime() >= TOUCH_AFTER_MS,
      };
    },

    // A look only: it neither renews the session nor says whether its account may still enter.
    async isLive(id: string, now: Date): Promise<boolean> {
      assertValidNow(now);
      if (!isValidSessionId(id)) return false;
      const since = new Date(now.getTime() - SESSION_MS);
      const found = await sessions.findOne(
        { _id: hashId(id), lastUsedAt: { $gte: since } },
        { projection: { _id: 1 } },
      );
      return found !== null;
    },

    async destroy(id: string): Promise<void> {
      if (!isValidSessionId(id)) return;
      await sessions.deleteOne({ _id: hashId(id) });
    },
  };
}
