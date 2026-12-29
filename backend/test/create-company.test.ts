import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Collection, type Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureControlIndexes } from "../src/indexes.js";
import { createAdminModel } from "../src/models/admin.js";
import { hashPassword } from "../src/services/hash.js";
import { createSessions } from "../src/services/sessions.js";
import { registerCompany, startTestDb, WAIT } from "./helpers.js";

vi.mock("../src/services/hash.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/hash.js")>();
  return { ...actual, hashPassword: vi.fn(actual.hashPassword) };
});
const actualHash = (
  await vi.importActual<typeof import("../src/services/hash.js")>("../src/services/hash.js")
).hashPassword;
const hashSpy = vi.mocked(hashPassword);

// In the future, so MongoDB never purges a session in the middle of a test.
const T0 = new Date("2099-03-01T12:00:00Z");
const REQUEST = "11111111-1111-4111-8111-111111111111";
const OTHER_REQUEST = "22222222-2222-4222-8222-222222222222";
const PASSWORD = "first staff password";

let db: Db;
let control: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;
let adminId: string;
let errors: string[];

const body = (over: Record<string, unknown> = {}) => ({
  requestId: REQUEST,
  name: "Lavadero Norte",
  staff: { displayName: "Ana Paz", username: "Ana", password: PASSWORD },
  ...over,
});
const staffWith = (over: Record<string, unknown>) => ({ staff: { ...body().staff, ...over } });
const create = (payload: object = body(), session: string | null = cookie) => {
  const r = request(app).post("/api/admin/companies").send(payload);
  return session === null ? r : r.set("Cookie", session);
};
const companies = () => control.collection("companies").find().toArray();
const activity = () => control.collection("activity").find().toArray();
const signIn = (username = "ana", password = PASSWORD) =>
  request(app).post("/api/auth/sign-in").send({ username, password });

// Makes one operation fail, once, on one collection.
function failOnce(
  method: "insertOne" | "updateOne" | "createIndex" | "findOneAndUpdate",
  on: string,
) {
  const original = Collection.prototype[method] as (...args: unknown[]) => unknown;
  let failed = false;
  vi.spyOn(Collection.prototype, method).mockImplementation(function (
    this: Collection,
    ...args: unknown[]
  ) {
    if (!failed && this.collectionName === on) {
      failed = true;
      return Promise.reject(new Error("SECRET-URI down"));
    }
    return original.apply(this, args);
  } as never);
  return () => failed;
}

beforeAll(async () => {
  ({ db, control, stop } = await startTestDb());
  await ensureControlIndexes(control);
  adminId = (
    await createAdminModel(control).create(
      { username: "duena", displayName: "Dueña", passwordHash: "x" },
      T0,
    )
  ).id;
  const sessions = createSessions(control, "adminSessions");
  cookie = `__session=${(await sessions.create({ adminId, authVersion: 0 }, T0)).id}`;
  app = createApp({ control, now: () => T0, allowedOrigins: [] });
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await control.collection("companies").deleteMany({});
  await control.collection("activity").deleteMany({});
  await control.collection("staffAttempts").deleteMany({});
  await db.collection("staff").deleteMany({});
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a.join(" ")));
});
afterEach(() => {
  vi.restoreAllMocks();
  hashSpy.mockReset().mockImplementation(actualHash);
});

describe("creating a company (AC5)", () => {
  it("answers the company as active, without where its data lives", async () => {
    const res = await create();
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      name: "Lavadero Norte",
      status: "active",
      createdAt: T0.toISOString(),
    });
    expect((await companies())[0]?.dbName).toMatch(/^waxline_c_[0-9a-f]{24}$/);
  });

  it("lets its first staff member in, to an empty app", async () => {
    const other = await registerCompany(control, db, { usernames: ["otra"] });
    await db.collection("customers").insertOne({ name: "De otra empresa" });
    const { body: company } = await create();
    expect(company.id).not.toBe(other.id);
    const res = await signIn();
    expect(res.status).toBe(200);
    expect(res.body.user.displayName).toBe("Ana Paz");
    const session = res.headers["set-cookie"]![0]!.split(";")[0]!;
    const get = async (path: string) =>
      (await request(app).get(`/api${path}`).set("Cookie", session)).body;
    const range = "?from=2000-01-01T00:00:00.000Z&to=2100-01-01T00:00:00.000Z";
    for (const name of ["customers", "products", "services", "sales", "appointments"]) {
      expect(await get(`/${name}${range}`), name).toEqual({ [name]: [] });
    }
    expect(await get("/staff")).toEqual({
      staff: [{ id: res.body.user.id, displayName: "Ana Paz", active: true }],
    });
  });

  it("starts with its indexes and the default vehicle type", async () => {
    await create();
    const own = control.client.db((await companies())[0]?.dbName as string);
    expect(await own.collection("vehicle_types").find().toArray()).toMatchObject([
      { name: "auto", active: true },
    ]);
    const indexes = await own.collection("staff").indexes();
    expect(indexes.some((i) => i.unique && i.key.username === 1)).toBe(true);
  });

  it("records one entry with author, company and account, and no password (AC10)", async () => {
    const { body: company } = await create();
    const { body: signedIn } = await signIn();
    const entries = await activity();
    expect(entries).toEqual([
      {
        _id: expect.anything(),
        at: T0,
        admin: { id: adminId, name: "Dueña" },
        action: "create-company",
        company: { id: company.id, name: "Lavadero Norte" },
        account: { id: signedIn.user.id, username: "ana" },
        state: "done",
      },
    ]);
    const everything = JSON.stringify([entries, await companies()]) + errors.join();
    expect(everything).not.toContain(PASSWORD);
    expect(everything).not.toContain("$argon2");
  });
});

