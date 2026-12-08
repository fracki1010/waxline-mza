import request from "supertest";
import { ObjectId, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

async function addCustomer(name: string, phone: string) {
  const res = await withSession(request(app).post("/api/customers")).send({ name, phone });
  expect(res.status).toBe(201);
  return res.body.id as string;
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
  for (const name of ["customers", "vehicles", "sales", "appointments"]) {
    await db.collection(name).deleteMany({});
  }
});

describe("customer detail", () => {
  it("answers 404 for an unknown or malformed id", async () => {
    const unknown = await withSession(request(app).get(`/api/customers/${new ObjectId()}`));
    expect(unknown.status).toBe(404);
    const malformed = await withSession(request(app).get("/api/customers/not-an-id"));
    expect(malformed.status).toBe(404);
  });

  it("returns the customer with an empty history when nothing was done yet", async () => {
    const id = await addCustomer("María López", "+54 11 5555-0001");
    await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AB123CD",
      model: "Gol",
    });
    const res = await withSession(request(app).get(`/api/customers/${id}`));
    expect(res.status).toBe(200);
    expect(res.body.customer).toMatchObject({ id, name: "María López" });
    expect(res.body.customer.vehicles).toEqual([
      expect.objectContaining({ plate: "AB123CD", model: "Gol" }),
    ]);
    expect(res.body.stats).toEqual({ salesCount: 0, spent: 0, lastVisit: null });
    expect(res.body.sales).toEqual([]);
    expect(res.body.appointments).toEqual([]);
  });

  it("counts sales and spending from active sales only, and lists cancelled ones", async () => {
    const id = await addCustomer("María López", "+54 11 5555-0001");
    const vehicle = await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AB123CD",
      model: "Gol",
    });
    const customerId = new ObjectId(id);
    const vehicleId = new ObjectId(vehicle.body.id);
    const sale = (status: "active" | "cancelled", total: number, quantity: number) => ({
      customerId,
      vehicleId,
      lines: [
        {
          kind: "service",
          refId: new ObjectId(),
          name: "Lavado",
          quantity,
          unitPrice: total / quantity,
          lineTotal: total,
        },
      ],
      total,
      status,
      createdBy: "x",
      updatedBy: "x",
      createdAt: T0,
      updatedAt: T0,
    });
    await db.collection("sales").insertMany([sale("active", 2000, 2), sale("cancelled", 500, 1)]);

    const res = await withSession(request(app).get(`/api/customers/${id}`));
    expect(res.body.stats).toEqual({
      salesCount: 1,
      spent: 2000,
      lastVisit: T0.toISOString(),
    });
    expect(res.body.sales).toHaveLength(2);
    expect(res.body.sales.map((s: { status: string }) => s.status).sort()).toEqual([
      "active",
      "cancelled",
    ]);
    expect(res.body.sales[0].vehiclePlate).toBe("AB123CD");
  });

  it("lists active appointments booked for the customer's plates", async () => {
    const id = await addCustomer("María López", "+54 11 5555-0001");
    await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AB123CD",
      model: "Gol",
    });
    await db.collection("appointments").insertMany([
      {
        customerName: "María López",
        customerPhone: "+54 11 5555-0001",
        plate: "AB123CD",
        model: "Gol",
        serviceId: new ObjectId(),
        employeeId: new ObjectId(),
        start: new Date("2026-03-10T10:00:00Z"),
        end: new Date("2026-03-10T11:00:00Z"),
        status: "active",
        createdBy: "x",
        updatedBy: "x",
        createdAt: T0,
        updatedAt: T0,
      },
      {
        customerName: "Otro",
        customerPhone: "+54 11 0000-0000",
        plate: "ZZ999ZZ",
        model: "Fiat",
        serviceId: new ObjectId(),
        employeeId: new ObjectId(),
        start: new Date("2026-03-11T10:00:00Z"),
        end: new Date("2026-03-11T11:00:00Z"),
        status: "active",
        createdBy: "x",
        updatedBy: "x",
        createdAt: T0,
        updatedAt: T0,
      },
    ]);

    const res = await withSession(request(app).get(`/api/customers/${id}`));
    expect(res.body.appointments).toEqual([
      expect.objectContaining({ plate: "AB123CD", status: "active", serviceName: "" }),
    ]);
  });
});
