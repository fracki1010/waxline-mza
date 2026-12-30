import request from "supertest";
import { ObjectId, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { signedInApp } from "./helpers.js";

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
  ({ db, stop, app, cookie } = await signedInApp({ now: T0, origin: ORIGIN }));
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

  it("AC3: a vehicle stored before names existed shows as it was and stays untouched", async () => {
    const id = await addCustomer("Nora", "+54 11 5555-0011");
    const { insertedId } = await db.collection("vehicles").insertOne({
      customerId: new ObjectId(id),
      plate: "OLD123",
      model: "Gol",
      createdBy: "x",
      createdAt: T0,
    });
    const before = await db.collection("vehicles").findOne({ _id: insertedId });
    const res = await withSession(request(app).get(`/api/customers/${id}`));
    expect(res.status).toBe(200);
    expect(res.body.customer.vehicles).toEqual([
      {
        id: insertedId.toHexString(),
        plate: "OLD123",
        name: null,
        model: "Gol",
        description: "",
        vehicleTypeId: null,
        photos: [],
      },
    ]);
    expect(await db.collection("vehicles").findOne({ _id: insertedId })).toEqual(before);
  });

  it("AC2: name, model and description come back with the customer", async () => {
    const id = await addCustomer("Olga", "+54 11 5555-0012");
    await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "NEW123",
      name: "Fiat Cronos",
      model: "2022",
      description: "Care with the bumper",
    });
    const res = await withSession(request(app).get(`/api/customers/${id}`));
    expect(res.body.customer.vehicles).toEqual([
      expect.objectContaining({
        name: "Fiat Cronos",
        model: "2022",
        description: "Care with the bumper",
        photos: [],
      }),
    ]);
  });
});