describe("a creation that fails halfway (AC6)", () => {
  it.each([
    ["writing the activity entry", "insertOne", "activity"],
    ["writing the company", "insertOne", "companies"],
    ["building its indexes", "createIndex", "staff"],
    ["creating the first account", "insertOne", "staff"],
    ["adding the default vehicle type", "updateOne", "vehicle_types"],
    ["the final activation", "findOneAndUpdate", "companies"],
  ] as const)("%s: nothing is active, and the retry leaves one", async (_n, method, on) => {
    const failed = failOnce(method, on);
    const first = await create();
    expect(failed()).toBe(true);
    expect(first.status).toBe(500);
    expect(first.body.error.code).toBe("CREATION_FAILED");
    expect(first.text + errors.join()).not.toContain("SECRET");
    expect((await companies()).filter((c) => c.status !== "provisioning")).toEqual([]);
    expect((await signIn()).status).toBe(401);
    expect((await activity()).filter((e) => e.state === "done")).toEqual([]);

    expect((await create()).status).toBe(201);
    expect((await companies()).map((c) => c.status)).toEqual(["active"]);
    expect((await signIn()).status).toBe(200);
    expect((await activity()).filter((e) => e.state === "done")).toHaveLength(1);
  });

  it("frees the username and the name for another request too", async () => {
    failOnce("insertOne", "staff");
    await create();
    const again = await create(body({ requestId: OTHER_REQUEST, name: "lavadero  norte" }));
    expect(again.status).toBe(201);
    expect(await companies()).toHaveLength(1);
    expect((await signIn()).status).toBe(200);
  });

  it("is not blocked by a creation that was abandoned holding the username (AC15)", async () => {
    await registerCompany(control, db, {
      usernames: ["ana"],
      name: "Abandonada",
      status: "provisioning",
    });
    const res = await create();
    expect(res.status).toBe(201);
    expect((await companies()).map((c) => [c.name, c.status])).toEqual([
      ["Lavadero Norte", "active"],
    ]);
    expect((await signIn()).status).toBe(200);
  });

  it("leaves no entry when it is certain that nothing was created", async () => {
    failOnce("insertOne", "staff");
    await create();
    expect(await activity()).toEqual([]);
  });

  it("leaves an unconfirmed entry when the activation has no answer", async () => {
    failOnce("findOneAndUpdate", "companies");
    await create();
    expect(await activity()).toMatchObject([{ state: "pending" }]);
  });

  // The write reached the database and only its answer was lost.
  it("finds the company again when the activation worked but its answer was lost", async () => {
    const original = Collection.prototype.findOneAndUpdate;
    let lost = false;
    vi.spyOn(Collection.prototype, "findOneAndUpdate").mockImplementation(async function (
      this: Collection,
      ...args: unknown[]
    ) {
      const doc = await original.apply(this, args as never);
      if (!lost && this.collectionName === "companies") {
        lost = true;
        throw new Error("connection lost");
      }
      return doc;
    } as never);
    expect((await create()).status).toBe(500);
    expect(lost).toBe(true);
    const again = await create();
    expect(again.status).toBe(200);
    expect(again.body.status).toBe("active");
    expect(await companies()).toHaveLength(1);
    expect((await signIn()).status).toBe(200);
    // One creation, one entry: still unconfirmed, because nobody saw it finish.
    expect(await activity()).toMatchObject([{ state: "pending", action: "create-company" }]);
  });
});

