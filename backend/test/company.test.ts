import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { ensureControlIndexes } from "../src/indexes.js";
import {
  DuplicateCompanyError,
  createCompanyModel,
  normaliseCode,
  type NewCompany,
} from "../src/models/company.js";
import { startTestDb } from "./helpers.js";

const NOW = new Date("2026-01-01T00:00:00Z");
const REQUEST = "11111111-1111-4111-8111-111111111111";
const lavado: NewCompany = {
  name: "Lavado Norte",
  code: "norte",
  dbName: "waxline_c_norte",
  status: "active",
};
const other: NewCompany = {
  name: "Lavado Sur",
  code: "sur",
  dbName: "waxline_c_sur",
  status: "active",
};

let db: Db;
let stop: () => Promise<void>;
let companies: ReturnType<typeof createCompanyModel>;

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
  await ensureControlIndexes(db);
  companies = createCompanyModel(db);
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await db.collection("companies").deleteMany({});
});

describe("normaliseCode", () => {
  it("ignores case and surrounding spaces", () => {
    expect(normaliseCode(" Lav-01 ")).toBe("lav-01");
  });

  it("accepts 3 to 20 letters, digits and hyphens, and nothing else", () => {
    expect(normaliseCode("abc")).toBe("abc");
    expect(normaliseCode("a".repeat(20))).toBe("a".repeat(20));
    for (const bad of ["", "a", "ab", "ab c", "a".repeat(21), "ñandu", "a_b", "abc\nd"]) {
      expect(normaliseCode(bad), JSON.stringify(bad)).toBeNull();
    }
    for (const bad of [undefined, null, 123, { $ne: null }, ["abc"]]) {
      expect(normaliseCode(bad)).toBeNull();
    }
  });
});

describe("company model", () => {
  it("stores the code normalised and finds it by code and by id", async () => {
    const created = await companies.insert({ ...lavado, code: "Lav-01 " }, NOW);
    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      name: "Lavado Norte",
      code: "lav-01",
      dbName: "waxline_c_norte",
      status: "active",
      createdAt: NOW,
    });
    expect(await companies.findByCode(" LAV-01")).toEqual(created);
    expect(await companies.findById(created.id)).toEqual(created);
  });

  it("stores the name trimmed", async () => {
    expect((await companies.insert({ ...lavado, name: "  Norte  " }, NOW)).name).toBe("Norte");
  });

  it("returns null for unknown or malformed lookups", async () => {
    await companies.insert(lavado, NOW);
    expect(await companies.findByCode("nada")).toBeNull();
    expect(await companies.findByCode({ $ne: null } as never)).toBeNull();
    expect(await companies.findById("0".repeat(24))).toBeNull();
    expect(await companies.findById({ $ne: null } as never)).toBeNull();
  });

  it("finds a suspended company but never one that is still being created", async () => {
    const suspended = await companies.insert({ ...lavado, status: "suspended" }, NOW);
    const unfinished = await companies.insert({ ...other, status: "provisioning" }, NOW);
    expect((await companies.findByCode("norte"))?.id).toBe(suspended.id);
    expect(await companies.findByCode("sur")).toBeNull();
    expect(await companies.findById(unfinished.id)).toBeNull();
  });

  it.each([
    ["code", { ...other, code: " NORTE " }],
    ["name", { ...other, name: " lavado   NORTE " }],
    ["dbName", { ...other, dbName: lavado.dbName }],
    ["requestId", { ...other, requestId: REQUEST }],
  ] as const)("refuses a repeated %s and says which", async (field, repeated) => {
    await companies.insert({ ...lavado, requestId: REQUEST }, NOW);
    const error = await companies.insert(repeated, NOW).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DuplicateCompanyError);
    expect((error as DuplicateCompanyError).field).toBe(field);
    expect(await db.collection("companies").countDocuments()).toBe(1);
  });

  it("treats two spellings of the same accented name as repeated", async () => {
    await companies.insert({ ...lavado, name: "Jos\u00e9" }, NOW);
    await expect(companies.insert({ ...other, name: "Jose\u0301" }, NOW)).rejects.toBeInstanceOf(
      DuplicateCompanyError,
    );
  });

  it("accepts a database name of exactly 38 characters", async () => {
    const dbName = "a".repeat(38);
    expect((await companies.insert({ ...lavado, dbName }, NOW)).dbName).toBe(dbName);
  });

  it("lets only one of two simultaneous creations keep a code", async () => {
    const results = await Promise.allSettled([
      companies.insert(lavado, NOW),
      companies.insert({ ...other, code: lavado.code }, NOW),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("allows several companies without a request id", async () => {
    await companies.insert(lavado, NOW);
    await expect(companies.insert(other, NOW)).resolves.toBeDefined();
  });

  it("rejects an invalid name, code, database name or clock", async () => {
    for (const bad of [
      { ...lavado, name: "   " },
      { ...lavado, name: "a".repeat(101) },
      { ...lavado, name: 7 },
      { ...lavado, name: "\ud800" },
      { ...lavado, code: "a b" },
      { ...lavado, dbName: "" },
      { ...lavado, dbName: "a".repeat(39) },
      { ...lavado, dbName: "a.b" },
      { ...lavado, dbName: "admin" },
      { ...lavado, dbName: "Local" },
      { ...lavado, dbName: "config" },
      { ...lavado, dbName: db.databaseName },
      { ...lavado, dbName: db.databaseName.toUpperCase() },
    ]) {
      await expect(companies.insert(bad as never, NOW)).rejects.toBeInstanceOf(TypeError);
    }
    await expect(companies.insert(lavado, new Date("nope"))).rejects.toBeInstanceOf(TypeError);
    expect(await db.collection("companies").countDocuments()).toBe(0);
  });
});
