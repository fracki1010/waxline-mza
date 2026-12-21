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
const at = (hour: number) => new Date(Date.UTC(2026, 2, 3, hour)).toISOString();

let db: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;
let staffId: string;
let autoId: string;

const withSession = <T extends { set: (k: string, v: string) => T }>(r: T): T =>
  r.set("Cookie", cookie).set("Origin", ORIGIN);

async function addProduct(body: Record<string, unknown> = {}): Promise<string> {
  const res = await withSession(request(app).post("/api/products")).send({
    name: "Shampoo",
    unit: "litro",
    price: 4000,
    quantity: 10,
    unitCost: 1000,
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function addService(body: Record<string, unknown> = {}): Promise<string> {
  const res = await withSession(request(app).post("/api/services")).send({
    name: "Lavado completo",
    price: 4000,
    category: "lavados",
    durationMinutes: 60,
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function addCustomerWithVehicle(vehicleTypeId = autoId): Promise<{
  customerId: string;
  vehicleId: string;
}> {
  const customer = await withSession(request(app).post("/api/customers")).send({
    name: "María",
    phone: "+54 11 5555-0001",
  });
  expect(customer.status).toBe(201);
  const customerId = customer.body.id as string;
  const vehicle = await withSession(
    request(app).post(`/api/customers/${customerId}/vehicles`),
  ).send({ plate: "AB123CD", model: "Gol", vehicleTypeId });
  expect(vehicle.status).toBe(201);
  return { customerId, vehicleId: vehicle.body.id as string };
}

async function stockOf(productId: string): Promise<number> {
  const list = await withSession(request(app).get("/api/products"));
  return Number(list.body.products.find((p: { id: string }) => p.id === productId).quantity);
}

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
  await ensureIndexes(db);
  const { insertedId } = await db
    .collection("staff")
    .insertOne({ username: "ana", displayName: "Ana", passwordHash: "x", createdAt: T0 });
  staffId = insertedId.toHexString();
  cookie = `__session=${(await createSessions(db).create(staffId, T0)).id}`;
  app = createApp({ db, now: () => T0, allowedOrigins: [ORIGIN] });
});

afterAll(async () => {
  await stop();
});

beforeEach(async () => {
  await Promise.all(
    ["products", "services", "customers", "vehicles", "sales", "appointments", "vehicle_types"].map(
      (c) => db.collection(c).deleteMany({}),
    ),
  );
  autoId = (await withSession(request(app).get("/api/vehicle-types"))).body.vehicleTypes[0].id;
});

describe("alta de productos (unitaria)", () => {
  it("refuses a negative price and saves nothing", async () => {
    const res = await withSession(request(app).post("/api/products")).send({
      name: "Cera",
      unit: "unidad",
      price: -1,
      quantity: 1,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await db.collection("products").countDocuments()).toBe(0);
  });

  it("refuses a product without a unit", async () => {
    const res = await withSession(request(app).post("/api/products")).send({
      name: "Cera",
      unit: "",
      price: 1500,
      quantity: 1,
    });
    expect(res.status).toBe(400);
  });

  it("refuses a unit cost that is not whole pesos", async () => {
    const res = await withSession(request(app).post("/api/products")).send({
      name: "Cera",
      unit: "unidad",
      price: 1500,
      quantity: 1,
      unitCost: 10.5,
    });
    expect(res.status).toBe(400);
  });

  it("refuses a yield of zero autos", async () => {
    const res = await withSession(request(app).post("/api/products")).send({
      name: "Cera",
      unit: "lata",
      price: 1500,
      quantity: 1,
      yieldAutos: 0,
    });
    expect(res.status).toBe(400);
  });

  it("keeps the unit cost as null when it is not sent", async () => {
    const res = await withSession(request(app).post("/api/products")).send({
      name: "Cera",
      unit: "unidad",
      price: 1500,
      quantity: 1,
    });
    expect(res.status).toBe(201);
    expect(res.body.unitCost).toBeNull();
  });
});

describe("alta de servicios (unitaria)", () => {
  it("refuses a negative price and saves nothing", async () => {
    const res = await withSession(request(app).post("/api/services")).send({
      name: "Pulido",
      price: -100,
    });
    expect(res.status).toBe(400);
    expect(await db.collection("services").countDocuments()).toBe(0);
  });

  it("accepts a service without price and reads it back as null", async () => {
    const id = await addService({ price: undefined });
    const list = await withSession(request(app).get("/api/services"));
    expect(list.body.services.find((s: { id: string }) => s.id === id)).toMatchObject({
      price: null,
      margin: null,
    });
  });
});

describe("alta de clientes y vehículos (unitaria)", () => {
  it("creates a customer that can be read back by id", async () => {
    const { customerId } = await addCustomerWithVehicle();
    const res = await withSession(request(app).get(`/api/customers/${customerId}`));
    expect(res.status).toBe(200);
    expect(res.body.customer).toMatchObject({ name: "María", phone: "+54 11 5555-0001" });
  });

  it("answers 404 when adding a vehicle to an unknown customer", async () => {
    const res = await withSession(
      request(app).post("/api/customers/000000000000000000000001/vehicles"),
    ).send({ plate: "AB123CD", model: "Gol", vehicleTypeId: autoId });
    expect(res.status).toBe(404);
  });
});

describe("flujos compuestos", () => {
  it("alta de producto, servicio con receta, cliente y turno: el turno queda con el servicio y el tipo de vehículo", async () => {
    const camioneta = await withSession(request(app).post("/api/vehicle-types")).send({
      name: "camioneta",
      weight: 2,
    });
    expect(camioneta.status).toBe(201);

    const shampoo = await addProduct({ quantity: 10, unitCost: 1000 });
    const service = await addService();
    const recipe = await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [{ productId: shampoo, mode: "direct", amount: 0.1 }],
    });
    expect(recipe.status).toBe(200);

    await addCustomerWithVehicle(camioneta.body.id);

    const appointment = await withSession(request(app).post("/api/appointments")).send({
      customerName: "María",
      customerPhone: "+54 11 5555-0001",
      plate: "AB123CD",
      model: "Gol",
      serviceId: service,
      employeeId: staffId,
      vehicleTypeId: camioneta.body.id,
      start: at(10),
      end: at(11),
    });
    expect(appointment.status).toBe(201);
    expect(appointment.body).toMatchObject({
      serviceName: "Lavado completo",
      vehicleTypeId: camioneta.body.id,
    });

    const projection = await withSession(request(app).get("/api/projection"));
    expect(projection.status).toBe(200);
    expect(projection.body.unprojectedAppointments).toBe(0);
  });

  it("una venta mixta (producto suelto y servicio) descuenta el stock de ambos", async () => {
    const shampoo = await addProduct({ quantity: 10, unitCost: 1000 });
    const cera = await addProduct({ name: "Cera", quantity: 5, unitCost: 500 });
    const service = await addService();
    await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [{ productId: shampoo, mode: "direct", amount: 0.5 }],
    });
    const { customerId, vehicleId } = await addCustomerWithVehicle();

    const sale = await withSession(request(app).post("/api/sales")).send({
      customerId,
      vehicleId,
      lines: [
        { kind: "service", refId: service, quantity: 2 },
        { kind: "product", refId: cera, quantity: 3 },
      ],
    });
    expect(sale.status).toBe(201);

    expect(await stockOf(shampoo)).toBe(9);
    expect(await stockOf(cera)).toBe(2);
  });

  it("anular una venta mixta devuelve el stock de los dos productos", async () => {
    const shampoo = await addProduct({ quantity: 10, unitCost: 1000 });
    const cera = await addProduct({ name: "Cera", quantity: 5, unitCost: 500 });
    const service = await addService();
    await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [{ productId: shampoo, mode: "direct", amount: 0.5 }],
    });
    const { customerId, vehicleId } = await addCustomerWithVehicle();
    const sale = await withSession(request(app).post("/api/sales")).send({
      customerId,
      vehicleId,
      lines: [
        { kind: "service", refId: service, quantity: 2 },
        { kind: "product", refId: cera, quantity: 3 },
      ],
    });

    const cancel = await withSession(request(app).post(`/api/sales/${sale.body.id}/cancel`));
    expect(cancel.status).toBe(200);
    expect(await stockOf(shampoo)).toBe(10);
    expect(await stockOf(cera)).toBe(5);
  });

  it("una venta que supera el stock de un producto no descuenta nada, ni siquiera de las otras líneas", async () => {
    const shampoo = await addProduct({ quantity: 10, unitCost: 1000 });
    const cera = await addProduct({ name: "Cera", quantity: 1, unitCost: 500 });
    const { customerId, vehicleId } = await addCustomerWithVehicle();

    const sale = await withSession(request(app).post("/api/sales")).send({
      customerId,
      vehicleId,
      lines: [
        { kind: "product", refId: shampoo, quantity: 4 },
        { kind: "product", refId: cera, quantity: 3 },
      ],
    });
    expect(sale.status).toBe(409);
    expect(await stockOf(shampoo)).toBe(10);
    expect(await stockOf(cera)).toBe(1);
  });

  it("desactivar un servicio no quita de la venta ya hecha lo que consumió", async () => {
    const shampoo = await addProduct({ quantity: 10, unitCost: 1000 });
    const service = await addService();
    await withSession(request(app).put(`/api/services/${service}/recipe`)).send({
      lines: [{ productId: shampoo, mode: "direct", amount: 0.5 }],
    });
    const { customerId, vehicleId } = await addCustomerWithVehicle();
    await withSession(request(app).post("/api/sales")).send({
      customerId,
      vehicleId,
      lines: [{ kind: "service", refId: service, quantity: 2 }],
    });

    const off = await withSession(request(app).patch(`/api/services/${service}`)).send({
      active: false,
    });
    expect(off.status).toBe(200);
    expect(await stockOf(shampoo)).toBe(9);
  });
});
