import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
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
let anaId: string;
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

async function book(serviceId: string, start: string, vehicleTypeId?: string): Promise<void> {
  const res = await withSession(request(app).post("/api/appointments")).send({
    customerName: "Juan Pérez",
    customerPhone: "+54 11 5555-1234",
    plate: "AB123CD",
    model: "Gol",
    serviceId,
    employeeId: anaId,
    start,
    end: new Date(new Date(start).getTime() + 60 * 60 * 1000).toISOString(),
    ...(vehicleTypeId === undefined ? {} : { vehicleTypeId }),
  });
  expect(res.status).toBe(201);
}

async function projectionOf(productId: string) {
  const res = await withSession(request(app).get("/api/projection"));
  expect(res.status).toBe(200);
  return res.body.products.find((p: { id: string }) => p.id === productId);
}

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
  await ensureIndexes(db);
  const { insertedId } = await db
    .collection("staff")
    .insertOne({ username: "ana", displayName: "Ana", passwordHash: "x", createdAt: T0 });
  anaId = insertedId.toHexString();
  cookie = `__session=${(await createSessions(db).create(anaId, T0)).id}`;
  app = createApp({ db, now: () => T0, allowedOrigins: [ORIGIN] });
});

afterAll(async () => {
  await stop();
});

beforeEach(async () => {
  await Promise.all(
    ["products", "services", "appointments", "vehicle_types"].map((c) =>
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
});

describe("projected stock after upcoming appointments (AC10)", () => {
  it("shows the current stock and the stock after each upcoming direct recipe", async () => {
    const shampoo = await addProduct("Shampoo", 10);
    const service = await addService("Lavado completo");
    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 0.1 }]);
    await book(service, "2026-03-05T10:00:00Z");
    await book(service, "2026-03-06T10:00:00Z");

    expect(await projectionOf(shampoo)).toMatchObject({
      currentQty: "10.000",
      projectedQty: "9.800",
    });
  });

  it("ignores appointments that are already in the past", async () => {
    const shampoo = await addProduct("Shampoo", 10);
    const service = await addService("Lavado completo");
    await setRecipe(service, [{ productId: shampoo, mode: "direct", amount: 0.1 }]);
    await book(service, "2026-03-01T10:00:00Z");

    expect(await projectionOf(shampoo)).toMatchObject({ projectedQty: "10.000" });
  });

  it("counts a vehicle-unit recipe with the vehicle type of each appointment, and follows a weight change", async () => {
    const shampoo = await addProduct("Shampoo", 10, 5);
    const service = await addService("Lavado por unidades");
    await setRecipe(service, [{ productId: shampoo, mode: "vehicles", counts: { [autoId]: 1 } }]);
    await book(service, "2026-03-05T10:00:00Z", camionetaId);
    expect(await projectionOf(shampoo)).toMatchObject({ projectedQty: "9.600" });

    await withSession(request(app).patch(`/api/vehicle-types/${camionetaId}`)).send({ weight: 3 });
    expect(await projectionOf(shampoo)).toMatchObject({ projectedQty: "9.400" });
  });

  it("counts upcoming appointments it cannot compute instead of dropping them silently", async () => {
    const shampoo = await addProduct("Shampoo", 10, 5);
    const service = await addService("Lavado por unidades");
    await setRecipe(service, [{ productId: shampoo, mode: "vehicles", counts: { [autoId]: 1 } }]);
    await book(service, "2026-03-05T10:00:00Z");
    const before = await withSession(request(app).get("/api/projection"));
    expect(before.body.unprojectedAppointments).toBe(0);

    // Legacy data: the product lost its yield, so the vehicle recipe can no longer be converted.
    await db
      .collection("products")
      .updateOne({ _id: new ObjectId(shampoo) }, { $unset: { yieldAutos: "" } });

    const after = await withSession(request(app).get("/api/projection"));
    expect(after.body.unprojectedAppointments).toBe(1);
    expect(after.body.products.find((p: { id: string }) => p.id === shampoo)).toMatchObject({
      projectedQty: "10.000",
    });
  });
});
