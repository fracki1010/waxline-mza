import request, { type Response } from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureIndexes } from "../src/indexes.js";
import { createStaffModel } from "../src/models/staff.js";
import { DUMMY_HASH, hashPassword, verifyPassword } from "../src/services/hash.js";
import { normalizePassword } from "../src/services/password-input.js";
import { createSessions } from "../src/services/sessions.js";
import { registerCompany, startTestDb, WAIT } from "./helpers.js";

// Real hashing, but verifyPassword is a spy so tests can count calls and hold them open.
vi.mock("../src/services/hash.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/hash.js")>();
  return { ...actual, verifyPassword: vi.fn(actual.verifyPassword) };
});
const actualVerify = (
  await vi.importActual<typeof import("../src/services/hash.js")>("../src/services/hash.js")
).verifyPassword;
const verifySpy = vi.mocked(verifyPassword);

const T0 = new Date("2026-03-01T12:00:00Z");
const ORIGIN = "https://app.example";
const PASS_A = "alpha horse battery";
const PASS_B = "bravo horse battery";

let db: Db;
let dbB: Db;
let dbC: Db;
let control: Db;
let stop: () => Promise<void>;
let app: Express;
let companyA: string;
let hashA: string;
let hashB: string;
let juanA: string;
let juanB: string;

const key = (code: string, username: string) => JSON.stringify([code, username]);
const signIn = (companyCode: unknown, username: unknown, password: unknown, cookie?: string) => {
  const r = request(app).post("/api/auth/sign-in").send({ companyCode, username, password });
  return cookie === undefined ? r : r.set("Cookie", cookie);
};
const setCookies = (res: Response): string[] =>
  (res.headers["set-cookie"] as unknown as string[]) ?? [];
const setStatus = (code: string, status: string) =>
  control.collection("companies").updateOne({ code }, { $set: { status } });
const sessionCount = () => control.collection("staffSessions").countDocuments();
const attemptCount = () => control.collection("staffAttempts").countDocuments();
const withoutDate = (res: Response) => {
  const headers = { ...res.headers };
  delete headers.date;
  return headers;
};

beforeAll(async () => {
  ({ db, control, stop } = await startTestDb());
  dbB = control.client.db(`${db.databaseName}_b`);
  dbC = control.client.db(`${db.databaseName}_c`);
  for (const d of [db, dbB, dbC]) await ensureIndexes(d);
  companyA = (await registerCompany(control, db, { code: "alpha", name: "Alpha" })).id;
  await registerCompany(control, dbB, { code: "bravo", name: "Bravo" });
  await registerCompany(control, dbC, { code: "prov", name: "Prov", status: "provisioning" });
  hashA = await hashPassword(normalizePassword(PASS_A)!);
  hashB = await hashPassword(normalizePassword(PASS_B)!);
  juanA = (
    await createStaffModel(db).createStaff(
      { username: "juan", displayName: "Juan A", passwordHash: hashA },
      T0,
    )
  ).id;
  juanB = (
    await createStaffModel(dbB).createStaff(
      { username: "juan", displayName: "Juan B", passwordHash: hashB },
      T0,
    )
  ).id;
  await createStaffModel(dbC).createStaff(
    { username: "juan", displayName: "Juan C", passwordHash: hashA },
    T0,
  );
  app = createApp({ control, now: () => T0, allowedOrigins: [ORIGIN] });
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  for (const name of ["staffSessions", "staffAttempts"])
    await control.collection(name).deleteMany({});
  await setStatus("alpha", "active");
  await db
    .collection("staff")
    .updateOne(
      { username: "juan" },
      { $set: { passwordHash: hashA, authVersion: 0 }, $unset: { disabledAt: "" } },
    );
  verifySpy.mockClear();
});
afterEach(() => {
  verifySpy.mockImplementation(actualVerify);
});

describe("two companies with the same username", () => {
  it("lets each person in with their own password and company code only", async () => {
    const a = await signIn("alpha", "juan", PASS_A);
    expect(a.status).toBe(200);
    expect(a.body).toEqual({
      user: { id: juanA, displayName: "Juan A" },
      company: { id: companyA, name: "Alpha", code: "alpha" },
    });
    const b = await signIn("bravo", "juan", PASS_B);
    expect(b.status).toBe(200);
    expect(b.body.user).toEqual({ id: juanB, displayName: "Juan B" });
    expect((await signIn("alpha", "juan", PASS_B)).status).toBe(401);
    expect((await signIn("bravo", "juan", PASS_A)).status).toBe(401);
  });

  it("accepts the code with any case and surrounding spaces", async () => {
    expect((await signIn("  ALPHA ", "juan", PASS_A)).status).toBe(200);
  });

  it("counts failures per company: five in one leave the other open", async () => {
    for (let i = 0; i < 5; i++) expect((await signIn("alpha", "juan", "wrong")).status).toBe(401);
    expect((await signIn("alpha", "juan", PASS_A)).status).toBe(429);
    expect((await signIn("bravo", "juan", PASS_B)).status).toBe(200);
    // and per username inside the company
    expect((await signIn("alpha", "other", "wrong")).status).toBe(401);
  });
});

