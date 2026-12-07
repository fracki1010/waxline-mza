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
  await db.collection("vehicle_types").deleteMany({});
});

describe("vehicle types (AC1, AC2)", () => {
  it("AC1: an empty database lists one default type, auto, with weight 1", async () => {
    const res = await withSession(request(app).get("/api/vehicle-types"));
    expect(res.status).toBe(200);
    expect(res.body.vehicleTypes).toEqual([
      expect.objectContaining({ name: "auto", weight: "1.000", active: true }),
    ]);
  });

  it("AC2: adds a camioneta with weight 2 and reads it back as a 3-decimal string", async () => {
    const res = await withSession(request(app).post("/api/vehicle-types")).send({
      name: "camioneta",
      weight: 2,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "camioneta", weight: "2.000", active: true });
  });

  it("AC2: refuses weights of 0, negative or above 10 with INVALID_WEIGHT", async () => {
    for (const weight of [0, -1, 11]) {
      const res = await withSession(request(app).post("/api/vehicle-types")).send({
        name: "camioneta",
        weight,
      });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_WEIGHT");
    }
  });

  it("AC2: accepts a decimal weight such as 1.5", async () => {
    const res = await withSession(request(app).post("/api/vehicle-types")).send({
      name: "furgon",
      weight: 1.5,
    });
    expect(res.status).toBe(201);
    expect(res.body.weight).toBe("1.500");
  });

  it("changes a weight and refuses an invalid one on the same type", async () => {
    const created = await withSession(request(app).post("/api/vehicle-types")).send({
      name: "camioneta",
      weight: 2,
    });
    const ok = await withSession(request(app).patch(`/api/vehicle-types/${created.body.id}`)).send({
      weight: 3,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.weight).toBe("3.000");

    const bad = await withSession(request(app).patch(`/api/vehicle-types/${created.body.id}`)).send(
      { weight: 0 },
    );
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("INVALID_WEIGHT");
  });
});
