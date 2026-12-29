import request, { type Response } from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureIndexes } from "../src/indexes.js";
import { createAdminModel } from "../src/models/admin.js";
import { createStaffModel } from "../src/models/staff.js";
import { DUMMY_HASH, hashPassword, verifyPassword } from "../src/services/hash.js";
import { normalizePassword } from "../src/services/password-input.js";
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

// In the future, so MongoDB never purges a session or an attempt in the middle of a test.
const T0 = new Date("2099-03-01T12:00:00Z");
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const ORIGIN = "https://app.example";
const ADMIN_PASS = "ｏｗｎｅｒ horse battery";
const STAFF_PASS = "staff horse battery";
const SESSION_RE =
  /^__session=([A-Za-z0-9_-]{43}); HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=1209600$/;
const CLEARED = "__session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";

let db: Db;
let control: Db;
let stop: () => Promise<void>;
let app: Express;
let current: Date;
let adminId: string;
let adminHash: string;
let staffHash: string;

const at = (ms: number) => new Date(T0.getTime() + ms);
const setCookies = (res: Response): string[] =>
  (res.headers["set-cookie"] as unknown as string[]) ?? [];
const cookieOf = (res: Response) => `__session=${SESSION_RE.exec(setCookies(res)[0] ?? "")?.[1]}`;
const count = (name: string) => control.collection(name).countDocuments();

const post = (path: string, body: object, cookie?: string) => {
  const r = request(app).post(path).send(body);
  return cookie === undefined ? r : r.set("Cookie", cookie);
};
const get = (path: string, cookie?: string) => {
  const r = request(app).get(path);
  return cookie === undefined ? r : r.set("Cookie", cookie);
};
const adminIn = (username: unknown = "duena", password: unknown = ADMIN_PASS, cookie?: string) =>
  post("/api/auth/sign-in", { username, password }, cookie);
const staffIn = (cookie?: string, password = STAFF_PASS) =>
  post("/api/auth/sign-in", { username: "maria", password }, cookie);
const adminMe = (cookie?: string) => get("/api/admin/auth/me", cookie);
const staffMe = (cookie?: string) => get("/api/auth/me", cookie);

function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
}

beforeAll(async () => {
  ({ db, control, stop } = await startTestDb());
  await ensureIndexes(db);
  await registerCompany(control, db, { usernames: ["maria"] });
  adminHash = await hashPassword(normalizePassword(ADMIN_PASS)!);
  adminId = (
    await createAdminModel(control).create(
      { username: "duena", displayName: "Dueña", passwordHash: adminHash },
      T0,
    )
  ).id;
  staffHash = await hashPassword(normalizePassword(STAFF_PASS)!);
  await createStaffModel(db).createStaff(
    {
      username: "maria",
      displayName: "Maria",
      passwordHash: staffHash,
    },
    T0,
  );
  app = createApp({
    control,
    now: () => current,
    allowedOrigins: [ORIGIN],
    mountProtected: (router) => {
      router.get("/secret", (_req, res) => void res.json({ secret: true }));
    },
  });
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  current = T0;
  for (const name of ["staffSessions", "staffAttempts", "adminSessions", "adminAttempts"]) {
    await control.collection(name).deleteMany({});
  }
  await control
    .collection("admins")
    .updateOne({ username: "duena" }, { $set: { authVersion: 0 }, $unset: { disabledAt: "" } });
  verifySpy.mockClear();
});
afterEach(() => {
  verifySpy.mockImplementation(actualVerify);
});

