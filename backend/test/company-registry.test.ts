import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { createCompanyRegistry } from "../src/services/company-registry.js";
import { signedInApp, startTestDb } from "./helpers.js";

const T0 = new Date("2026-03-02T12:00:00Z");

let north: Db;
let south: Db;
let stopNorth: () => Promise<void>;
let stopSouth: () => Promise<void>;

beforeAll(async () => {
  ({ db: north, stop: stopNorth } = await startTestDb());
  ({ db: south, stop: stopSouth } = await startTestDb());
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await stopNorth();
  await stopSouth();
});

const dbOf = (name: string) => (name === north.databaseName ? north : south);
const staffIndexes = (db: Db) => db.collection("staff").indexes();
const input = (username: string) => ({ username, displayName: username, passwordHash: "x" });

describe("company registry", () => {
  it("gives each company its own data, with the indexes already in place", async () => {
    const registry = createCompanyRegistry(dbOf);
    const n = await registry.servicesFor(north.databaseName);
    const s = await registry.servicesFor(south.databaseName);
    await n.staff.createStaff(input("juan"), T0);
    expect(await n.staff.findByUsername("juan")).not.toBeNull();
    expect(await s.staff.findByUsername("juan")).toBeNull();
    expect((await staffIndexes(south)).some((i) => i.key.username === 1 && i.unique)).toBe(true);
  });

  it("prepares a company once, however many requests arrive together", async () => {
    const open = vi.fn(dbOf);
    const registry = createCompanyRegistry(open);
    const [a, b] = await Promise.all([
      registry.servicesFor(north.databaseName),
      registry.servicesFor(north.databaseName),
    ]);
    expect(a).toBe(b);
    expect(await registry.servicesFor(north.databaseName)).toBe(a);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("keeps the others working when one company fails, and recovers without a restart", async () => {
    let broken = true;
    const registry = createCompanyRegistry((name) => {
      if (name === south.databaseName && broken) throw new Error("unavailable");
      return dbOf(name);
    });
    await expect(registry.servicesFor(south.databaseName)).rejects.toThrow("unavailable");
    const n = await registry.servicesFor(north.databaseName);
    await expect(n.products.list()).resolves.toBeDefined();
    broken = false;
    await expect(registry.servicesFor(south.databaseName)).resolves.toBeDefined();
  });

  it("does not remember a failure while building the indexes", async () => {
    const registry = createCompanyRegistry(dbOf);
    vi.spyOn(south, "collection").mockImplementationOnce(() => {
      throw new Error("index failed");
    });
    await expect(registry.servicesFor(south.databaseName)).rejects.toThrow("index failed");
    await expect(registry.servicesFor(south.databaseName)).resolves.toBeDefined();
  });
});

describe("the app", () => {
  let app: Express;
  let stop: () => Promise<void>;
  beforeAll(async () => {
    ({ app, stop } = await signedInApp({ now: T0, origin: "https://app.example" }));
  });
  afterAll(async () => {
    await stop();
  });

  it("holds no company data access that every request could share", () => {
    expect(Object.keys(app.locals)).toEqual(["settings"]);
  });
});
