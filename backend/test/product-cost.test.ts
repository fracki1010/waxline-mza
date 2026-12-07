import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureIndexes } from "../src/indexes.js";
import { createSessions } from "../src/services/sessions.js";
import { startTestDb } from "./helpers.js";

const ORIGIN = "https://app.example";
const T0 = new Date("2026-03-02T12:00:00Z");

let db: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
  await ensureIndexes(db);
  const { insertedId } = await db
    .collection("staff")
    .insertOne({ username: "ana", displayName: "Ana", passwordHash: "x", createdAt: T0 });
  cookie = `__session=${(await createSessions(db).create(insertedId.toHexString(), T0)).id}`;
  app = createApp({ db, now: () => T0, allowedOrigins: [ORIGIN] });
});

afterAll(async () => {
  await stop();
});

beforeEach(async () => {
  await db.collection("products").deleteMany({});
});

const addProduct = (body: Record<string, unknown>) =>
  withSession(request(app).post("/api/products")).send({
    name: "Shampoo",
    unit: "litro",
    price: 4000,
    quantity: 0,
    ...body,
  });

describe("product unit cost and yield (AC5, AC9 setup)", () => {
  it("stores a unit cost in whole pesos and a yield in autos", async () => {
    const res = await addProduct({ unitCost: 1200, yieldAutos: 5 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ unitCost: 1200, yieldAutos: "5.000" });
  });

  it("leaves both empty when they are not sent", async () => {
    const res = await addProduct({});
    expect(res.body).toMatchObject({ unitCost: null, yieldAutos: null });
  });

  it("refuses a negative or fractional unit cost", async () => {
    const negative = await addProduct({ unitCost: -1 });
    expect(negative.status).toBe(400);
    const fraction = await addProduct({ unitCost: 1.5 });
    expect(fraction.status).toBe(400);
  });

  it("refuses a yield of zero or less, and accepts a decimal yield", async () => {
    const zero = await addProduct({ yieldAutos: 0 });
    expect(zero.status).toBe(400);
    const decimal = await addProduct({ yieldAutos: 2.5 });
    expect(decimal.status).toBe(201);
    expect(decimal.body.yieldAutos).toBe("2.500");
  });

  it("changes the unit cost on an existing product", async () => {
    const created = await addProduct({ unitCost: 1200 });
    const res = await withSession(request(app).patch(`/api/products/${created.body.id}`)).send({
      unitCost: 1500,
    });
    expect(res.status).toBe(200);
    expect(res.body.unitCost).toBe(1500);
  });
});
