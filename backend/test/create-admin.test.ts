import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import { createAdminModel } from "../src/models/admin.js";
import { DuplicateUsernameError } from "../src/models/staff.js";
import {
  InvalidPasswordError,
  createAdmin,
  describeFailure,
  exitCodeFor,
  parseArgs,
} from "../src/scripts/create-admin.js";
import { hashPassword, verifyPassword } from "../src/services/hash.js";
import { MIN_PASSWORD_LENGTH } from "../src/services/password-input.js";
import { startTestDb } from "./helpers.js";

vi.mock("../src/services/hash.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/hash.js")>();
  return { ...actual, hashPassword: vi.fn(actual.hashPassword) };
});
const hashSpy = vi.mocked(hashPassword);

const NOW = new Date("2026-03-01T12:00:00Z");
const PASSWORD = "correct horse battery";

let db: Db;
let control: Db;
let stop: () => Promise<void>;
let logs: string[];

const admins = () => control.collection("admins");
const create = (over: Partial<Parameters<typeof createAdmin>[0]> = {}) =>
  createAdmin({
    control,
    username: "maria",
    displayName: "Maria",
    password: PASSWORD,
    now: NOW,
    ...over,
  });

beforeAll(async () => {
  ({ db, control, stop } = await startTestDb());
});
afterAll(async () => {
  await stop();
});
beforeEach(() => {
  logs = [];
  for (const m of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.join(" ")));
  }
});
afterEach(async () => {
  vi.restoreAllMocks();
  hashSpy.mockClear();
  await admins().deleteMany({});
});

describe("createAdmin", () => {
  it("stores a verifiable hash of the NFKC-normalised password and no plaintext", async () => {
    const { id } = await create({ password: "ｐａｓｓｗｏｒｄ１２３４" });
    const doc = await admins().findOne({});
    expect(doc?._id.toHexString()).toBe(id);
    expect(await verifyPassword("password1234", doc?.passwordHash)).toBe(true);
    const raw = JSON.stringify(doc);
    expect(raw).not.toContain("password1234");
    expect(raw).not.toContain("ｐａｓｓｗｏｒｄ");
    expect(logs.join("\n")).not.toContain("password");
  });

  it("creates the unique index itself so duplicates cannot slip in", async () => {
    await create();
    const indexes = await admins().indexes();
    expect(indexes.some((i) => i.unique === true && i.key.username === 1)).toBe(true);
  });

  it("is found by any spelling of its username, with a verifiable password", async () => {
    const { id } = await create({ username: " Maria " });
    const found = await createAdminModel(control).findByUsername("MARIA");
    expect(found).toMatchObject({ id, displayName: "Maria", disabled: false });
    expect(await verifyPassword(PASSWORD, found!.passwordHash)).toBe(true);
  });

  it("writes the account to the control database only", async () => {
    await create();
    expect(await admins().countDocuments()).toBe(1);
    expect(await control.collection("staff").countDocuments()).toBe(0);
    expect(await db.listCollections().toArray()).toEqual([]);
  });

  it.each([
    ["empty", ""],
    ["9 characters", "123456789"],
    ["short once normalised", "ｐａｓｓ１２３４５"],
    ["lone surrogate", "valid-prefix-\ud800-tail"],
    ["over 1024 characters", "a".repeat(1025)],
    ["not a string", 12345678901 as unknown as string],
  ])("rejects a %s password before hashing and inserts nothing", async (_n, password) => {
    const error = await create({ password }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidPasswordError);
    expect(hashSpy).not.toHaveBeenCalled();
    expect(await admins().countDocuments()).toBe(0);
    expect(String((error as Error).message)).not.toContain("123456789");
  });

  it("accepts exactly the minimum length", async () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10);
    await create({ password: "1234567890" });
    expect(await admins().countDocuments()).toBe(1);
    expect(hashSpy).toHaveBeenCalledTimes(1);
  });

  it("measures the length after normalising", async () => {
    // "ﬁ" (U+FB01) becomes "fi", so 5 of them are 10 characters once normalised.
    await create({ password: "ﬁﬁﬁﬁﬁ" });
    expect(await admins().countDocuments()).toBe(1);
  });

  it("throws DuplicateUsernameError for the same or a variant spelling and inserts nothing", async () => {
    await create();
    for (const username of ["maria", "  MARIA "]) {
      await expect(create({ username })).rejects.toBeInstanceOf(DuplicateUsernameError);
    }
    expect(await admins().countDocuments()).toBe(1);
  });

  it("never puts the password in an error or in console output", async () => {
    const secret = "Zq9-unique-secret-value";
    await create({ password: secret });
    const errors: unknown[] = [];
    errors.push(await create({ password: secret }).catch((e: unknown) => e));
    errors.push(await create({ password: "short-1" }).catch((e: unknown) => e));
    errors.push(await create({ username: "", password: secret }).catch((e: unknown) => e));
    for (const e of errors) {
      expect(e).toBeInstanceOf(Error);
      expect(JSON.stringify(e) + String((e as Error).stack) + describeFailure(e)).not.toContain(
        secret,
      );
    }
    expect(logs.join("\n")).not.toContain(secret);
  });
});

describe("parseArgs", () => {
  it("takes exactly two positional arguments", () => {
    expect(parseArgs(["maria", "Maria Perez"])).toEqual({
      username: "maria",
      displayName: "Maria Perez",
    });
    expect(parseArgs([])).toBeNull();
    expect(parseArgs(["maria"])).toBeNull();
    expect(parseArgs(["a", "b", "c"])).toBeNull();
  });
});

describe("exitCodeFor and describeFailure", () => {
  it("maps outcomes to exit codes and short safe messages", () => {
    expect(exitCodeFor(undefined)).toBe(0);
    expect(exitCodeFor(new DuplicateUsernameError())).toBe(1);
    expect(exitCodeFor(new Error("boom"))).toBe(1);
    expect(describeFailure(new DuplicateUsernameError())).toBe("Username already exists");
    expect(describeFailure(new InvalidPasswordError())).toMatch(/at least 10/);
    expect(describeFailure(new TypeError("Invalid username"))).toBe("Invalid username");
    // Unknown errors (driver, network) may embed the connection string, so they are not echoed.
    const generic = describeFailure(new Error("mongodb://user:pw@host failed"));
    // The connection can also drop after the account was stored, so it does not claim a failure.
    expect(generic).toBe("Could not confirm the account was created. It is safe to run it again");
  });
});
