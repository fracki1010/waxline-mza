import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { ensureControlIndexes } from "../src/indexes.js";
import {
  DuplicateCompanyError,
  createCompanyModel,
  type NewCompany,
} from "../src/models/company.js";
import { startTestDb } from "./helpers.js";

const NOW = new Date("2026-01-01T00:00:00Z");
const REQUEST = "11111111-1111-4111-8111-111111111111";
const lavado: NewCompany = {
  name: "Lavado Norte",
  usernames: ["ana"],
  dbName: "waxline_c_norte",
  status: "active",
};
const other: NewCompany = {
  name: "Lavado Sur",
  usernames: ["luis"],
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

describe("company model", () => {
  it("finds a company by id and by any of its usernames, never exposing them", async () => {
    const created = await companies.insert({ ...lavado, usernames: [" Ana ", "BETO", "ana"] }, NOW);
    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      name: "Lavado Norte",
      dbName: "waxline_c_norte",
      status: "active",
      createdAt: NOW,
    });
    expect(await companies.findByUsername(" ANA")).toEqual(created);
    expect(await companies.findByUsername("beto")).toEqual(created);
    expect(await companies.findById(created.id)).toEqual(created);
    expect((await db.collection("companies").findOne())?.usernames).toEqual(["ana", "beto"]);
  });

  it("stores the name trimmed", async () => {
    expect((await companies.insert({ ...lavado, name: "  Norte  " }, NOW)).name).toBe("Norte");
  });

  it("returns null for unknown or malformed lookups", async () => {
    await companies.insert(lavado, NOW);
    expect(await companies.findByUsername("nada")).toBeNull();
    expect(await companies.findByUsername({ $ne: null } as never)).toBeNull();
    expect(await companies.findByUsername(["ana"] as never)).toBeNull();
    expect(await companies.findById("0".repeat(24))).toBeNull();
    expect(await companies.findById({ $ne: null } as never)).toBeNull();
  });

  it("finds a suspended company but never one that is still being created", async () => {
    const suspended = await companies.insert({ ...lavado, status: "suspended" }, NOW);
    const unfinished = await companies.insert({ ...other, status: "provisioning" }, NOW);
    expect((await companies.findByUsername("ana"))?.id).toBe(suspended.id);
    expect(await companies.findByUsername("luis")).toBeNull();
    expect(await companies.findById(unfinished.id)).toBeNull();
  });

  it.each([
    ["username", { ...other, usernames: ["luis", " ANA "] }],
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

  it("lets only one of two simultaneous creations keep a username", async () => {
    const results = await Promise.allSettled([
      companies.insert(lavado, NOW),
      companies.insert({ ...other, usernames: lavado.usernames }, NOW),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("refuses a company without usernames, which the index could not tell apart", async () => {
    for (const usernames of [[], "ana", [5], undefined]) {
      await expect(companies.insert({ ...lavado, usernames } as never, NOW)).rejects.toBeInstanceOf(
        TypeError,
      );
    }
    expect(await db.collection("companies").countDocuments()).toBe(0);
  });

  describe("reserving a username (AC15)", () => {
    it("adds it to the company, so that sign-in finds it there", async () => {
      const norte = await companies.insert(lavado, NOW);
      expect(await companies.reserveUsername(norte.id, " Beto ")).toBe(true);
      expect((await companies.findByUsername("BETO"))?.id).toBe(norte.id);
      expect(await companies.reserveUsername(norte.id, "beto")).toBe(true);
      expect((await db.collection("companies").findOne())?.usernames).toEqual(["ana", "beto"]);
    });

    it("refuses one that another company holds, whatever its state", async () => {
      const norte = await companies.insert(lavado, NOW);
      await companies.insert({ ...other, status: "suspended" }, NOW);
      expect(await companies.reserveUsername(norte.id, "LUIS")).toBe(false);
      expect(await companies.findByUsername("luis")).not.toBeNull();
      expect(
        (await db.collection("companies").findOne({ dbName: lavado.dbName }))?.usernames,
      ).toEqual(["ana"]);
    });

    it("takes it over from a creation that never finished", async () => {
      const norte = await companies.insert(lavado, NOW);
      await companies.insert({ ...other, status: "provisioning" }, NOW);
      expect(await companies.reserveUsername(norte.id, "luis")).toBe(true);
      expect(await db.collection("companies").countDocuments()).toBe(1);
    });

    it("gives it to only one of two companies asking at once", async () => {
      const [norte, sur] = [
        await companies.insert(lavado, NOW),
        await companies.insert(other, NOW),
      ];
      for (let round = 0; round < 5; round++) {
        const name = `nuevo${round}`;
        const won = await Promise.all([
          companies.reserveUsername(norte.id, name),
          companies.reserveUsername(sur.id, name),
        ]);
        expect(won.filter(Boolean)).toHaveLength(1);
        expect((await companies.findByUsername(name))?.id).toBe(won[0] ? norte.id : sur.id);
      }
    });
  });

  it("allows several companies without a request id", async () => {
    await companies.insert(lavado, NOW);
    await expect(companies.insert(other, NOW)).resolves.toBeDefined();
  });

  it("rejects an invalid name, database name or clock", async () => {
    for (const bad of [
      { ...lavado, name: "   " },
      { ...lavado, name: "a".repeat(101) },
      { ...lavado, name: 7 },
      { ...lavado, name: "\ud800" },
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
