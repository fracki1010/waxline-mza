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
let staffId: string;
let serviceId: string;
let autoId: string;
let camionetaId: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

async function addCustomer(): Promise<string> {
  const res = await withSession(request(app).post("/api/customers")).send({
    name: "Marta",
    phone: "+54 11 5555-0303",
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
  await ensureIndexes(db);
  const staff = await db
    .collection("staff")
    .insertOne({ username: "ana", displayName: "Ana", passwordHash: "x", createdAt: T0 });
  staffId = staff.insertedId.toHexString();
  const service = await db
    .collection("services")
    .insertOne({ name: "Lavado completo", active: true, createdAt: T0 });
  serviceId = service.insertedId.toHexString();
  cookie = `__session=${(await createSessions(db).create(staffId, T0)).id}`;
  app = createApp({ db, now: () => T0, allowedOrigins: [ORIGIN] });
});

afterAll(async () => {
  await stop();
});

beforeEach(async () => {
  await db.collection("vehicle_types").deleteMany({});
  await db.collection("vehicles").deleteMany({});
  await db.collection("customers").deleteMany({});
  await db.collection("appointments").deleteMany({});
  // Fresh default and a camioneta with weight 2, as settings would create them.
  const list = await withSession(request(app).get("/api/vehicle-types"));
  autoId = list.body.vehicleTypes[0].id;
  const camioneta = await withSession(request(app).post("/api/vehicle-types")).send({
    name: "camioneta",
    weight: 2,
  });
  camionetaId = camioneta.body.id;
});

describe("vehicle type on vehicles and appointments (D3)", () => {
  it("a vehicle without a type is set to auto", async () => {
    const customerId = await addCustomer();
    const res = await withSession(request(app).post(`/api/customers/${customerId}/vehicles`)).send({
      plate: "AB123CD",
      model: "Gol",
    });
    expect(res.status).toBe(201);
    expect(res.body.vehicleTypeId).toBe(autoId);
  });

  it("a vehicle keeps the camioneta type it was given", async () => {
    const customerId = await addCustomer();
    const res = await withSession(request(app).post(`/api/customers/${customerId}/vehicles`)).send({
      plate: "AB123CD",
      model: "Hilux",
      vehicleTypeId: camionetaId,
    });
    expect(res.status).toBe(201);
    expect(res.body.vehicleTypeId).toBe(camionetaId);
  });

  it("a vehicle with an unknown type is refused", async () => {
    const customerId = await addCustomer();
    const res = await withSession(request(app).post(`/api/customers/${customerId}/vehicles`)).send({
      plate: "AB123CD",
      model: "Gol",
      vehicleTypeId: "5f0000000000000000000000",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("an appointment without a type is set to auto", async () => {
    const res = await withSession(request(app).post("/api/appointments")).send({
      customerName: "Juan",
      customerPhone: "+54 11 5555-1234",
      plate: "AB123CD",
      model: "Gol",
      serviceId,
      employeeId: staffId,
      start: "2026-03-02T13:00:00Z",
      end: "2026-03-02T14:00:00Z",
    });
    expect(res.status).toBe(201);
    expect(res.body.vehicleTypeId).toBe(autoId);
  });

  it("an appointment keeps the camioneta type it was booked with", async () => {
    const res = await withSession(request(app).post("/api/appointments")).send({
      customerName: "Juan",
      customerPhone: "+54 11 5555-1234",
      plate: "AB123CD",
      model: "Hilux",
      serviceId,
      employeeId: staffId,
      vehicleTypeId: camionetaId,
      start: "2026-03-02T13:00:00Z",
      end: "2026-03-02T14:00:00Z",
    });
    expect(res.status).toBe(201);
    expect(res.body.vehicleTypeId).toBe(camionetaId);
  });
});
