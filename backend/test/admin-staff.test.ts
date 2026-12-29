import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Collection, type Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureControlIndexes } from "../src/indexes.js";
import { createAdminModel } from "../src/models/admin.js";
import { hashPassword, verifyPassword } from "../src/services/hash.js";
import { createSessions } from "../src/services/sessions.js";
import { registerCompany, startTestDb, WAIT } from "./helpers.js";

vi.mock("../src/services/hash.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/hash.js")>();
  return {
    ...actual,
    hashPassword: vi.fn(actual.hashPassword),
    verifyPassword: vi.fn(actual.verifyPassword),
  };
});
const actual =
  await vi.importActual<typeof import("../src/services/hash.js")>("../src/services/hash.js");
const hashSpy = vi.mocked(hashPassword);
const verifySpy = vi.mocked(verifyPassword);

// In the future, so MongoDB never purges a session in the middle of a test.
const T0 = new Date("2099-03-01T12:00:00Z");
const OLD = "the old password";
const NEW = "the new password";
const UNKNOWN = "0".repeat(24);
// The same password, as two keyboards may type it.
const FULL_WIDTH = "ｐａｓｓｗｏｒｄ１２３４";
const PLAIN = "password1234";

let north: Db;
let south: Db;
let control: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;
let adminId: string;
let northId: string;
let southId: string;
let ana: string;
let errors: string[];

const post = (path: string, body: object = {}, session: string | null = cookie) => {
  const r = request(app).post(`/api/admin/companies/${path}`).send(body);
  return session === null ? r : r.set("Cookie", session);
};
const onAna = (action: string, body?: object) => post(`${northId}/staff/${ana}/${action}`, body);
const newcomer = (over: Record<string, unknown> = {}) => ({
  displayName: " Juan Sosa ",
  username: " Juan ",
  password: NEW,
  ...over,
});
const signIn = (password: string, username = "ana") =>
  request(app).post("/api/auth/sign-in").send({ username, password });
const cookieOf = (res: { headers: Record<string, unknown> }) =>
  (res.headers["set-cookie"] as string[])[0]!.split(";")[0]!;
const enter = async (password: string) => cookieOf(await signIn(password).expect(200));
const visit = async (session: string) =>
  (await request(app).get("/api/customers").set("Cookie", session)).status;
const activity = () => control.collection("activity").find().sort({ _id: 1 }).toArray();
const people = (db: Db) => db.collection("staff").find().sort({ username: 1 }).toArray();
const anaJson = (active = true) => ({ id: ana, displayName: "Ana Paz", username: "ana", active });

beforeAll(async () => {
  ({ db: north, control, stop } = await startTestDb());
  // Shares the prefix, so the clean-up finds it.
  south = control.client.db(`${north.databaseName}_s`);
  await ensureControlIndexes(control);
  adminId = (
    await createAdminModel(control).create(
      { username: "duena", displayName: "Dueña", passwordHash: "x" },
      T0,
    )
  ).id;
  const admins = createSessions(control, "adminSessions");
  cookie = `__session=${(await admins.create({ adminId, authVersion: 0 }, T0)).id}`;
  northId = (await registerCompany(control, north, { usernames: ["ana"], name: "Norte" })).id;
  southId = (await registerCompany(control, south, { usernames: ["sur-owner"], name: "Sur" })).id;
  app = createApp({ control, now: () => T0, allowedOrigins: [] });
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await Promise.all([
    north.collection("staff").deleteMany({}),
    south.collection("staff").deleteMany({}),
    ...["activity", "staffAttempts", "staffSessions"].map((c) =>
      control.collection(c).deleteMany({}),
    ),
    control.collection("companies").updateMany({}, { $set: { status: "active" } }),
    control
      .collection("companies")
      .updateOne({ nameKey: "norte" }, { $set: { usernames: ["ana"] } }),
    control
      .collection("companies")
      .updateOne({ nameKey: "sur" }, { $set: { usernames: ["sur-owner"] } }),
  ]);
  const { insertedId } = await north.collection("staff").insertOne({
    username: "ana",
    displayName: "Ana Paz",
    passwordHash: await actual.hashPassword(OLD),
    createdAt: T0,
  });
  ana = insertedId.toHexString();
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a.join(" ")));
});
afterEach(() => {
  vi.restoreAllMocks();
  hashSpy.mockReset().mockImplementation(actual.hashPassword);
  verifySpy.mockReset().mockImplementation(actual.verifyPassword);
});

