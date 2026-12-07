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
const RANGE = { from: "2026-03-01T00:00:00Z", to: "2026-03-03T00:00:00Z" };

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

async function addProduct(
  name: string,
  quantity: number,
  unitCost: number | null,
  yieldAutos?: number,
) {
  const res = await withSession(request(app).post("/api/products")).send({
    name,
    unit: "litro",
    price: 4000,
    quantity,
    ...(unitCost === null ? {} : { unitCost }),
    ...(yieldAutos === undefined ? {} : { yieldAutos }),
  });
  expect(res.status).toBe(201);
  return res.body.id as string;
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

async function saleFromList(id: string) {
  const list = await withSession(request(app).get(`/api/sales?from=${RANGE.from}&to=${RANGE.to}`));
  return list.body.sales.find((s: { id: string }) => s.id === id);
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

describe("cancelling a sale gives back what it took (AC6)", () => {
  it("restores the recipe stock taken by a direct line", async () => {
    const shampoo = await addProduct("Shampoo", 10, 1000);
    const service = await addService("Lavado completo");
    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 0.1 }]);
    const sale = await sell([{ kind: "service", refId: service, quantity: 2 }]);
    expect(await stockOf(shampoo)).toBe(9.8);

    const res = await withSession(request(app).post(`/api/sales/${sale.body.id}/cancel`));
    expect(res.status).toBe(200);
    expect(await stockOf(shampoo)).toBe(10);
  });

  it("restores the amount the sale took, not the recipe as it is now", async () => {
    const shampoo = await addProduct("Shampoo", 10, 1000, 5);
    const service = await addService("Lavado por unidades");
    await setRecipe(service, [
      { productId: shampoo, mode: "vehicles", counts: { [camionetaId]: 1, [autoId]: 5 } },
    ]);
    const sale = await sell([{ kind: "service", refId: service, quantity: 1 }]);
    expect(await stockOf(shampoo)).toBe(8.6);

    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 5 }]);
    const res = await withSession(request(app).post(`/api/sales/${sale.body.id}/cancel`));
    expect(res.status).toBe(200);
    expect(await stockOf(shampoo)).toBe(10);
  });
});

describe("the sale keeps the cost it had when it was made (AC7)", () => {
  it("stores the cost and costKnown on the sale", async () => {
    const shampoo = await addProduct("Shampoo", 10, 1000);
    const service = await addService("Lavado completo");
    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 0.1 }]);
    const sale = await sell([{ kind: "service", refId: service, quantity: 1 }]);

    expect(sale.body).toMatchObject({ cost: 100, costKnown: true });
  });

  it("does not move when the unit cost of a product changes later", async () => {
    const shampoo = await addProduct("Shampoo", 10, 1000);
    const service = await addService("Lavado completo");
    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 0.1 }]);
    const sale = await sell([{ kind: "service", refId: service, quantity: 1 }]);

    await withSession(request(app).patch(`/api/products/${shampoo}`)).send({ unitCost: 2000 });
    expect(await saleFromList(sale.body.id)).toMatchObject({ cost: 100, costKnown: true });
  });

  it("is unknown, not zero, when a product in the sale has no unit cost", async () => {
    const shampoo = await addProduct("Shampoo", 10, null);
    const service = await addService("Lavado completo");
    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 0.1 }]);
    const sale = await sell([{ kind: "service", refId: service, quantity: 1 }]);

    expect(sale.body).toMatchObject({ cost: null, costKnown: false });
  });
});
