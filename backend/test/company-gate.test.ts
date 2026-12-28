import request, { type Response } from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureIndexes } from "../src/indexes.js";
import { createStaffModel } from "../src/models/staff.js";
import { createSessions } from "../src/services/sessions.js";
import { registerCompany, startTestDb } from "./helpers.js";

const T0 = new Date("2026-03-01T12:00:00Z");
const HOUR = 3_600_000;
const ORIGIN = "https://app.example";
const SESSION_RE =
  /^__session=([A-Za-z0-9_-]{43}); HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=1209600$/;
const CLEARED = "__session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";

let db: Db;
let dbB: Db;
let control: Db;
let stop: () => Promise<void>;
let current: Date;
let app: Express;
let companyA: string;
let companyB: string;
let anaId: string;
let beaId: string;

const sessions = () => createSessions(control);
const staffA = () => createStaffModel(db);
const login = async (companyId: string, staffId: string, authVersion = 0) =>
  `__session=${(await sessions().create({ companyId, staffId, authVersion }, current)).id}`;
const setCookies = (res: Response): string[] =>
  (res.headers["set-cookie"] as unknown as string[]) ?? [];
const get = (path: string, cookie: string, headers: Record<string, string> = {}) =>
  request(app).get(path).set("Cookie", cookie).set(headers);
const setStatus = (id: string, status: string) =>
  control
    .collection("companies")
    .updateOne({ $expr: { $eq: [{ $toString: "$_id" }, id] } }, { $set: { status } });
function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.body.error.code).toBe(code);
}