describe("super admin sign-in", () => {
  it("opens a session in its own collection and says who is signed in, nothing more", async () => {
    const res = await adminIn(" DUENA ", "owner horse battery");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ admin: { id: adminId, displayName: "Dueña" } });
    expect(setCookies(res)).toEqual([expect.stringMatching(SESSION_RE)]);
    expect(await count("adminSessions")).toBe(1);
    expect(await count("staffSessions")).toBe(0);

    const me = await adminMe(cookieOf(res));
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ user: { id: adminId, displayName: "Dueña" } });
    expect(setCookies(me)).toEqual([]);
  });

  it("answers the same to a wrong password and an unknown username, at the same cost", async () => {
    const wrong = await adminIn("duena", "not the password");
    const unknown = await adminIn("nobody", "not the password");
    const staff = await adminIn("maria", "not the password");
    for (const res of [wrong, unknown, staff]) {
      expectError(res, 401, "INVALID_CREDENTIALS");
      expect(res.body).toEqual(wrong.body);
      expect(setCookies(res)).toEqual([]);
    }
    expect(verifySpy.mock.calls.map(([, hash]) => hash)).toEqual([
      adminHash,
      DUMMY_HASH,
      staffHash,
    ]);
    expect(await count("adminSessions")).toBe(0);
  });

  // AC19: one form, and the super admin wins a username that staff also have.
  describe("a username that is also a staff account", () => {
    const SAME_PASS = "same name horse battery";
    let sameHash: string;
    beforeAll(async () => {
      sameHash = await hashPassword(normalizePassword(SAME_PASS)!);
    });
    beforeEach(async () => {
      await createAdminModel(control).create(
        { username: "maria", displayName: "Maria jefa", passwordHash: sameHash },
        T0,
      );
    });
    afterEach(async () => {
      await control.collection("admins").deleteOne({ username: "maria" });
    });

    it("opens the super admin session with the super admin's password", async () => {
      const res = await adminIn(" MARIA ", SAME_PASS);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ admin: { id: expect.any(String), displayName: "Maria jefa" } });
      expect(await count("adminSessions")).toBe(1);
      expect(await count("staffSessions")).toBe(0);
      expect(verifySpy.mock.calls.map(([, hash]) => hash)).toEqual([sameHash]);
    });

    it("never falls back to the staff account, whose password is refused", async () => {
      const res = await staffIn();
      expectError(res, 401, "INVALID_CREDENTIALS");
      expect(setCookies(res)).toEqual([]);
      expect(verifySpy.mock.calls.map(([, hash]) => hash)).toEqual([sameHash]);
      expect(await count("staffSessions")).toBe(0);
      expect(await count("staffAttempts")).toBe(0);
      expect(await count("adminAttempts")).toBe(1);
    });

    it("refuses the staff account even when the super admin is disabled", async () => {
      await control
        .collection("admins")
        .updateOne({ username: "maria" }, { $set: { disabledAt: T0 } });
      expectError(await staffIn(), 401, "INVALID_CREDENTIALS");
      expectError(await adminIn("maria", SAME_PASS), 401, "INVALID_CREDENTIALS");
      expect(await count("staffSessions")).toBe(0);
      expect(await count("adminSessions")).toBe(0);
    });

    it("locks after 5 failures even for the right password, counting only as a super admin", async () => {
      for (let i = 0; i < 5; i++) await adminIn("maria", "wrong");
      expectError(await adminIn("maria", SAME_PASS), 429, "LOCKED");
      expectError(await staffIn(), 429, "LOCKED");
      expect(await count("staffAttempts")).toBe(0);
    });
  });

  it("refuses a disabled account and one session opened before it was disabled", async () => {
    const cookie = cookieOf(await adminIn());
    await control
      .collection("admins")
      .updateOne({ username: "duena" }, { $set: { disabledAt: T0 }, $inc: { authVersion: 1 } });
    expectError(await adminIn(), 401, "INVALID_CREDENTIALS");
    expectError(await adminMe(cookie), 401, "UNAUTHENTICATED");
  });

  it.each([
    ["no body", {}],
    ["blank username", { username: "  ", password: ADMIN_PASS }],
    ["username over 64", { username: "a".repeat(65), password: ADMIN_PASS }],
    ["empty password", { username: "duena", password: "" }],
    ["password over 1024", { username: "duena", password: "a".repeat(1025) }],
    ["operator object", { username: { $ne: null }, password: ADMIN_PASS }],
  ])("refuses %s without counting or hashing", async (_name, body) => {
    expectError(await post("/api/auth/sign-in", body), 400, "VALIDATION_ERROR");
    expect(verifySpy).not.toHaveBeenCalled();
    expect(await count("adminAttempts")).toBe(0);
  });

  it("refuses a foreign origin", async () => {
    const res = await adminIn().set("Origin", "https://evil.example");
    expectError(res, 403, "FORBIDDEN_ORIGIN");
    expect(await count("adminSessions")).toBe(0);
  });
});

