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
let companyB: string;
let hashA: string;
let hashB: string;
let juanA: string;
let beaB: string;

const signIn = (username: unknown, password: unknown, cookie?: string) => {
  const r = request(app).post("/api/auth/sign-in").send({ username, password });
  return cookie === undefined ? r : r.set("Cookie", cookie);
};
const setCookies = (res: Response): string[] =>
  (res.headers["set-cookie"] as unknown as string[]) ?? [];
const setStatus = (nameKey: string, status: string) =>
  control.collection("companies").updateOne({ nameKey }, { $set: { status } });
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
  companyA = (await registerCompany(control, db, { usernames: ["juan", "ana"], name: "Alpha" })).id;
  companyB = (await registerCompany(control, dbB, { usernames: ["bea"], name: "Bravo" })).id;
  await registerCompany(control, dbC, {
    usernames: ["cris"],
    name: "Prov",
    status: "provisioning",
  });
  hashA = await hashPassword(normalizePassword(PASS_A)!);
  hashB = await hashPassword(normalizePassword(PASS_B)!);
  juanA = (
    await createStaffModel(db).createStaff(
      { username: "juan", displayName: "Juan A", passwordHash: hashA },
      T0,
    )
  ).id;
  await createStaffModel(db).createStaff(
    { username: "ana", displayName: "Ana A", passwordHash: hashA },
    T0,
  );
  beaB = (
    await createStaffModel(dbB).createStaff(
      { username: "bea", displayName: "Bea B", passwordHash: hashB },
      T0,
    )
  ).id;
  await createStaffModel(dbC).createStaff(
    { username: "cris", displayName: "Cris C", passwordHash: hashA },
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

describe("staff of two companies on the same app (AC18)", () => {
  it("sends each person to their own company with only a username and a password", async () => {
    const a = await signIn("juan", PASS_A);
    expect(a.status).toBe(200);
    expect(a.body).toEqual({
      user: { id: juanA, displayName: "Juan A" },
      company: { id: companyA, name: "Alpha" },
    });
    const b = await signIn("bea", PASS_B);
    expect(b.status).toBe(200);
    expect(b.body).toEqual({
      user: { id: beaB, displayName: "Bea B" },
      company: { id: companyB, name: "Bravo" },
    });
    expect((await signIn("juan", PASS_B)).status).toBe(401);
    expect((await signIn("bea", PASS_A)).status).toBe(401);
  });

  it("reads the same username with any case and surrounding spaces", async () => {
    expect((await signIn("  JUAN ", PASS_A)).body.company.id).toBe(companyA);
  });

  it("shows nothing like a code anywhere in the answer", async () => {
    expect((await signIn("juan", PASS_A)).text).not.toMatch(/code/i);
  });
});

describe("an unknown or existing username (AC16)", () => {
  const typed = ["juan", "nobody", "x".repeat(64), '{"$ne":null}', "cris"];

  it("answers the same status, body and headers for attempts 1 to 6, paying a verification each time", async () => {
    const rows: Response[][] = [];
    for (const username of typed) {
      const rounds: Response[] = [];
      for (let i = 0; i < 6; i++) rounds.push(await signIn(username, "wrong password"));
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
    // five paid verifications per username, none for the locked sixth
    expect(verifySpy).toHaveBeenCalledTimes(typed.length * 5);
    const dummies = verifySpy.mock.calls.filter((c) => c[1] === DUMMY_HASH).length;
    expect(dummies).toBe((typed.length - 1) * 5);
  });

  it("does not let the correct password of someone else through an unknown username", async () => {
    expect((await signIn("nobody", PASS_A)).status).toBe(401);
    expect(await sessionCount()).toBe(0);
  });

  it("treats a company that is still being created as unknown", async () => {
    const res = await signIn("cris", PASS_A);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(verifySpy.mock.calls[0]?.[1]).toBe(DUMMY_HASH);
    expect(await sessionCount()).toBe(0);
  });
});

describe("failed attempts for one username (AC17)", () => {
  it("lock that username only: anyone else, of the same company or another, still gets in", async () => {
    for (let i = 0; i < 5; i++) expect((await signIn("juan", "wrong")).status).toBe(401);
    expect((await signIn("juan", PASS_A)).status).toBe(429);
    expect((await signIn("ana", PASS_A)).body.company.id).toBe(companyA);
    expect((await signIn("bea", PASS_B)).body.company.id).toBe(companyB);
  });
});

describe("a suspended company", () => {
  beforeEach(async () => {
    await setStatus("alpha", "suspended");
  });

  it("says so only to the correct password, with no session and no cookie", async () => {
    const wrong = await signIn("juan", "wrong password");
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
    const right = await signIn("juan", PASS_A);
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
    expect((await signIn("juan", PASS_A, `__session=${carried}`)).status).toBe(403);
    expect(await sessionCount()).toBe(1);
  });

  it("clears the failure count on a correct password", async () => {
    for (let i = 0; i < 4; i++) await signIn("juan", "wrong password");
    expect((await signIn("juan", PASS_A)).status).toBe(403);
    expect(await attemptCount()).toBe(0);
    for (let i = 0; i < 5; i++) expect((await signIn("juan", "wrong password")).status).toBe(401);
  });

  it("gives a disabled account the generic 401", async () => {
    await createStaffModel(db).disable(juanA, T0);
    const res = await signIn("juan", PASS_A);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });
});

describe("the lockout key", () => {
  it("is the username as the staff lookup reads it", async () => {
    await signIn("  Juan ", "wrong password");
    const ids = (await control.collection("staffAttempts").find().toArray()).map((d) => d._id);
    expect(ids).toEqual(["juan"]);
  });
});

describe("after a password reset", () => {
  it("lets the person in with the new password, and the session works", async () => {
    await createStaffModel(db).setPassword(juanA, hashB);
    expect((await signIn("juan", PASS_A)).status).toBe(401);
    const res = await signIn("juan", PASS_B);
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
    const pending = signIn("juan", PASS_A).then((r) => r);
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

describe("username validation", () => {
  it.each([
    ["missing", undefined],
    ["blank", "   "],
    ["a number", 5],
    ["an operator", { $ne: null }],
  ])("refuses %s with 400 before any lookup", async (_name, username) => {
    const res = await signIn(username, PASS_A);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(verifySpy).not.toHaveBeenCalled();
    expect(await attemptCount()).toBe(0);
  });
});