describe("an unknown, malformed or existing company code", () => {
  const typed = ["alpha", "nobody", "a", "ab c", "x".repeat(21), '{"$ne":null}'];

  it("answers the same status, body and headers for attempts 1 to 6, paying a verification each time", async () => {
    const rows: Response[][] = [];
    for (const code of typed) {
      const rounds: Response[] = [];
      for (let i = 0; i < 6; i++) rounds.push(await signIn(code, "juan", "wrong password"));
      rows.push(rounds);
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const [first, ...others] = rows.map((r) => r[attempt]!);
      expect(first!.status).toBe(attempt < 5 ? 401 : 429);
      for (const res of others) {
        expect(res.status).toBe(first!.status);
        expect(res.body).toEqual(first!.body);
        expect(withoutDate(res)).toEqual(withoutDate(first!));
      }
    }
    // five paid verifications per code, none for the locked sixth
    expect(verifySpy).toHaveBeenCalledTimes(typed.length * 5);
    const dummies = verifySpy.mock.calls.filter((c) => c[1] === DUMMY_HASH).length;
    expect(dummies).toBe((typed.length - 1) * 5);
  });

  it("does not let the correct password through a malformed or unknown code", async () => {
    for (const code of ["nobody", "a", "ab c"]) {
      expect((await signIn(code, "juan", PASS_A)).status).toBe(401);
    }
    expect(await sessionCount()).toBe(0);
  });

  it("treats a company that is still being created as unknown", async () => {
    const res = await signIn("prov", "juan", PASS_A);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(verifySpy.mock.calls[0]?.[1]).toBe(DUMMY_HASH);
    expect(await sessionCount()).toBe(0);
  });
});

describe("a suspended company", () => {
  beforeEach(async () => {
    await setStatus("alpha", "suspended");
  });

  it("says so only to the correct password, with no session and no cookie", async () => {
    const wrong = await signIn("alpha", "juan", "wrong password");
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
    const right = await signIn("alpha", "juan", PASS_A);
    expect(right.status).toBe(403);
    expect(right.body.error.code).toBe("COMPANY_SUSPENDED");
    expect(setCookies(right)).toHaveLength(0);
    expect(await sessionCount()).toBe(0);
  });

  it("leaves the session carried by the request alone", async () => {
    const carried = (
      await createSessions(control).create(
        { companyId: companyA, staffId: juanA, authVersion: 0 },
        T0,
      )
    ).id;
    expect((await signIn("alpha", "juan", PASS_A, `__session=${carried}`)).status).toBe(403);
    expect(await sessionCount()).toBe(1);
  });

  it("clears the failure count on a correct password", async () => {
    for (let i = 0; i < 4; i++) await signIn("alpha", "juan", "wrong password");
    expect((await signIn("alpha", "juan", PASS_A)).status).toBe(403);
    expect(await attemptCount()).toBe(0);
    for (let i = 0; i < 5; i++)
      expect((await signIn("alpha", "juan", "wrong password")).status).toBe(401);
  });

  it("gives a disabled account the generic 401", async () => {
    await createStaffModel(db).disable(juanA, T0);
    const res = await signIn("alpha", "juan", PASS_A);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });
});

describe("the lockout key", () => {
  it("stores a very long code cut short", async () => {
    expect((await signIn("x".repeat(5000), "juan", "wrong password")).status).toBe(401);
    const [attempt] = await control.collection("staffAttempts").find().toArray();
    expect(attempt!._id).toEqual(key("x".repeat(64), "juan"));
  });

  it("is the typed code and the username, in a form no typing can make ambiguous", async () => {
    await signIn("  ALPHA ", "Juan", "wrong password");
    const ids = (await control.collection("staffAttempts").find().toArray()).map((d) => d._id);
    expect(ids).toEqual([key("alpha", "juan")]);
  });
});

describe("after a password reset", () => {
  it("lets the person in with the new password, and the session works", async () => {
    await createStaffModel(db).setPassword(juanA, hashB);
    expect((await signIn("alpha", "juan", PASS_A)).status).toBe(401);
    const res = await signIn("alpha", "juan", PASS_B);
    expect(res.status).toBe(200);
    const cookie = setCookies(res)[0]!.split(";")[0]!;
    expect((await request(app).get("/api/auth/me").set("Cookie", cookie)).status).toBe(200);
  });
});

describe("a password reset that overlaps a sign-in", () => {
  it("leaves a cookie the gate refuses", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    verifySpy.mockImplementation(async (plain, hash) => {
      await held;
      return actualVerify(plain, hash);
    });
    const pending = signIn("alpha", "juan", PASS_A).then((r) => r);
    await vi.waitFor(() => expect(verifySpy).toHaveBeenCalled(), WAIT);
    await createStaffModel(db).setPassword(juanA, hashB);
    release();
    const res = await pending;
    expect(res.status).toBe(200);
    const cookie = setCookies(res)[0]!.split(";")[0]!;
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(401);
  });
});

describe("company code validation", () => {
  it.each([
    ["missing", undefined],
    ["blank", "   "],
    ["a number", 5],
    ["an operator", { $ne: null }],
  ])("refuses %s with 400 before any lookup", async (_name, code) => {
    const res = await signIn(code, "juan", PASS_A);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(verifySpy).not.toHaveBeenCalled();
    expect(await attemptCount()).toBe(0);
  });
});
