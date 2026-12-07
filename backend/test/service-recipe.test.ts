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
let camionetaId: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

async function addProduct(body: Record<string, unknown>): Promise<string> {
  const res = await withSession(request(app).post("/api/products")).send({
    name: "Shampoo",
    unit: "litro",
    price: 4000,
    quantity: 10,
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function addService(): Promise<string> {
  const res = await withSession(request(app).post("/api/services")).send({
    name: "Lavado completo",
    price: 4000,
    category: "lavados",
    durationMinutes: 60,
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
  for (const name of ["services", "products", "vehicle_types"]) {
    await db.collection(name).deleteMany({});
  }
  autoId = (await withSession(request(app).get("/api/vehicle-types"))).body.vehicleTypes[0].id;
  camionetaId = (
    await withSession(request(app).post("/api/vehicle-types")).send({
      name: "camioneta",
      weight: 2,
    })
  ).body.id;
});

describe("service recipe and cost (AC3, AC4, AC5)", () => {
  it("a direct line costs amount × unit cost, in whole pesos", async () => {
    const shampoo = await addProduct({ unitCost: 1000 });
    const service = await addService();
    const res = await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [{ productId: shampoo, mode: "direct", amount: 0.1 }],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cost: 100, costKnown: true });
    expect(res.body.recipe).toEqual([
      expect.objectContaining({ productId: shampoo, mode: "direct", amount: "0.100" }),
    ]);
  });

  it("a vehicle line converts through weights and yield: 1 camioneta + 5 autos on shampoo yield 5", async () => {
    const shampoo = await addProduct({ unitCost: 1000, yieldAutos: 5 });
    const service = await addService();
    const res = await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [
        {
          productId: shampoo,
          mode: "vehicles",
          counts: { [camionetaId]: 1, [autoId]: 5 },
        },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.recipe[0].amount).toBe("1.400");
    expect(res.body).toMatchObject({ cost: 1400, costKnown: true });
  });

  it("a line whose product has no unit cost gives an unknown cost, not zero", async () => {
    const shampoo = await addProduct({});
    const service = await addService();
    const res = await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [{ productId: shampoo, mode: "direct", amount: 1 }],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cost: null, costKnown: false });
  });

  it("refuses the same product twice in one recipe", async () => {
    const shampoo = await addProduct({ unitCost: 1000 });
    const service = await addService();
    const res = await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [
        { productId: shampoo, mode: "direct", amount: 1 },
        { productId: shampoo, mode: "direct", amount: 2 },
      ],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("refuses an unknown product and a vehicle type that does not exist", async () => {
    const service = await addService();
    const unknownProduct = await withSession(
      request(app).put(`/api/services/${service}/recipe`),
    ).send({
      lines: [{ productId: "5f0000000000000000000000", mode: "direct", amount: 1 }],
    });
    expect(unknownProduct.status).toBe(400);
    const shampoo = await addProduct({ unitCost: 1000, yieldAutos: 5 });
    const unknownType = await withSession(request(app).put(`/api/services/${service}/recipe`)).send(
      {
        lines: [
          {
            productId: shampoo,
            mode: "vehicles",
            counts: { "5f0000000000000000000000": 1 },
          },
        ],
      },
    );
    expect(unknownType.status).toBe(400);
  });
});
