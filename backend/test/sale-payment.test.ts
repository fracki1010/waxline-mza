import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { signedInApp } from "./helpers.js";

const ORIGIN = "https://app.example";
const T0 = new Date("2026-03-02T12:00:00Z");

let db: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;
let customerId: string;
let vehicleId: string;
let productId: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

const sell = (extra: Record<string, unknown> = {}) =>
  withSession(request(app).post("/api/sales")).send({
    customerId,
    vehicleId,
    lines: [{ kind: "product", refId: productId, quantity: 1 }],
    ...extra,
  });

async function stock(): Promise<number> {
  const list = await withSession(request(app).get("/api/products"));
  return Number(list.body.products.find((p: { id: string }) => p.id === productId).quantity);
}

beforeAll(async () => {
  ({ db, stop, app, cookie } = await signedInApp({ now: T0, origin: ORIGIN }));
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await Promise.all(
    ["products", "customers", "vehicles", "sales"].map((c) => db.collection(c).deleteMany({})),
  );
  customerId = (
    await withSession(request(app).post("/api/customers")).send({ name: "María", phone: "1" })
  ).body.id;
  vehicleId = (
    await withSession(request(app).post(`/api/customers/${customerId}/vehicles`)).send({
      plate: "AB123CD",
      model: "Gol",
    })
  ).body.id;
  productId = (
    await withSession(request(app).post("/api/products")).send({
      name: "Cera",
      unit: "unidad",
      price: 1500,
      quantity: 10,
    })
  ).body.id;
});

describe("sale payment", () => {
  it("stores and returns cash and every transfer channel", async () => {
    const cash = await sell({ payment: { method: "cash" } });
    expect(cash.status).toBe(201);
    expect(cash.body.payment).toEqual({ method: "cash" });
    for (const channel of [
      "mercado-pago",
      "naranja-x",
      "uala",
      "cuenta-dni",
      "personal-pay",
      "modo",
      "brubank",
      "bank",
      "other",
    ]) {
      const res = await sell({ payment: { method: "transfer", channel } });
      expect(res.status, channel).toBe(201);
      expect(res.body.payment).toEqual({ method: "transfer", channel });
    }
  });

  it("accepts a sale without a payment and returns null", async () => {
    const res = await sell();
    expect(res.status).toBe(201);
    expect(res.body.payment).toBeNull();
    expect(await db.collection("sales").findOne({})).not.toHaveProperty("payment");
  });

  it("stores only the known fields", async () => {
    const res = await sell({ payment: { method: "cash", extra: "x" } });
    expect(res.status).toBe(201);
    expect(res.body.payment).toEqual({ method: "cash" });
    expect(await db.collection("sales").findOne({})).toMatchObject({ payment: { method: "cash" } });
    expect((await db.collection("sales").findOne({}))?.payment).not.toHaveProperty("extra");
  });

  it.each([
    ["unknown method", { method: "card" }],
    ["transfer without channel", { method: "transfer" }],
    ["transfer with unknown channel", { method: "transfer", channel: "paypal" }],
    ["transfer with channel of the wrong type", { method: "transfer", channel: 3 }],
    ["cash with a channel", { method: "cash", channel: "modo" }],
    ["method of the wrong type", { method: 1 }],
    ["a string", "cash"],
    ["an array", []],
    ["null", null],
  ])("refuses %s before taking stock", async (_name, payment) => {
    const res = await sell({ payment });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await stock()).toBe(10);
  });

  it("returns the first sale when the same client id is replayed", async () => {
    const clientId = "7b1c1c1e-3f0a-4d53-9c53-0f0f5f0e1a11";
    const first = await sell({ clientId, payment: { method: "cash" } });
    const again = await sell({ clientId, payment: { method: "transfer", channel: "modo" } });
    expect(again.body.id).toBe(first.body.id);
    expect(again.body.payment).toEqual({ method: "cash" });
    expect(await stock()).toBe(9);
  });

  it("lists the payment and keeps it when the sale is cancelled", async () => {
    const sale = await sell({ payment: { method: "transfer", channel: "uala" } });
    const cancelled = await withSession(request(app).post(`/api/sales/${sale.body.id}/cancel`));
    expect(cancelled.body.payment).toEqual({ method: "transfer", channel: "uala" });
    const list = await withSession(request(app).get("/api/sales")).query({
      from: "2026-03-01T00:00:00Z",
      to: "2026-03-03T00:00:00Z",
    });
    expect(list.body.sales[0].payment).toEqual({ method: "transfer", channel: "uala" });
  });
});

describe("GET /api/sales/:id", () => {
  it("returns one sale in the list shape", async () => {
    const sale = await sell({ payment: { method: "cash" } });
    const res = await withSession(request(app).get(`/api/sales/${sale.body.id}`));
    expect(res.status).toBe(200);
    expect(res.body).toEqual(sale.body);
  });

  it("returns payment null for a sale recorded without one", async () => {
    const sale = await sell();
    const res = await withSession(request(app).get(`/api/sales/${sale.body.id}`));
    expect(res.body.payment).toBeNull();
  });

  it.each(["nope", "0123456789abcdef01234567"])("answers 404 for %s", async (id) => {
    const res = await withSession(request(app).get(`/api/sales/${id}`));
    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: "NOT_FOUND", message: "Sale not found." });
  });
});
