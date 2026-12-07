import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureIndexes } from "../src/indexes.js";
import { createSessions } from "../src/services/sessions.js";
import { convertProductQuantities } from "../src/scripts/convert-product-quantities.js";
import { startTestDb } from "./helpers.js";

const ORIGIN = "https://app.example";
const T0 = new Date("2026-03-02T12:00:00Z");

let db: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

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
  await db.collection("products").deleteMany({});
});

describe("product quantity as exact decimal (O2)", () => {
  it("returns quantity as a string with 3 decimals, never as a number or a Decimal128 object", async () => {
    const created = await withSession(request(app).post("/api/products")).send({
      name: "Shampoo",
      unit: "litro",
      price: 4000,
      quantity: 3,
    });
    expect(created.status).toBe(201);
    expect(created.body.quantity).toBe("3.000");

    const listed = await withSession(request(app).get("/api/products"));
    expect(listed.body.products[0].quantity).toBe("3.000");
  });

  it("adds a decimal stock change exactly: 1.4 + 0.6 is 2.000, not 1.9999999", async () => {
    const created = await withSession(request(app).post("/api/products")).send({
      name: "Shampoo",
      unit: "litro",
      price: 4000,
      quantity: 1.4,
    });
    expect(created.body.quantity).toBe("1.400");
    const up = await withSession(request(app).post(`/api/products/${created.body.id}/adjust`)).send(
      {
        delta: 0.6,
      },
    );
    expect(up.body.quantity).toBe("2.000");
  });

  it("the one-off conversion turns numeric quantities into decimals and is idempotent", async () => {
    await db.collection("products").insertOne({
      name: "Legacy",
      unit: "unidad",
      price: 100,
      quantity: 7,
      active: true,
      createdBy: "x",
      updatedBy: "x",
      createdAt: T0,
      updatedAt: T0,
    });
    expect(await convertProductQuantities(db)).toBe(1);
    expect(await convertProductQuantities(db)).toBe(0);
    const listed = await withSession(request(app).get("/api/products"));
    expect(listed.body.products[0].quantity).toBe("7.000");
  });
});
