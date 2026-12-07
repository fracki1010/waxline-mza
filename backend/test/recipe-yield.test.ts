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
let autoId: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

async function addProduct(name: string, yieldAutos?: number): Promise<string> {
  const res = await withSession(request(app).post("/api/products")).send({
    name,
    unit: "litro",
    price: 4000,
    quantity: 10,
    ...(yieldAutos === undefined ? {} : { yieldAutos }),
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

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
  await Promise.all(
    ["products", "services", "vehicle_types"].map((c) => db.collection(c).deleteMany({})),
  );
  autoId = (await withSession(request(app).get("/api/vehicle-types"))).body.vehicleTypes[0].id;
});

describe("a vehicle-unit entry needs a yield (decision D2, analysis finding 5)", () => {
  it("refuses a vehicle line on a product without yield with VALIDATION_ERROR", async () => {
    const product = await addProduct("Cera");
    const service = await withSession(request(app).post("/api/services")).send({
      name: "Encerado",
      price: 4000,
    });
    const res = await withSession(request(app).put(`/api/services/${service.body.id}/recipe`)).send(
      {
        lines: [{ productId: product, mode: "vehicles", counts: { [autoId]: 1 } }],
      },
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("accepts a direct line on the same product without yield", async () => {
    const product = await addProduct("Cera");
    const service = await withSession(request(app).post("/api/services")).send({
      name: "Encerado",
      price: 4000,
    });
    const res = await withSession(request(app).put(`/api/services/${service.body.id}/recipe`)).send(
      {
        lines: [{ productId: product, mode: "direct", amount: 0.5 }],
      },
    );
    expect(res.status).toBe(200);
  });

  it("accepts a vehicle line once the product has a yield", async () => {
    const product = await addProduct("Cera", 5);
    const service = await withSession(request(app).post("/api/services")).send({
      name: "Encerado",
      price: 4000,
    });
    const res = await withSession(request(app).put(`/api/services/${service.body.id}/recipe`)).send(
      {
        lines: [{ productId: product, mode: "vehicles", counts: { [autoId]: 1 } }],
      },
    );
    expect(res.status).toBe(200);
  });
});