describe("super admin lockout (AC11)", () => {
  it("refuses the correct password after 5 failures and accepts it after 15 minutes", async () => {
    for (let i = 0; i < 5; i++) {
      expectError(await adminIn(i % 2 ? "DUENA" : "duena", "wrong"), 401, "INVALID_CREDENTIALS");
    }
    verifySpy.mockClear();
    current = at(15 * MIN - 1);
    const locked = await adminIn();
    expectError(locked, 429, "LOCKED");
    expect(setCookies(locked)).toEqual([]);
    expect(verifySpy).not.toHaveBeenCalled();

    current = at(15 * MIN);
    expect((await adminIn()).status).toBe(200);
  });

  it("locks an unknown username too, so the answer does not reveal which ones exist", async () => {
    for (let i = 0; i < 5; i++) await adminIn("nobody", "wrong");
    expectError(await adminIn("nobody", "wrong"), 429, "LOCKED");
  });

  it("starts the count again after a correct password", async () => {
    for (let i = 0; i < 4; i++) await adminIn("duena", "wrong");
    expect((await adminIn()).status).toBe(200);
    expect(await count("adminAttempts")).toBe(0);
  });

  it("counts apart from staff sign-ins", async () => {
    for (let i = 0; i < 6; i++) await adminIn("duena", "wrong");
    expect(await count("staffAttempts")).toBe(0);
    expect(await count("adminAttempts")).toBe(1);
    for (let i = 0; i < 5; i++) await staffIn(undefined, "wrong");
    expect(await count("adminAttempts")).toBe(1);
    expectError(await adminIn(), 429, "LOCKED");
    await control.collection("adminAttempts").deleteMany({});
    expect((await adminIn()).status).toBe(200);
  });

  it("shares the limit of 4 simultaneous hashes with staff sign-ins", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    verifySpy.mockImplementation(async (...args) => {
      await gate;
      return actualVerify(...args);
    });
    const held = Array.from({ length: 4 }, () => staffIn().then((r) => r));
    try {
      await vi.waitFor(() => expect(verifySpy).toHaveBeenCalledTimes(4), WAIT);
      expectError(await adminIn(), 429, "TOO_MANY_REQUESTS");
    } finally {
      release();
      await Promise.all(held);
    }
  });
});

describe("super admin session", () => {
  it("ends on sign-out, on the server and in the browser", async () => {
    const cookie = cookieOf(await adminIn());
    const out = await post("/api/admin/auth/sign-out", {}, cookie);
    expect(out.status).toBe(204);
    expect(setCookies(out)).toEqual([CLEARED]);
    expect(await count("adminSessions")).toBe(0);
    const me = await adminMe(cookie);
    expectError(me, 401, "UNAUTHENTICATED");
    expect(setCookies(me)).toEqual([CLEARED]);
  });

  it("signs out without a session too", async () => {
    expect((await post("/api/admin/auth/sign-out", {})).status).toBe(204);
  });

  it("lasts 14 days since last use and renews the cookie at most once an hour", async () => {
    const cookie = cookieOf(await adminIn());
    current = at(HOUR - 1);
    expect(setCookies(await adminMe(cookie))).toEqual([]);
    current = at(13 * DAY);
    expect(cookieOf(await adminMe(cookie))).toBe(cookie);
    current = at(27 * DAY);
    expect((await adminMe(cookie)).status).toBe(200);
    current = at(41 * DAY + 1);
    expectError(await adminMe(cookie), 401, "UNAUTHENTICATED");
  });

  it("ends when the account is disabled, whatever its version", async () => {
    const cookie = cookieOf(await adminIn());
    await control.collection("admins").updateOne({}, { $set: { disabledAt: T0 } });
    expectError(await adminMe(cookie), 401, "UNAUTHENTICATED");
  });

  it("refuses and clears a cookie that is not a session", async () => {
    const res = await adminMe("__session=junk");
    expectError(res, 401, "UNAUTHENTICATED");
    expect(setCookies(res)).toEqual([CLEARED]);
  });

  it("ends when the account's version changes", async () => {
    const cookie = cookieOf(await adminIn());
    await control.collection("admins").updateOne({}, { $inc: { authVersion: 1 } });
    expectError(await adminMe(cookie), 401, "UNAUTHENTICATED");
  });

  it("replaces the session the browser already had", async () => {
    const first = cookieOf(await adminIn());
    const second = cookieOf(await adminIn("duena", ADMIN_PASS, first));
    expect((await adminMe(first)).status).toBe(401);
    expect((await adminMe(second)).status).toBe(200);
  });

  it("is also what the staff app's /me answers, renewing the cookie like the gate", async () => {
    const cookie = cookieOf(await adminIn());
    const me = await staffMe(cookie);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ admin: { id: adminId, displayName: "Dueña" } });
    expect(setCookies(me)).toEqual([]);
    current = at(HOUR + 1);
    expect(cookieOf(await staffMe(cookie))).toBe(cookie);
  });

  it("is refused by /me once the account is disabled, as at the panel", async () => {
    const cookie = cookieOf(await adminIn());
    await control.collection("admins").updateOne({}, { $set: { disabledAt: T0 } });
    expectError(await staffMe(cookie), 401, "UNAUTHENTICATED");
    expectError(await adminMe(cookie), 401, "UNAUTHENTICATED");
  });

  it("leaves the staff answer of /me as it was", async () => {
    const res = await staffMe(cookieOf(await staffIn()));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: expect.any(String), displayName: "Maria" },
      company: { id: expect.any(String), name: expect.any(String) },
    });
  });

  it("answers 404 to an unknown panel address and keeps the session", async () => {
    const cookie = cookieOf(await adminIn());
    const res = await get("/api/admin/nothing-here", cookie);
    expectError(res, 404, "NOT_FOUND");
    expect(setCookies(res)).toEqual([]);
    expectError(await get("/api/admin/nothing-here"), 401, "UNAUTHENTICATED");
  });
});