describe("the same creation more than once (AC6)", () => {
  it("answers the finished company again, changing nothing", async () => {
    const first = await create();
    hashSpy.mockClear();
    const again = await create();
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(hashSpy).not.toHaveBeenCalled();
    expect(await companies()).toHaveLength(1);
    expect(await activity()).toHaveLength(1);
  });

  it("leaves one active company when two arrive at once", async () => {
    for (let round = 0; round < 5; round++) {
      await control.collection("companies").deleteMany({});
      await control.collection("activity").deleteMany({});
      const both = await Promise.all([create(), create()]);
      // The one that lost may only answer the winner's company or "try again".
      for (const res of both) {
        if (res.status === 500) expect(res.body.error.code).toBe("CREATION_FAILED");
        else expect([200, 201]).toContain(res.status);
      }
      expect(both.filter((r) => r.status === 201)).toHaveLength(1);
      expect((await companies()).map((c) => c.status)).toEqual(["active"]);
      expect((await signIn()).status).toBe(200);
      expect(await activity()).toMatchObject([{ state: "done" }]);
      expect((await create()).status).toBe(200);
    }
  });

  it.each([
    ["username", { name: "Otro Nombre" }, "ana"],
    ["name", { staff: { displayName: "Otra", username: "otra", password: PASSWORD } }, "otra"],
  ])(
    "leaves one when two different requests want the same %s at once",
    async (_field, over, otherUser) => {
      for (let round = 0; round < 5; round++) {
        await control.collection("companies").deleteMany({});
        await control.collection("activity").deleteMany({});
        const both = await Promise.all([
          create(),
          create(body({ requestId: OTHER_REQUEST, ...over })),
        ]);
        expect(both.filter((r) => r.status === 201)).toHaveLength(1);
        const loser = both.find((r) => r.status !== 201);
        expect(["CREATION_FAILED", "USERNAME_TAKEN", "NAME_TAKEN"]).toContain(
          loser?.body.error.code,
        );
        const winner = both.find((r) => r.status === 201);
        const left = await companies();
        expect(left.map((c) => [c._id.toHexString(), c.status])).toEqual([
          [winner?.body.id, "active"],
        ]);
        expect((await signIn(winner === both[0] ? "ana" : otherUser)).status).toBe(200);
        expect(await activity()).toMatchObject([{ state: "done" }]);
      }
    },
  );

  it("leaves one usable account when a new company and an added account race for a username", async () => {
    const added = "an added password";
    for (let round = 0; round < 5; round++) {
      await control.collection("companies").deleteMany({});
      await control.collection("activity").deleteMany({});
      await db.collection("staff").deleteMany({});
      const existing = await registerCompany(control, db, { usernames: ["otra"] });
      const both = await Promise.all([
        create(),
        request(app)
          .post(`/api/admin/companies/${existing.id}/staff`)
          .set("Cookie", cookie)
          .send({ displayName: "Ana Otra", username: "ANA", password: added }),
      ]);
      expect(both.filter((r) => r.status === 201)).toHaveLength(1);
      const [fromCompany, fromStaff] = both;
      const [winner, loser] = fromStaff!.status === 201 ? [added, PASSWORD] : [PASSWORD, added];
      expect((await signIn("ana", winner)).status).toBe(200);
      expect((await signIn("ana", loser)).status).toBe(401);
      const holders = (await companies()).filter((c) => c.usernames.includes("ana"));
      expect(holders.map((c) => c.status)).toEqual(["active"]);
      if (fromCompany!.status !== 201) {
        expect(["CREATION_FAILED", "USERNAME_TAKEN"]).toContain(fromCompany!.body.error.code);
      }
    }
  });

  it("does not let an attempt that was overtaken bring its company back", async () => {
    // The first attempt stops before activating; the second discards it and finishes.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const original = Collection.prototype.updateOne;
    let held = false;
    vi.spyOn(Collection.prototype, "updateOne").mockImplementation(async function (
      this: Collection,
      ...args: unknown[]
    ) {
      if (!held && this.collectionName === "vehicle_types") {
        held = true;
        await gate;
      }
      return original.apply(this, args as never);
    } as never);
    const slow = create().then((r) => r);
    await vi.waitFor(() => expect(held).toBe(true), WAIT);
    const fast = await create();
    release();
    const late = await slow;
    expect(fast.status).toBe(201);
    expect(late.status).toBe(200);
    expect(late.body).toEqual(fast.body);
    expect(await companies()).toHaveLength(1);
    expect(await activity()).toHaveLength(1);
  });
});

