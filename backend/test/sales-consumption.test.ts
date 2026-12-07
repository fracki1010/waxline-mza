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
let autoId: string;
let camionetaId: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

async function addProduct(name: string, quantity: number, yieldAutos?: number): Promise<string> {
  const res = await withSession(request(app).post("/api/products")).send({
    name,
    unit: "litro",
    price: 4000,
    quantity,
    unitCost: 1000,
    ...(yieldAutos === undefined ? {} : { yieldAutos }),
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function addService(name: string): Promise<string> {
  const res = await withSession(request(app).post("/api/services")).send({ name, price: 4000 });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function setRecipe(serviceId: string, lines: Record<string, unknown>[]): Promise<void> {
  const res = await withSession(request(app).put(`/api/services/${serviceId}/recipe`)).send({
    lines,
  });
  expect(res.status).toBe(200);
}

function sell(lines: { kind: "service" | "product"; refId: string; quantity: number }[]) {
  return withSession(request(app).post("/api/sales")).send({ customerId, vehicleId, lines });
}

async function stockOf(id: string): Promise<number> {
  const list = await withSession(request(app).get("/api/products"));
  return Number(list.body.products.find((p: { id: string }) => p.id === id).quantity);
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
  autoId = (await withSession(request(app).get("/api/vehicle-types"))).body.vehicleTypes[0].id;
  camionetaId = (
    await withSession(request(app).post("/api/vehicle-types")).send({
      name: "camioneta",
      weight: 2,
    })
  ).body.id;
  const customer = await withSession(request(app).post("/api/customers")).send({
    name: "María",
    phone: "+54 11 5555-0001",
  });
  customerId = customer.body.id;
  const vehicle = await withSession(
    request(app).post(`/api/customers/${customerId}/vehicles`),
  ).send({ plate: "AB123CD", model: "Gol", vehicleTypeId: autoId });
  vehicleId = vehicle.body.id;
});

describe("sale consumes the recipe of each service (AC5)", () => {
  it("a direct line lowers its product by the amount times the quantity sold", async () => {
    const shampoo = await addProduct("Shampoo", 10);
    const service = await addService("Lavado completo");
    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 0.1 }]);

    const res = await sell([{ kind: "service", refId: service, quantity: 2 }]);
    expect(res.status).toBe(201);
    expect(await stockOf(shampoo)).toBe(9.8);
  });

  it("a vehicles line lowers its product by the converted amount: 1 camioneta + 5 autos on yield 5 uses 1.4", async () => {
    const shampoo = await addProduct("Shampoo", 10, 5);
    const service = await addService("Lavado por unidades");
    await setRecipe(service, [
      { productId: shampoo, mode: "vehicles", counts: { [camionetaId]: 1, [autoId]: 5 } },
    ]);

    const res = await sell([{ kind: "service", refId: service, quantity: 1 }]);
    expect(res.status).toBe(201);
    expect(await stockOf(shampoo)).toBe(8.6);
  });

  it("a service without a recipe uses no stock", async () => {
    const shampoo = await addProduct("Shampoo", 10);
    const service = await addService("Revisión");

    const res = await sell([{ kind: "service", refId: service, quantity: 3 }]);
    expect(res.status).toBe(201);
    expect(await stockOf(shampoo)).toBe(10);
  });

  it("when one recipe product is short, the sale is refused and the product taken before it is given back", async () => {
    const wax = await addProduct("Cera", 5);
    const shampoo = await addProduct("Shampoo", 0.05);
    const service = await addService("Lavado con cera");
    await setRecipe(service, [
      { productId: wax, mode: "direct", amount: 1 },
      { productId: shampoo, mode: "direct", amount: 0.1 },
    ]);

    const res = await sell([{ kind: "service", refId: service, quantity: 1 }]);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(await stockOf(wax)).toBe(5);
    expect(await stockOf(shampoo)).toBe(0.05);
  });
});
