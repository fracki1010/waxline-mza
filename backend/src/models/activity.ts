import { ObjectId, type Db, type Filter } from "mongodb";
import { assertValidNow } from "../services/clock.js";

const COLLECTION = "activity";
const PAGE = 50;
const CURSOR = /^(\d{1,15})_([0-9a-f]{24})$/;

export type ActivityAction =
  | "create-company"
  | "rename-company"
  | "suspend-company"
  | "reactivate-company"
  | "add-staff"
  | "disable-staff"
  | "enable-staff"
  | "reset-password";

// An id is missing only while the action that creates its owner has not finished.
export interface NewActivity {
  admin: { id: string; name: string };
  action: ActivityAction;
  company: { id?: string; name: string };
  account?: { id?: string; username: string };
}

interface ActivityDoc extends NewActivity {
  at: Date;
  state: "pending" | "done";
}

export interface ActivityEntry extends NewActivity {
  id: string;
  at: Date;
  // False when nobody can say whether the action finished: it broke halfway, or its mark failed.
  confirmed: boolean;
}

// `done: false` means refused for certain, with nothing changed. When in doubt, throw instead.
export type Outcome<T> =
  { done: true; result: T; companyId?: string; accountId?: string } | { done: false; result: T };

export async function ensureActivityIndexes(control: Db): Promise<void> {
  await control.collection(COLLECTION).createIndex({ at: -1, _id: -1 });
}

export function createActivityModel(control: Db) {
  const activity = control.collection<ActivityDoc>(COLLECTION);

  return {
    // Written before the action, so an action that completed can never be missing from the record.
    async record<T>(
      { admin, action, company, account }: NewActivity,
      now: Date,
      run: () => Promise<Outcome<T>>,
    ): Promise<T> {
      assertValidNow(now);
      // Field by field: nothing else the caller holds, such as a password, can end up stored.
      const { insertedId: _id } = await activity.insertOne({
        at: now,
        admin: { id: admin.id, name: admin.name },
        action,
        company: { ...(company.id && { id: company.id }), name: company.name },
        ...(account && {
          account: { ...(account.id && { id: account.id }), username: account.username },
        }),
        state: "pending",
      });
      // If this throws, the action may still have taken effect: the entry stays, unconfirmed.
      const outcome = await run();
      try {
        if (outcome.done) {
          const { companyId, accountId } = outcome;
          await activity.updateOne(
            { _id },
            {
              $set: {
                state: "done",
                ...(companyId && { "company.id": companyId }),
                ...(accountId && { "account.id": accountId }),
              },
            },
          );
        } else {
          await activity.deleteOne({ _id });
        }
      } catch (error) {
        // The action is already settled, so its answer stands and the entry stays unconfirmed.
        // The class only: driver messages can carry the connection string.
        console.error("Activity mark failed:", error instanceof Error ? error.name : typeof error);
      }
      return outcome.result;
    },

    // Null when `before` is not a cursor this list handed out. The date goes with the id in the
    // cursor, so a page can continue even if the entry it ended on was removed.
    async list(before?: string): Promise<{ entries: ActivityEntry[]; next: string | null } | null> {
      let older: Filter<ActivityDoc> = {};
      if (before !== undefined) {
        const cursor = CURSOR.exec(before);
        if (cursor === null) return null;
        const at = new Date(Number(cursor[1]));
        older = { $or: [{ at: { $lt: at } }, { at, _id: { $lt: new ObjectId(cursor[2]) } }] };
      }
      const docs = await activity
        .find(older)
        .sort({ at: -1, _id: -1 })
        .limit(PAGE + 1)
        .toArray();
      const page = docs.slice(0, PAGE);
      const last = docs.length > PAGE ? page.at(-1) : undefined;
      return {
        entries: page.map(({ _id, state, ...entry }) => ({
          id: _id.toHexString(),
          ...entry,
          confirmed: state === "done",
        })),
        next: last === undefined ? null : `${last.at.getTime()}_${last._id.toHexString()}`,
      };
    },
  };
}
