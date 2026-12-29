import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Collection, type Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureControlIndexes } from "../src/indexes.js";
import { createActivityModel, type NewActivity } from "../src/models/activity.js";
import { createAdminModel } from "../src/models/admin.js";
import { createSessions } from "../src/services/sessions.js";
import { startTestDb } from "./helpers.js";

// In the future, so MongoDB never purges the session in the middle of a test.
const T0 = new Date("2099-03-01T12:00:00Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

let control: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;
let activity: ReturnType<typeof createActivityModel>;
let errors: string[];

const entry = (over: Partial<NewActivity> = {}): NewActivity => ({
  admin: { id: "a1", name: "Dueña" },
  action: "suspend-company",
  company: { id: "c1", name: "Lavadero Uno" },
  ...over,
});
const stored = () => control.collection("activity").find().toArray();
const done = async () => ({ done: true, result: "ok" }) as const;
const list = (query = "", withCookie = true) => {
  const r = request(app).get(`/api/admin/activity${query}`);
  return withCookie ? r.set("Cookie", cookie) : r;
};

beforeAll(async () => {
  ({ control, stop } = await startTestDb());
  await ensureControlIndexes(control);
  activity = createActivityModel(control);
  const { id } = await createAdminModel(control).create(
    { username: "duena", displayName: "Dueña", passwordHash: "x" },
    T0,
  );
  const sessions = createSessions(control, "adminSessions");
  cookie = `__session=${(await sessions.create({ adminId: id, authVersion: 0 }, T0)).id}`;
  app = createApp({ control, now: () => T0, allowedOrigins: [] });
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await control.collection("activity").deleteMany({});
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a.join(" ")));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("recording an action (AC10)", () => {
  it("is pending while the action runs and done afterwards, and hands back the result", async () => {
    let during: unknown;
    const result = await activity.record(entry(), T0, async () => {
      during = (await stored()).map((d) => d.state);
      return { done: true, result: { any: "value" } };
    });
    expect(result).toEqual({ any: "value" });
    expect(during).toEqual(["pending"]);
    expect(await stored()).toEqual([{ _id: expect.anything(), at: T0, state: "done", ...entry() }]);
  });

  it("completes the ids that exist only once the action has run", async () => {
    await activity.record(
      entry({ action: "create-company", company: { name: "Nueva" }, account: { username: "ana" } }),
      T0,
      async () => ({ done: true, result: null, companyId: "c9", accountId: "s9" }),
    );
    expect((await activity.list())?.entries[0]).toMatchObject({
      company: { id: "c9", name: "Nueva" },
      account: { id: "s9", username: "ana" },
      confirmed: true,
    });
  });

  it("leaves nothing behind a refused action, and hands back the refusal", async () => {
    const result = await activity.record(entry(), T0, async () => ({
      done: false,
      result: "USERNAME_TAKEN",
    }));
    expect(result).toBe("USERNAME_TAKEN");
    expect(await stored()).toEqual([]);
  });

  // The write may have reached the database before the failure, so the entry must not vanish.
  it("keeps an unconfirmed entry when the action fails, and passes the error on", async () => {
    const boom = new Error("connection lost");
    await expect(activity.record(entry(), T0, () => Promise.reject(boom))).rejects.toBe(boom);
    expect((await activity.list())?.entries).toMatchObject([{ confirmed: false }]);
  });

  it("still answers the result when the final mark fails, and lists it as unconfirmed", async () => {
    vi.spyOn(Collection.prototype, "updateOne").mockRejectedValueOnce(new Error("SECRET-URI"));
    expect(await activity.record(entry(), T0, done)).toBe("ok");
    expect((await activity.list())?.entries).toMatchObject([{ confirmed: false }]);
    expect(errors).toHaveLength(1);
    expect(errors.join()).not.toContain("SECRET");
  });

  it("still answers the refusal when the entry cannot be removed", async () => {
    vi.spyOn(Collection.prototype, "deleteOne").mockRejectedValueOnce(new Error("down"));
    const refuse = async () => ({ done: false, result: "NAME_TAKEN" }) as const;
    expect(await activity.record(entry(), T0, refuse)).toBe("NAME_TAKEN");
    expect((await activity.list())?.entries).toMatchObject([{ confirmed: false }]);
  });

  it("does not run the action when the entry cannot be written", async () => {
    vi.spyOn(Collection.prototype, "insertOne").mockRejectedValueOnce(new Error("down"));
    const action = vi.fn(done);
    await expect(activity.record(entry(), T0, action)).rejects.toThrow("down");
    expect(action).not.toHaveBeenCalled();
  });

  it("stores only its own fields, whatever else the caller holds", async () => {
    const extra = { password: "hunter2-hunter2", passwordHash: "hunter2-hash" };
    const sloppy = {
      ...entry({ action: "reset-password", account: { id: "s1", username: "ana", ...extra } }),
      ...extra,
      admin: { id: "a1", name: "Dueña", ...extra },
      company: { id: "c1", name: "Lavadero Uno", ...extra },
    } as NewActivity;
    await activity.record(sloppy, T0, done);
    expect(JSON.stringify(await stored())).not.toContain("hunter2");
  });
});

describe("GET /api/admin/activity", () => {
  it("answers date, author, action, targets and whether it is confirmed", async () => {
    await activity.record(
      entry({ action: "add-staff", account: { username: "ana" } }),
      T0,
      async () => ({ done: true, result: null, accountId: "s1" }),
    );
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      entries: [
        {
          id: expect.stringMatching(/^[0-9a-f]{24}$/),
          at: T0.toISOString(),
          admin: { id: "a1", name: "Dueña" },
          action: "add-staff",
          company: { id: "c1", name: "Lavadero Uno" },
          account: { id: "s1", username: "ana" },
          confirmed: true,
        },
      ],
      next: null,
    });
  });

  it("pages 50 at a time, newest first, without losing or repeating entries of the same instant", async () => {
    // 120 entries on 3 instants, stored out of order: every page boundary falls inside a tie.
    for (let i = 0; i < 120; i++) {
      await activity.record(entry({ company: { id: `c${i}`, name: `N${i}` } }), at(i % 3), done);
    }
    const pages: { id: string; at: string }[][] = [];
    let next: string | null = null;
    do {
      const res = await list(next === null ? "" : `?before=${encodeURIComponent(next)}`);
      expect(res.status).toBe(200);
      pages.push(res.body.entries);
      next = res.body.next;
    } while (next !== null && pages.length < 5);
    expect(pages.map((p) => p.length)).toEqual([50, 50, 20]);
    const all = pages.flat();
    expect(new Set(all.map((e) => e.id)).size).toBe(120);
    const dates = all.map((e) => e.at);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("offers no next page after exactly 50", async () => {
    for (let i = 0; i < 50; i++) await activity.record(entry(), at(i), done);
    const res = await list();
    expect(res.body.entries).toHaveLength(50);
    expect(res.body.next).toBeNull();
  });

  it("keeps going when the entry the page ended on is gone", async () => {
    for (let i = 0; i < 52; i++) await activity.record(entry(), at(i), done);
    const { body } = await list();
    await control.collection("activity").deleteOne({ at: at(2) });
    const rest = await list(`?before=${encodeURIComponent(body.next)}`);
    expect(rest.body.entries.map((e: { at: string }) => e.at)).toEqual([
      at(1).toISOString(),
      at(0).toISOString(),
    ]);
  });

  it.each([
    "?before=",
    "?before=junk",
    "?before=1&before=2",
    `?before=99999999999999999_${"a".repeat(24)}`,
  ])("refuses %s", async (query) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("needs a super admin session", async () => {
    expect((await list("", false)).status).toBe(401);
  });

  it("has an index for its order", async () => {
    const indexes = await control.collection("activity").indexes();
    expect(indexes.map((i) => i.key)).toContainEqual({ at: -1, _id: -1 });
  });
});