describe("adding an account", () => {
  it("answers it, and that person can sign in to that company only", async () => {
    const res = await post(`${northId}/staff`, newcomer());
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      displayName: "Juan Sosa",
      username: "juan",
      active: true,
    });
    const entered = await signIn(NEW, "juan");
    expect(entered.body.user.id).toBe(res.body.id);
    expect(entered.body.company.id).toBe(northId);
    expect(await people(south)).toEqual([]);
  });

  it("accepts the password however the keyboard typed it", async () => {
    await post(`${northId}/staff`, newcomer({ password: FULL_WIDTH }));
    expect((await signIn(FULL_WIDTH, "juan")).status).toBe(200);
    expect((await signIn(PLAIN, "juan")).status).toBe(200);
  });

  // AC15: whoever holds the username, in any company, nothing is created.
  it.each([
    ["an active account", "active", false],
    ["a disabled account", "active", true],
    ["an account of a suspended company", "suspended", false],
  ] as const)("refuses a username held by %s of another company", async (_n, status, disabled) => {
    await south.collection("staff").insertOne({
      username: "luis",
      displayName: "Luis Sur",
      passwordHash: "x",
      createdAt: T0,
      ...(disabled ? { disabledAt: T0 } : {}),
    });
    await control
      .collection("companies")
      .updateOne({ nameKey: "sur" }, { $set: { status, usernames: ["luis"] } });
    const before = await people(north);
    const res = await post(`${northId}/staff`, newcomer({ username: " LUIS " }));
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "USERNAME_TAKEN",
      message: "That username is already in use.",
    });
    expect(res.text).not.toMatch(/Sur/);
    expect(await people(north)).toEqual(before);
    expect(await activity()).toEqual([]);
    expect(
      (await control.collection("companies").findOne({ nameKey: "norte" }))?.usernames,
    ).toEqual(["ana"]);
    await south.collection("staff").deleteMany({});
  });

  it("gives one username to only one of two companies adding it at once", async () => {
    for (let round = 0; round < 5; round++) {
      const username = `nuevo${round}`;
      const both = await Promise.all([
        post(`${northId}/staff`, newcomer({ username })),
        post(`${southId}/staff`, newcomer({ username })),
      ]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      const winner = both.find((r) => r.status === 201)!;
      const held = (await Promise.all([people(north), people(south)])).flat();
      expect(held.filter((p) => p.username === username)).toHaveLength(1);
      const entered = await signIn(NEW, username);
      expect(entered.body.user.id).toBe(winner.body.id);
    }
    expect(await activity()).toHaveLength(5);
  });

  it("keeps a username for its company when the account could not be created, for a retry", async () => {
    const original = Collection.prototype.insertOne;
    let failed = false;
    vi.spyOn(Collection.prototype, "insertOne").mockImplementation(function (
      this: Collection,
      ...args: unknown[]
    ) {
      if (!failed && this.collectionName === "staff") {
        failed = true;
        return Promise.reject(new Error("SECRET-URI down"));
      }
      return original.apply(this, args as never);
    } as never);
    expect((await post(`${northId}/staff`, newcomer())).status).toBe(500);
    expect(failed).toBe(true);
    expect((await post(`${southId}/staff`, newcomer())).status).toBe(409);
    expect((await post(`${northId}/staff`, newcomer())).status).toBe(201);
    expect((await signIn(NEW, "juan")).body.company.id).toBe(northId);
  });

  it("is not blocked by a creation that was abandoned holding the username", async () => {
    await registerCompany(control, control.client.db(`${north.databaseName}_p`), {
      usernames: ["juan"],
      name: "Abandonada",
      status: "provisioning",
    });
    expect((await post(`${northId}/staff`, newcomer())).status).toBe(201);
    expect(await control.collection("companies").countDocuments()).toBe(2);
  });

  it("refuses a username already used there, recording nothing", async () => {
    const before = await people(north);
    const res = await post(`${northId}/staff`, newcomer({ username: "ANA" }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("USERNAME_TAKEN");
    expect(await people(north)).toEqual(before);
    expect(await activity()).toEqual([]);
  });

  // AC21: a super admin's username is never a staff username, however it is typed.
  it.each([
    ["enabled", false, " JEFE "],
    ["disabled", true, " Jefe"],
  ])("refuses the username of a %s super admin, creating nothing", async (_n, disabled, typed) => {
    // The signed-in account cannot be the disabled one: its own session would end.
    const admins = control.collection("admins");
    await createAdminModel(control).create(
      { username: "jefe", displayName: "Jefe", passwordHash: "x" },
      T0,
    );
    if (disabled) await admins.updateOne({ username: "jefe" }, { $set: { disabledAt: T0 } });
    try {
      const before = await people(north);
      const res = await post(`${northId}/staff`, newcomer({ username: typed }));
      expect(res.status).toBe(409);
      expect(res.body.error).toEqual({
        code: "USERNAME_TAKEN",
        message: "That username is already in use.",
      });
      expect(await people(north)).toEqual(before);
      expect(await activity()).toEqual([]);
      expect(
        (await control.collection("companies").findOne({ nameKey: "norte" }))?.usernames,
      ).toEqual(["ana"]);
    } finally {
      await admins.deleteOne({ username: "jefe" });
    }
  });

  // A registered database may never have served a request of this release.
  it("keeps usernames unique even where the index did not exist yet", async () => {
    await south.dropDatabase();
    const fresh = createApp({ control, now: () => T0, allowedOrigins: [] });
    const add = () =>
      request(fresh)
        .post(`/api/admin/companies/${southId}/staff`)
        .set("Cookie", cookie)
        .send(newcomer());
    const both = await Promise.all([add(), add()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await people(south)).toHaveLength(1);
    expect(await activity()).toHaveLength(1);
  });

  it.each([
    ["no password", { password: undefined }],
    ["a short password", { password: "123456789" }],
    ["a password over 1024", { password: "a".repeat(1025) }],
    ["a blank username", { username: " " }],
    ["a username over 64", { username: "a".repeat(65) }],
    ["an operator as username", { username: { $ne: "" } }],
    ["a blank name", { displayName: " " }],
    ["a name over 100", { displayName: "a".repeat(101) }],
  ])("refuses %s before hashing or writing", async (_name, over) => {
    const res = await post(`${northId}/staff`, newcomer(over));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(hashSpy).not.toHaveBeenCalled();
    expect(await people(north)).toHaveLength(1);
    expect(await activity()).toEqual([]);
  });
});

describe("disabling and enabling (AC9)", () => {
  it("ends the open session, and enabling does not bring it back", async () => {
    const session = await enter(OLD);
    expect(await visit(session)).toBe(200);

    const disabled = await onAna("disable");
    expect(disabled.status).toBe(200);
    expect(disabled.body).toEqual(anaJson(false));
    expect(await visit(session)).toBe(401);
    expect((await signIn(OLD)).status).toBe(401);

    const enabled = await onAna("enable");
    expect(enabled.status).toBe(200);
    expect(enabled.body).toEqual(anaJson());
    expect(await visit(session)).toBe(401);
    expect(await visit(await enter(OLD))).toBe(200);
  });

  it.each(["disable", "enable"])("repeating %s changes and records nothing", async (action) => {
    if (action === "enable") await onAna("disable");
    await onAna(action);
    const [before, entries] = [await people(north), await activity()];
    const again = await onAna(action);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(anaJson(action === "enable"));
    expect(await people(north)).toEqual(before);
    expect(await activity()).toEqual(entries);
  });
});

describe("resetting a password (AC9)", () => {
  it("ends the open session and only the new password works", async () => {
    const session = await enter(OLD);
    const res = await onAna("reset-password", { password: NEW });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(anaJson());
    expect(await visit(session)).toBe(401);
    expect((await signIn(OLD)).status).toBe(401);
    expect(await visit(await enter(NEW))).toBe(200);
  });

  it("accepts the new password however the keyboard typed it", async () => {
    await onAna("reset-password", { password: FULL_WIDTH });
    expect((await signIn(FULL_WIDTH)).status).toBe(200);
    expect((await signIn(PLAIN)).status).toBe(200);
  });

  it("does not enable a disabled account", async () => {
    await onAna("disable");
    expect((await onAna("reset-password", { password: NEW })).body).toEqual(anaJson(false));
    expect((await signIn(NEW)).status).toBe(401);
  });

  it.each([undefined, "", "123456789", 1234567890, "a".repeat(1025), { $ne: "" }])(
    "refuses %j before hashing or writing",
    async (password) => {
      const before = await people(north);
      const res = await onAna("reset-password", { password });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(hashSpy).not.toHaveBeenCalled();
      expect(await people(north)).toEqual(before);
      expect(await activity()).toEqual([]);
    },
  );
});

describe("a sign-in that overlaps the change (AC9)", () => {
  it.each([
    ["reset-password", { password: NEW }],
    ["disable", {}],
  ])("%s: the session it gets gives no access", async (action, body) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    // The account has been read with its old hash; the change lands before the answer.
    verifySpy.mockImplementationOnce(async (...args) => {
      await gate;
      return actual.verifyPassword(...args);
    });
    const slow = signIn(OLD).then((r) => r);
    try {
      await vi.waitFor(() => expect(verifySpy).toHaveBeenCalled(), WAIT);
      expect((await onAna(action, body)).status).toBe(200);
    } finally {
      release();
    }
    const late = await slow;
    expect(late.status).toBe(200);
    expect(await visit(cookieOf(late))).toBe(401);
  });
});

describe("activity (AC10)", () => {
  it("has one entry per action with its author and target, and no password anywhere", async () => {
    const { body: juan } = await post(`${northId}/staff`, newcomer());
    await onAna("disable");
    await onAna("enable");
    await onAna("reset-password", { password: NEW });
    const account = { id: ana, username: "ana" };
    expect(await activity()).toEqual(
      [
        ["add-staff", { id: juan.id, username: "juan" }],
        ["disable-staff", account],
        ["enable-staff", account],
        ["reset-password", account],
      ].map(([action, target]) => ({
        _id: expect.anything(),
        at: T0,
        admin: { id: adminId, name: "Dueña" },
        action,
        company: { id: northId, name: "Norte" },
        account: target,
        state: "done",
      })),
    );
    // Sign-ins too, good and bad, so that their attempts and sessions are in the control database.
    await enter(NEW);
    expect((await signIn(OLD, "juan")).status).toBe(401);
    const collections = await control.collections();
    const dump = JSON.stringify(await Promise.all(collections.map((c) => c.find().toArray())));
    for (const kept of ["reset-password", "authVersion", "juan"]) expect(dump).toContain(kept);
    for (const secret of [NEW, OLD, "$argon2"]) expect(dump + errors.join()).not.toContain(secret);
  });

  it("leaves an unconfirmed entry when nobody knows whether it was done", async () => {
    const original = Collection.prototype.updateOne;
    vi.spyOn(Collection.prototype, "updateOne").mockImplementation(function (
      this: Collection,
      ...args: unknown[]
    ) {
      if (this.collectionName === "staff") return Promise.reject(new Error("SECRET-URI lost"));
      return original.apply(this, args as never);
    } as never);
    const res = await onAna("disable");
    expect(res.status).toBe(500);
    expect(res.text + errors.join()).not.toContain("SECRET");
    expect(await activity()).toMatchObject([{ action: "disable-staff", state: "pending" }]);
  });
});

describe("every account route", () => {
  const actions = ["disable", "enable", "reset-password"];
  const body = { password: NEW };

  it("works for a suspended company", async () => {
    await control.collection("companies").updateMany({}, { $set: { status: "suspended" } });
    expect((await post(`${northId}/staff`, newcomer())).status).toBe(201);
    for (const action of actions) expect((await onAna(action, body)).status).toBe(200);
  });

  it("answers 404 for a company or an account that is not there, changing nothing", async () => {
    const before = await people(north);
    for (const company of [UNKNOWN, "junk"]) {
      expect((await post(`${company}/staff`, newcomer())).status).toBe(404);
    }
    for (const action of actions) {
      // The third is a real account, asked for through the other company.
      for (const path of [
        `${northId}/staff/${UNKNOWN}`,
        `${northId}/staff/junk`,
        `${southId}/staff/${ana}`,
      ]) {
        const res = await post(`${path}/${action}`, body);
        expect(res.status, `${path}/${action}`).toBe(404);
        expect(res.body.error.code).toBe("NOT_FOUND");
      }
    }
    expect(await people(north)).toEqual(before);
    expect(await activity()).toEqual([]);
  });

  it("answers busy when 4 hashes are already running, writing nothing", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    hashSpy.mockImplementation(async (plain) => {
      await gate;
      return actual.hashPassword(plain);
    });
    const held = [1, 2, 3, 4].map((i) =>
      post(`${southId}/staff`, newcomer({ username: `u${i}` })).then((r) => r),
    );
    try {
      await vi.waitFor(() => expect(hashSpy).toHaveBeenCalledTimes(4), WAIT);
      expect((await post(`${northId}/staff`, newcomer())).status).toBe(429);
      expect((await onAna("reset-password", body)).status).toBe(429);
      expect(await activity()).toEqual([]);
    } finally {
      release();
      await Promise.all(held);
    }
    expect(await people(north)).toHaveLength(1);
  });

  it("needs a super admin session", async () => {
    const staffCookie = await enter(OLD);
    const before = await people(north);
    for (const session of [null, staffCookie]) {
      expect((await post(`${northId}/staff`, newcomer(), session)).status).toBe(401);
      for (const action of actions) {
        const res = await post(`${northId}/staff/${ana}/${action}`, body, session);
        expect(res.status).toBe(401);
      }
    }
    expect(await people(north)).toEqual(before);
  });
});