describe("one browser, one identity (AC2, AC3, AC4)", () => {
  it("ends the staff session when signing in as super admin", async () => {
    const staff = cookieOf(await staffIn());
    const admin = cookieOf(await adminIn("duena", ADMIN_PASS, staff));
    expect(await count("staffSessions")).toBe(0);
    expect((await staffMe(staff)).status).toBe(401);
    expect((await adminMe(admin)).status).toBe(200);
  });

  it("ends the super admin session when signing in as staff", async () => {
    const admin = cookieOf(await adminIn());
    const staff = cookieOf(await staffIn(admin));
    expect(await count("adminSessions")).toBe(0);
    expect((await adminMe(admin)).status).toBe(401);
    expect((await staffMe(staff)).status).toBe(200);
  });

  it("keeps the session carried when the other sign-in fails", async () => {
    const staff = cookieOf(await staffIn());
    await adminIn("duena", "wrong", staff);
    expect((await staffMe(staff)).status).toBe(200);

    const admin = cookieOf(await adminIn());
    const body = { username: "maria", password: "wrong" };
    expect((await post("/api/auth/sign-in", body, admin)).status).toBe(401);
    expect((await adminMe(admin)).status).toBe(200);
  });

  // The staff app and the panel can both be open: one asking must not sign the other out.
  it("refuses each identity on the other's routes without ending its session", async () => {
    const admin = cookieOf(await adminIn());
    for (const path of ["/api/secret", "/api/customers"]) {
      const res = await get(path, admin);
      expectError(res, 401, "UNAUTHENTICATED");
      expect(setCookies(res)).toEqual([]);
    }
    expect((await adminMe(admin)).status).toBe(200);

    const staff = cookieOf(await staffIn());
    const res = await adminMe(staff);
    expectError(res, 401, "UNAUTHENTICATED");
    expect(setCookies(res)).toEqual([]);
    expect((await staffMe(staff)).status).toBe(200);
  });

  it("still clears the cookie of the other identity once its session has expired", async () => {
    const admin = cookieOf(await adminIn());
    current = at(14 * DAY + 1);
    expect(setCookies(await staffMe(admin))).toEqual([CLEARED]);
  });

  it("still clears a staff cookie at the panel once its session has expired", async () => {
    const staff = cookieOf(await staffIn());
    current = at(14 * DAY + 1);
    expect(setCookies(await adminMe(staff))).toEqual([CLEARED]);
  });

  // The staff app retries a sign-out made offline, by then perhaps with the panel's cookie.
  it.each([
    ["staff", "/api/auth/sign-out", () => adminIn(), adminMe],
    ["panel", "/api/admin/auth/sign-out", () => staffIn(), staffMe],
  ])("%s sign-out leaves a session of the other identity alone", async (_n, path, enter, me) => {
    const cookie = cookieOf(await enter());
    const out = await post(path, {}, cookie);
    expect(out.status).toBe(204);
    expect(setCookies(out)).toEqual([]);
    expect((await me(cookie)).status).toBe(200);
  });
});
