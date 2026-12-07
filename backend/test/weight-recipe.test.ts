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
    ["products", "services", "vehicle_types"].map((c) => db.collection(c).deleteMany({})),
  );
  autoId = (await withSession(request(app).get("/api/vehicle-types"))).body.vehicleTypes[0].id;
  camionetaId = (
    await withSession(request(app).post("/api/vehicle-types")).send({
      name: "camioneta",
      weight: 2,
    })
  ).body.id;
});

describe("a weight change reaches the recipe on read (AC4, analysis finding 4)", () => {
  it("moves 5 autos + 1 camioneta on yield 5 from 1.4 to 1.6 when the camioneta weight goes from 2 to 3", async () => {
    const pa = await withSession(request(app).post("/api/products")).send({
      name: "Shampoo",
      unit: "litro",
      price: 4000,
      quantity: 10,
      yieldAutos: 5,
    });
    const service = await withSession(request(app).post("/api/services")).send({
      name: "Lavado por unidades",
      price: 4000,
    });
    await withSession(request(app).put(`/api/services/${service.body.id}/recipe`)).send({
      lines: [
        {
          productId: pa.body.id,
          mode: "vehicles",
          counts: { [autoId]: 5, [camionetaId]: 1 },
        },
      ],
    });
    const before = await withSession(request(app).get("/api/services"));
    expect(before.body.services[0].recipe[0].amount).toBe("1.400");

    await withSession(request(app).patch(`/api/vehicle-types/${camionetaId}`)).send({ weight: 3 });
    const after = await withSession(request(app).get("/api/services"));
    expect(after.body.services[0].recipe[0].amount).toBe("1.600");
  });
});