beforeAll(async () => {
  ({ db, control, stop } = await startTestDb());
  dbB = control.client.db(`${db.databaseName}_b`);
  await ensureIndexes(db);
  await ensureIndexes(dbB);
  companyA = (await registerCompany(control, db, { code: "alpha", name: "Alpha" })).id;
  companyB = (await registerCompany(control, dbB, { code: "bravo", name: "Bravo" })).id;
  anaId = (
    await staffA().createStaff({ username: "ana", displayName: "Ana", passwordHash: "x" }, T0)
  ).id;
  beaId = (
    await createStaffModel(dbB).createStaff(
      { username: "bea", displayName: "Bea", passwordHash: "x" },
      T0,
    )
  ).id;
  current = T0;
  app = createApp({
    control,
    now: () => current,
    allowedOrigins: [ORIGIN],
    mountProtected: (router) => {
      router.get("/people", async (_req, res) => {
        res.json(await res.locals.services.staff.list());
      });
    },
  });
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  current = T0;
  await db
    .collection("staff")
    .updateMany({}, { $set: { authVersion: 0 }, $unset: { disabledAt: "" } });
  await setStatus(companyA, "active");
  await control.collection("staffSessions").deleteMany({});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("a suspended company", () => {
  it("is refused with 403, keeps the session, and works again once active", async () => {
    const cookie = await login(companyA, anaId);
    await setStatus(companyA, "suspended");
    for (const path of ["/api/people", "/api/auth/me"]) {
      expectError(await get(path, cookie), 403, "COMPANY_SUSPENDED");
    }
    expect(await control.collection("staffSessions").countDocuments()).toBe(1);
    await setStatus(companyA, "active");
    expect((await get("/api/people", cookie)).status).toBe(200);
  });

  it("still refreshes the cookie of a touched session", async () => {
    const cookie = await login(companyA, anaId);
    await setStatus(companyA, "suspended");
    current = new Date(T0.getTime() + 2 * HOUR);
    const res = await get("/api/people", cookie);
    expectError(res, 403, "COMPANY_SUSPENDED");
    expect(setCookies(res)).toEqual([
      `${cookie}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=1209600`,
    ]);
    expect(setCookies(res)[0]).toMatch(SESSION_RE);
  });

  it("answers 403 before a header mismatch", async () => {
    const cookie = await login(companyA, anaId);
    await setStatus(companyA, "suspended");
    expectError(
      await get("/api/people", cookie, { "X-Company-Id": companyB }),
      403,
      "COMPANY_SUSPENDED",
    );
  });

  it("lets the member sign out", async () => {
    const cookie = await login(companyA, anaId);
    await setStatus(companyA, "suspended");
    const out = await request(app).post("/api/auth/sign-out").set("Cookie", cookie);
    expect(out.status).toBe(204);
    expect(setCookies(out)).toEqual([CLEARED]);
    expect(await control.collection("staffSessions").countDocuments()).toBe(0);
  });
});

describe("the company header", () => {
  it("refuses another company with 409 and keeps the session", async () => {
    const cookie = await login(companyA, anaId);
    expectError(
      await get("/api/people", cookie, { "X-Company-Id": companyB }),
      409,
      "COMPANY_MISMATCH",
    );
    expect(await control.collection("staffSessions").countDocuments()).toBe(1);
    expect((await get("/api/people", cookie)).status).toBe(200);
  });

  it("still refreshes the cookie of a touched session on the 409", async () => {
    const cookie = await login(companyA, anaId);
    current = new Date(T0.getTime() + 2 * HOUR);
    const res = await get("/api/people", cookie, { "X-Company-Id": companyB });
    expectError(res, 409, "COMPANY_MISMATCH");
    expect(setCookies(res)[0]).toMatch(SESSION_RE);
  });

  it("refuses an empty header instead of ignoring it", async () => {
    const cookie = await login(companyA, anaId);
    expectError(await get("/api/people", cookie, { "X-Company-Id": "" }), 409, "COMPANY_MISMATCH");
  });

  it("answers 401 first when there is no session", async () => {
    const res = await request(app).get("/api/people").set("X-Company-Id", companyB);
    expectError(res, 401, "UNAUTHENTICATED");
  });

  it("accepts its own company id and none at all", async () => {
    const cookie = await login(companyA, anaId);
    expect((await get("/api/people", cookie, { "X-Company-Id": companyA })).status).toBe(200);
    expect((await get("/api/people", cookie)).status).toBe(200);
  });

  it("shows each session only its own company, and the header cannot change it", async () => {
    const a = await login(companyA, anaId);
    const b = await login(companyB, beaId);
    expect(
      (await get("/api/people", a)).body.map((p: { displayName: string }) => p.displayName),
    ).toEqual(["Ana"]);
    expect(
      (await get("/api/people", b)).body.map((p: { displayName: string }) => p.displayName),
    ).toEqual(["Bea"]);
    expectError(await get("/api/people", a, { "X-Company-Id": companyB }), 409, "COMPANY_MISMATCH");
    expectError(await get("/api/people", b, { "X-Company-Id": companyA }), 409, "COMPANY_MISMATCH");
  });
});

describe("the account behind a session", () => {
  it("is refused once disabled, and stays refused after it is enabled again", async () => {
    const cookie = await login(companyA, anaId);
    await staffA().disable(anaId, T0);
    const res = await get("/api/people", cookie);
    expectError(res, 401, "UNAUTHENTICATED");
    expect(setCookies(res)).toEqual([CLEARED]);
    await staffA().enable(anaId);
    expectError(await get("/api/people", cookie), 401, "UNAUTHENTICATED");
    expect((await get("/api/people", await login(companyA, anaId, 1))).status).toBe(200);
  });

  it("is refused after a password change", async () => {
    const cookie = await login(companyA, anaId);
    await staffA().setPassword(anaId, "another-hash");
    const res = await get("/api/auth/me", cookie);
    expectError(res, 401, "UNAUTHENTICATED");
    expect(setCookies(res)).toEqual([CLEARED]);
  });

  it("answers 401, not the suspension, to someone who lost access", async () => {
    const outdated = await login(companyA, anaId);
    await staffA().setPassword(anaId, "another-hash");
    const disabled = await login(companyA, anaId, 1);
    await setStatus(companyA, "suspended");
    expectError(await get("/api/people", outdated), 401, "UNAUTHENTICATED");
    await staffA().disable(anaId, T0);
    expectError(await get("/api/people", disabled), 401, "UNAUTHENTICATED");
  });

  it("is refused when the company record is gone or not finished", async () => {
    const id = (
      await registerCompany(control, control.client.db(`${db.databaseName}_g`), {
        code: "ghost",
        name: "Ghost",
        status: "provisioning",
      })
    ).id;
    const cookie = await login(id, anaId);
    expectError(await get("/api/people", cookie), 401, "UNAUTHENTICATED");
    await control.collection("companies").deleteOne({ code: "ghost" });
    expectError(await get("/api/people", cookie), 401, "UNAUTHENTICATED");
  });
});

describe("what a signed-in member learns", () => {
  it("holds exactly the user and the company, never the database, status or version", async () => {
    const res = await get("/api/auth/me", await login(companyA, anaId));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: anaId, displayName: "Ana" },
      company: { id: companyA, name: "Alpha", code: "alpha" },
    });
    expect(res.text).not.toMatch(/dbName|status|authVersion|test_/);
  });
});

describe("one company failing", () => {
  it("answers 500 for it while another keeps answering", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await control.collection("companies").insertOne({
      name: "Broken",
      nameKey: "broken",
      code: "broken",
      dbName: "not.a.valid.name",
      status: "active",
      createdAt: T0,
    });
    const bad = await login(
      (await control.collection("companies").findOne({ code: "broken" }))!._id.toHexString(),
      anaId,
    );
    const res = await get("/api/people", bad);
    expectError(res, 500, "INTERNAL_ERROR");
    expect(res.text).not.toMatch(/not\.a\.valid|dbName|Mongo/i);
    expect((await get("/api/people", await login(companyA, anaId))).status).toBe(200);
  });
});
