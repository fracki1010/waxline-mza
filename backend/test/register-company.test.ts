import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { createApp } from "../src/app.js";
import { DuplicateCompanyError } from "../src/models/company.js";
import { describeFailure, registerExistingDatabase } from "../src/scripts/register-company.js";
import { hashPassword } from "../src/services/hash.js";
import { startTestDb } from "./helpers.js";

const NOW = new Date("2026-03-01T12:00:00Z");
const ORIGIN = "https://app.example";
const PASSWORD = "correct horse battery";

let db: Db;
let control: Db;
let stop: () => Promise<void>;
let passwordHash: string;

const register = (over: Partial<Parameters<typeof registerExistingDatabase>[0]> = {}) =>
  registerExistingDatabase({ control, db, code: "Lav-01", name: "Lavado Uno", now: NOW, ...over });

const contents = async (of: Db) => {
  const names = (await of.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  return Promise.all(
    names.sort().map(async (name) => ({
      name,
      docs: await of.collection(name).find().sort({ _id: 1 }).toArray(),
      indexes: await of.collection(name).indexes(),
    })),
  );
};
const companies = () => control.collection("companies").find().toArray();

beforeAll(async () => {
  ({ db, control, stop } = await startTestDb());
  passwordHash = await hashPassword(PASSWORD);
});
afterAll(async () => {
  await stop();
});
// A database as the version before companies left it: old sessions, staff without the newer fields.
beforeEach(async () => {
  await db.dropDatabase();
  await control.dropDatabase();
  await db
    .collection("staff")
    .insertOne({ username: "maria", displayName: "Maria", passwordHash, createdAt: NOW });
  await db.collection("customers").insertMany([{ name: "Ana" }, { name: "Luis" }]);
  await db.collection("sales").insertMany([{ n: 1 }, { n: 2 }, { n: 3 }]);
  await db.collection<{ _id: string }>("sessions").insertOne({ _id: "old" });
});

describe("registerExistingDatabase", () => {
  it("registers the database as an active company and leaves it untouched", async () => {
    const original = await contents(db);
    const { company, before, after } = await register();
    expect(company).toMatchObject({
      code: "lav-01",
      name: "Lavado Uno",
      dbName: db.databaseName,
      status: "active",
      createdAt: NOW,
    });
    expect(before).toEqual({ customers: 2, sales: 3, sessions: 1, staff: 1 });
    expect(after).toEqual(before);
    expect(await contents(db)).toEqual(original);
  });

  it("lets existing staff sign in with their password and the code, on the same data", async () => {
    await register();
    const app = createApp({ control, now: () => NOW, allowedOrigins: [ORIGIN] });
    const res = await request(app)
      .post("/api/auth/sign-in")
      .set("Origin", ORIGIN)
      .send({ companyCode: "lav-01", username: "maria", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.company).toMatchObject({ code: "lav-01", name: "Lavado Uno" });
  });

  it.each([
    ["the same data", {}],
    ["another code and name", { code: "otro", name: "Otro" }],
  ])("refuses a second run with %s and changes nothing", async (_n, over) => {
    await register();
    const original = [await contents(control), await contents(db)];
    await expect(register(over)).rejects.toBeInstanceOf(DuplicateCompanyError);
    expect([await contents(control), await contents(db)]).toEqual(original);
  });

  it("refuses the control database, even one that has staff, before writing to it", async () => {
    const original = await contents(db);
    const error = await register({ control: db }).catch((e: unknown) => e);
    expect(describeFailure(error)).toMatch(/control database/);
    expect(await contents(db)).toEqual(original);
  });

  it("refuses a database without staff, such as a mistyped name, and records nothing", async () => {
    await db.collection("staff").deleteMany({});
    const error = await register().catch((e: unknown) => e);
    expect(describeFailure(error)).toMatch(/no staff/);
    expect(await contents(control)).toEqual([]);
  });

  it("still reports the registration when only the final count fails", async () => {
    let listings = 0;
    const flaky = new Proxy(db, {
      get(target, key) {
        if (key === "listCollections" && ++listings > 1) throw new Error("connection lost");
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? (value.bind(target) as unknown) : value;
      },
    });
    const { company, after } = await register({ db: flaky });
    expect(company.code).toBe("lav-01");
    expect(after).toBeNull();
    expect(await companies()).toHaveLength(1);
  });

  it("refuses an invalid code or name and records no company", async () => {
    for (const bad of [{ code: "a b" }, { name: "  " }]) {
      await expect(register(bad)).rejects.toBeInstanceOf(TypeError);
    }
    expect(await companies()).toEqual([]);
  });
});

describe("describeFailure", () => {
  it("says what is repeated, and never echoes an unknown error", () => {
    expect(describeFailure(new DuplicateCompanyError("dbName"))).toMatch(/this database is/);
    expect(describeFailure(new TypeError("Invalid company code"))).toBe("Invalid company code");
    expect(describeFailure(new Error("mongodb://user:pw@host failed"))).not.toContain("pw");
  });
});
