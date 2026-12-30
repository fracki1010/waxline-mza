import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import type { Express } from "express";
import { ObjectId } from "mongodb";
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

async function search(q: string) {
  const res = await withSession(request(app).get("/api/customers")).query({ q });
  expect(res.status).toBe(200);
  return res.body.customers as { name: string; vehicles: { plate: string }[] }[];
}

beforeAll(async () => {
  ({ db, stop, app, cookie } = await signedInApp({ now: T0, origin: ORIGIN }));
});

afterAll(async () => {
  await stop();
});

beforeEach(async () => {
  await db.collection("customers").deleteMany({});
  await db.collection("vehicles").deleteMany({});
});

describe("customers and vehicles", () => {
  it("AC7: finds a customer by name, phone or plate", async () => {
    const id = await addCustomer("María López", "+54 11 5555-0001");
    await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AB123CD",
      model: "Gol",
    });
    await addCustomer("Juan Pérez", "+54 11 5555-0002");

    expect((await search("lópez")).map((c) => c.name)).toEqual(["María López"]);
    expect((await search("5555-0001")).map((c) => c.name)).toEqual(["María López"]);
    expect((await search("ab123")).map((c) => c.name)).toEqual(["María López"]);
    expect(await search("nadie")).toEqual([]);
  });

  it("treats the search text literally, so symbols do not break the query", async () => {
    await addCustomer("Ana", "+54 11 5555-0003");
    expect(await search("+54")).toHaveLength(1);
    expect(await search("(")).toEqual([]);
  });

  it("AC8: a customer keeps two vehicles and both come back with the customer", async () => {
    const id = await addCustomer("Lucía Gómez", "+54 11 5555-0004");
    await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "LM456KL",
      model: "Peugeot 208",
    });
    await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "XY999ZZ",
      model: "Fiat Uno",
    });

    const [found] = await search("Lucía");
    expect(found).toBeDefined();
    expect(found?.vehicles.map((v) => v.plate)).toEqual(["LM456KL", "XY999ZZ"]);
  });

  it("refuses a customer without a phone", async () => {
    const res = await withSession(request(app).post("/api/customers")).send({
      name: "Sin teléfono",
      phone: "",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("refuses a vehicle without a model, and answers 404 for an unknown customer", async () => {
    const id = await addCustomer("Pedro", "+54 11 5555-0005");
    const noModel = await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AA111AA",
      model: "",
    });
    expect(noModel.status).toBe(400);

    const unknown = await withSession(
      request(app).post("/api/customers/000000000000000000000001/vehicles"),
    ).send({
      plate: "AA111AA",
      model: "Gol",
    });
    expect(unknown.status).toBe(404);
  });

  it("requires a staff session", async () => {
    const res = await request(app).get("/api/customers").set("Origin", ORIGIN);
    expect(res.status).toBe(401);
  });

  it("AC1: a vehicle takes a name, a model and a description, and a name alone is enough", async () => {
    const id = await addCustomer("Rita", "+54 11 5555-0006");
    const full = await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AA222AA",
      name: " Fiat Cronos ",
      model: "2022",
      description: "Scratch on the left door",
    });
    expect(full.status).toBe(201);
    expect(full.body).toMatchObject({
      plate: "AA222AA",
      name: "Fiat Cronos",
      model: "2022",
      description: "Scratch on the left door",
      photos: [],
    });
    const nameOnly = await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AA333AA",
      name: "Gol",
    });
    expect(nameOnly.status).toBe(201);
    expect(nameOnly.body).toMatchObject({ name: "Gol", model: "", description: "" });
    const neither = await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AA444AA",
      description: "no name and no model",
    });
    expect(neither.status).toBe(400);
  });

  it("AC5: a vehicle queued before names existed is accepted and has no name", async () => {
    const id = await addCustomer("Sol", "+54 11 5555-0007");
    const res = await withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
      plate: "AA555AA",
      model: "Gol",
      clientId: "6f1b6a62-6c1f-4f3e-9d6b-0e0f7a1b2c3d",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: null, model: "Gol", description: "", photos: [] });
  });

  it("AC6: refuses a name over 60, a model over 100 and a description over 500, and takes the limits", async () => {
    const id = await addCustomer("Tito", "+54 11 5555-0008");
    const post = (body: object) =>
      withSession(request(app).post(`/api/customers/${id}/vehicles`)).send({
        plate: "AA666AA",
        model: "2022",
        ...body,
      });
    expect((await post({ name: "n".repeat(61) })).status).toBe(400);
    expect((await post({ name: "n", model: "m".repeat(101) })).status).toBe(400);
    expect((await post({ name: "n", description: "d".repeat(501) })).status).toBe(400);
    expect((await post({ name: 5 })).status).toBe(400);
    expect((await post({ name: "n", description: ["x"] })).status).toBe(400);
    const edge = await post({
      name: "n".repeat(60),
      model: "m".repeat(100),
      description: "d".repeat(500),
    });
    expect(edge.status).toBe(201);
    expect(await db.collection("vehicles").countDocuments()).toBe(1);
  });

  describe("editing a vehicle", () => {
    let customerId: string;
    let vehicleId: string;
    const patch = (body: object, path = `/api/customers/${customerId}/vehicles/${vehicleId}`) =>
      withSession(request(app).patch(path)).send(body);

    beforeEach(async () => {
      customerId = await addCustomer("Uma", "+54 11 5555-0009");
      const res = await withSession(
        request(app).post(`/api/customers/${customerId}/vehicles`),
      ).send({ plate: "BB111BB", model: "Gol" });
      vehicleId = res.body.id as string;
    });

    it("AC4: changes name, model and description, never plate or type, and everyone sees it", async () => {
      const before = await db.collection("vehicles").findOne({ _id: new ObjectId(vehicleId) });
      const res = await patch({
        name: "VW Gol",
        model: "2019",
        description: "Clean",
        plate: "ZZ999ZZ",
        vehicleTypeId: "000000000000000000000001",
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: vehicleId,
        plate: "BB111BB",
        name: "VW Gol",
        model: "2019",
        description: "Clean",
      });
      const after = await db.collection("vehicles").findOne({ _id: new ObjectId(vehicleId) });
      expect(after).toMatchObject({
        plate: "BB111BB",
        vehicleTypeId: before?.vehicleTypeId,
        updatedBy: expect.any(String),
        updatedAt: T0,
      });
      const detail = await withSession(request(app).get(`/api/customers/${customerId}`));
      expect(detail.body.customer.vehicles[0]).toMatchObject({ name: "VW Gol", model: "2019" });
      const [found] = await search("BB111");
      expect(found?.vehicles[0]).toMatchObject({ name: "VW Gol" });
    });

    it("needs a name, and an empty model or description clears them", async () => {
      expect((await patch({ model: "2019" })).status).toBe(400);
      expect((await patch({ name: "  " })).status).toBe(400);
      const res = await patch({ name: "Gol", model: "", description: "" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ name: "Gol", model: "", description: "" });
    });

    it("AC6: refuses values over the limits", async () => {
      expect((await patch({ name: "n".repeat(61) })).status).toBe(400);
      expect((await patch({ name: "n", model: "m".repeat(101) })).status).toBe(400);
      expect((await patch({ name: "n", description: "d".repeat(501) })).status).toBe(400);
      expect((await patch({ name: ["n"] })).status).toBe(400);
    });

    it("answers 404 for an unknown vehicle, a malformed id or another customer's vehicle", async () => {
      const other = await addCustomer("Vera", "+54 11 5555-0010");
      const body = { name: "Changed" };
      for (const path of [
        `/api/customers/${customerId}/vehicles/${new ObjectId()}`,
        `/api/customers/${customerId}/vehicles/not-an-id`,
        `/api/customers/not-an-id/vehicles/${vehicleId}`,
        `/api/customers/${other}/vehicles/${vehicleId}`,
        `/api/customers/${new ObjectId()}/vehicles/${vehicleId}`,
      ]) {
        expect((await patch(body, path)).status, path).toBe(404);
      }
      const doc = await db.collection("vehicles").findOne({ _id: new ObjectId(vehicleId) });
      expect(doc).not.toHaveProperty("name");
    });

    it("requires a staff session", async () => {
      const res = await request(app)
        .patch(`/api/customers/${customerId}/vehicles/${vehicleId}`)
        .set("Origin", ORIGIN)
        .send({ name: "x" });
      expect(res.status).toBe(401);
    });
  });
});