describe("refusals", () => {
  it.each([
    ["USERNAME_TAKEN", { staff: { ...body().staff, username: " ANA " }, name: "Otra" }],
    ["NAME_TAKEN", { staff: { ...body().staff, username: "otra" }, name: "lavadero   NORTE" }],
  ])("answers %s, leaving no entry and the first company as it was", async (code, over) => {
    await create();
    const before = await companies();
    const res = await create(body({ requestId: OTHER_REQUEST, ...over }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe(code);
    if (code === "USERNAME_TAKEN")
      expect(res.body.error.message).toBe("That username is already in use.");
    expect(await companies()).toEqual(before);
    expect(await activity()).toHaveLength(1);
  });

  // AC15: whoever holds it, nothing is created and nothing is left active.
  it.each([
    ["an active account", "active", false],
    ["a disabled account", "active", true],
    ["an account of a suspended company", "suspended", false],
  ] as const)("refuses a username held by %s of another company", async (_n, status, disabled) => {
    await db.collection("staff").deleteMany({});
    await db.collection("staff").insertOne({
      username: "ana",
      displayName: "Otra Ana",
      passwordHash: "x",
      createdAt: T0,
      ...(disabled ? { disabledAt: T0 } : {}),
    });
    const holder = await registerCompany(control, db, { status });
    const before = await companies();
    const res = await create();
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("USERNAME_TAKEN");
    expect(await companies()).toEqual(before);
    expect(before.map((c) => c._id.toHexString())).toEqual([holder.id]);
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(await activity()).toEqual([]);
    expect((await signIn("ana", PASSWORD)).status).toBe(401);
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
      const res = await create(body(staffWith({ username: typed })));
      expect(res.status).toBe(409);
      expect(res.body.error).toEqual({
        code: "USERNAME_TAKEN",
        message: "That username is already in use.",
      });
      expect(await companies()).toEqual([]);
      expect(await activity()).toEqual([]);
    } finally {
      await admins.deleteOne({ username: "jefe" });
    }
  });

  it("still answers a finished creation again, even if its username became a super admin's", async () => {
    expect((await create()).status).toBe(201);
    await control
      .collection("admins")
      .updateOne({ username: "duena" }, { $set: { username: "ana" } });
    try {
      expect((await create()).status).toBe(200);
    } finally {
      await control
        .collection("admins")
        .updateOne({ username: "ana" }, { $set: { username: "duena" } });
    }
  });

  it.each([
    ["no request id", { requestId: undefined }],
    ["a malformed request id", { requestId: "1" }],
    ["an operator as request id", { requestId: { $ne: null } }],
    ["a blank name", { name: "  " }],
    ["a name over 100", { name: "a".repeat(101) }],
    ["no staff", { staff: undefined }],
    ["staff as a list", { staff: [] }],
    ["a blank display name", staffWith({ displayName: " " })],
    ["a display name over 100", staffWith({ displayName: "a".repeat(101) })],
    ["a blank username", staffWith({ username: " " })],
    ["a username over 64", staffWith({ username: "a".repeat(65) })],
    ["a broken username", staffWith({ username: "\ud800" })],
    ["a short password", staffWith({ password: "123456789" })],
    ["a password over 1024", staffWith({ password: "a".repeat(1025) })],
    ["a password that is not text", staffWith({ password: 1234567890 })],
  ])("refuses %s before hashing or writing", async (_name, over) => {
    const res = await create(body(over));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(hashSpy).not.toHaveBeenCalled();
    expect(await companies()).toEqual([]);
    expect(await activity()).toEqual([]);
  });

  it("answers busy when 4 hashes are already running, writing nothing", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    hashSpy.mockImplementation(async (plain) => {
      await gate;
      return actualHash(plain);
    });
    const held = Array.from({ length: 4 }, (_, i) =>
      create(
        body({
          requestId: REQUEST.replace(/1$/, `${i + 2}`),
          name: `N${i}`,
          staff: { ...body().staff, username: `user${i}` },
        }),
      ).then((r) => r),
    );
    try {
      await vi.waitFor(() => expect(hashSpy).toHaveBeenCalledTimes(4), WAIT);
      const res = await create();
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe("TOO_MANY_REQUESTS");
    } finally {
      release();
      await Promise.all(held);
    }
    expect((await companies()).map((c) => c.name).sort()).toEqual([0, 1, 2, 3].map((i) => `N${i}`));
  });

  it("needs a super admin session", async () => {
    expect((await create(body(), null)).status).toBe(401);
    expect(await companies()).toEqual([]);
  });
});
