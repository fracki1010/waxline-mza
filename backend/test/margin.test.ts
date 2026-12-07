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
let customerId: string;
let vehicleId: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

async function addProduct(name: string, unitCost: number | null): Promise<string> {
  const res = await withSession(request(app).post("/api/products")).send({
    name,
    unit: "litro",
    price: 4000,
    quantity: 10,
    ...(unitCost === null ? {} : { unitCost }),
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function addService(name: string, price: number, shampoo: string): Promise<string> {
  const res = await withSession(request(app).post("/api/services")).send({ name, price });
  expect(res.status).toBe(201);
  const recipe = await withSession(request(app).put(`/api/services/${res.body.id}/recipe`)).send({
    lines: [{ productId: shampoo, mode: "direct", amount: 0.1 }],
  });
  expect(recipe.status).toBe(200);
  return res.body.id;
}

async function serviceFromList(id: string) {
  const list = await withSession(request(app).get("/api/services"));
  return list.body.services.find((s: { id: string }) => s.id === id);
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
    ["products", "services", "customers", "vehicles", "sales", "vehicle_types"].map((c) =>
      db.collection(c).deleteMany({}),
    ),
  );
  const customer = await withSession(request(app).post("/api/customers")).send({
    name: "María",
    phone: "+54 11 5555-0001",
  });
  customerId = customer.body.id;
  const vehicle = await withSession(
    request(app).post(`/api/customers/${customerId}/vehicles`),
  ).send({ plate: "AB123CD", model: "Gol" });
  vehicleId = vehicle.body.id;
});

describe("margin in pesos and whole percent (AC11)", () => {
  it("a sale shows total minus its stored cost, and the percent of the total, rounded half-up", async () => {
    const shampoo = await addProduct("Shampoo", 1000);
    const service = await addService("Lavado completo", 4000, shampoo);
    const res = await withSession(request(app).post("/api/sales")).send({
      customerId,
      vehicleId,
      lines: [{ kind: "service", refId: service, quantity: 1 }],
    });
    expect(res.status).toBe(201);
    // cost 100, total 4000: margin 3900, 97.5% rounds half-up to 98
    expect(res.body.margin).toEqual({ pesos: 3900, percent: 98 });
  });

  it("a service shows its price minus the current recipe cost", async () => {
    const shampoo = await addProduct("Shampoo", 1000);
    const service = await addService("Lavado completo", 4000, shampoo);
    expect(await serviceFromList(service)).toMatchObject({
      margin: { pesos: 3900, percent: 98 },
    });
  });

  it("a service with a price of 0 shows its margin in pesos and no percent", async () => {
    const shampoo = await addProduct("Shampoo", 1000);
    const service = await addService("Cortesía", 0, shampoo);
    expect(await serviceFromList(service)).toMatchObject({
      margin: { pesos: -100, percent: null },
    });
  });

  it("shows no margin, not zero, when a cost is unknown", async () => {
    const shampoo = await addProduct("Shampoo", null);
    const service = await addService("Lavado completo", 4000, shampoo);
    expect(await serviceFromList(service)).toMatchObject({ margin: null, costKnown: false });

    const res = await withSession(request(app).post("/api/sales")).send({
      customerId,
      vehicleId,
      lines: [{ kind: "service", refId: service, quantity: 1 }],
    });
    expect(res.body).toMatchObject({ margin: null, costKnown: false });
  });
});
