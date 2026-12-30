import { randomUUID } from "node:crypto";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BSON, type Db } from "mongodb";
import type { Express, Router } from "express";
import { createApp } from "../src/app.js";
import { createStaffModel } from "../src/models/staff.js";
import { notFound } from "../src/middleware/errors.js";
import { healthRouter } from "../src/routes/health.js";
import { createSessions } from "../src/services/sessions.js";
import { fakePhotoStore, jpeg, registerCompany, startTestDb } from "./helpers.js";

// AC1: two companies live in one app. Whatever staff of A do, B's database must stay byte-for-byte
// the same and nothing of B may appear in an answer. A is the company acting: every case runs twice,
// with the sides swapped, so that serving one company to everybody is caught too.

const T0 = new Date("2026-03-01T12:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ORIGIN = "https://app.example";
const MARK_A = "ALPHA-ONLY";
const MARK_B = "BRAVO-ONLY";
const PHONE_A = "5551110000";
const PHONE_B = "5559990000";
const RANGE = `from=${new Date(T0.getTime() - DAY).toISOString()}&to=${new Date(T0.getTime() + 30 * DAY).toISOString()}`;

type Method = "get" | "post" | "patch" | "put" | "delete";
type Body = Record<string, unknown>;
interface Side {
  mark: string;
  phone: string;
  db: Db;
  cookie: string;
  ids: Record<
    | "staff"
    | "vehicleType"
    | "product"
    | "service"
    | "customer"
    | "vehicle"
    | "photo"
    | "appointment"
    | "sale",
    string
  >;
  clientIds: Record<"appointment" | "appointmentEdit" | "customer" | "vehicle" | "sale", string>;
}

let control: Db;
let stop: () => Promise<void>;
let app: Express;
let protectedRouter: Router;
let alpha: Side;
let bravo: Side;
let A: Side;
let B: Side;
let bIds: string[];
let controlCollections: string[];
let slotCount = 0;

// Every collection with its indexes and every document in canonical form, so any byte of change shows.
async function dump(db: Db): Promise<string> {
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .sort();
  const out: Record<string, string[]> = {};
  for (const name of names) {
    const docs = await db.collection(name).find().sort({ _id: 1 }).toArray();
    const indexes = await db.collection(name).indexes();
    out[name] = [...indexes, ...docs].map((doc) => BSON.EJSON.stringify(doc, { relaxed: false }));
  }
  return JSON.stringify(out, null, 1);
}

const collectionsOf = async (db: Db) =>
  (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).sort();

// Decides which company acts (A) and which one must stay untouched (B).
async function act(actor: Side, other: Side): Promise<void> {
  A = actor;
  B = other;
  bIds = [...(await idsIn(B.db)), ...Object.values(B.ids), ...Object.values(B.clientIds)];
}

async function idsIn(db: Db): Promise<string[]> {
  const found: string[] = [];
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    for (const doc of await db
      .collection(name)
      .find({}, { projection: { _id: 1 } })
      .toArray()) {
      if (/^[0-9a-f]{24}$/.test(String(doc._id))) found.push(String(doc._id));
    }
  }
  return found;
}

const send = (side: Side, method: Method, path: string, body?: Body): Promise<Response> => {
  const req = request(app)[method](`/api${path}`).set("Cookie", side.cookie).set("Origin", ORIGIN);
  return body === undefined ? req : req.send(body);
};

// Staff of A act. The answer must hold nothing of B and B's database must not move.
async function asA(method: Method, path: string, body?: Body): Promise<Response> {
  const before = await dump(B.db);
  const res = await send(A, method, path, body);
  for (const needle of [B.mark, B.phone, ...bIds]) expect(res.text).not.toContain(needle);
  expect(await dump(B.db)).toBe(before);
  return res;
}

// Seeds through the API, as the company's own staff.
async function create(side: Side, path: string, body: Body, status = 201): Promise<string> {
  const res = await send(side, "post", path, body);
  expect(res.status, `${path}: ${res.text}`).toBe(status);
  return res.body.id as string;
}

const slot = () => {
  const start = new Date(T0.getTime() + DAY + slotCount++ * 2 * HOUR);
  return { start: start.toISOString(), end: new Date(start.getTime() + HOUR).toISOString() };
};

const appointmentBody = (side: Side, over: Body = {}): Body => ({
  customerName: `${side.mark} customer`,
  customerPhone: side.phone,
  plate: side.mark,
  model: `${side.mark} model`,
  serviceId: side.ids.service,
  employeeId: side.ids.staff,
  vehicleTypeId: side.ids.vehicleType,
  ...slot(),
  ...over,
});

const saleBody = (side: Side, over: Body = {}): Body => ({
  customerId: side.ids.customer,
  vehicleId: side.ids.vehicle,
  lines: [
    { kind: "service", refId: side.ids.service, quantity: 1 },
    { kind: "product", refId: side.ids.product, quantity: 1 },
  ],
  ...over,
});

async function seed(mark: string, db: Db, phone: string): Promise<Side> {
  const company = await registerCompany(control, db, {
    usernames: [`ana-${mark.toLowerCase()}`],
    name: `${mark} company`,
  });
  const staff = await createStaffModel(db).createStaff(
    { username: "ana", displayName: `${mark} staff`, passwordHash: "x" },
    T0,
  );
  const session = await createSessions(control).create(
    { companyId: company.id, staffId: staff.id, authVersion: 0 },
    T0,
  );
  const side: Side = {
    mark,
    phone,
    db,
    cookie: `__session=${session.id}`,
    ids: {} as Side["ids"],
    clientIds: {
      appointment: randomUUID(),
      appointmentEdit: randomUUID(),
      customer: randomUUID(),
      vehicle: randomUUID(),
      sale: randomUUID(),
    },
  };
  const ids = side.ids;
  ids.staff = staff.id;
  ids.vehicleType = await create(side, "/vehicle-types", { name: `${mark} type`, weight: 1.5 });
  ids.product = await create(side, "/products", {
    name: `${mark} product`,
    unit: "ml",
    price: 1000,
    quantity: 500,
    unitCost: 400,
    yieldAutos: 2,
  });
  ids.service = await create(side, "/services", {
    name: `${mark} service`,
    price: 5000,
    category: "lavados",
    durationMinutes: 30,
  });
  const recipe = await send(side, "put", `/services/${ids.service}/recipe`, {
    lines: [{ productId: ids.product, mode: "vehicles", counts: { [ids.vehicleType]: 1 } }],
  });
  expect(recipe.status, recipe.text).toBe(200);
  ids.customer = await create(side, "/customers", {
    name: `${mark} customer`,
    phone,
    clientId: side.clientIds.customer,
  });
  ids.vehicle = await create(side, `/customers/${ids.customer}/vehicles`, {
    plate: mark,
    model: `${mark} model`,
    vehicleTypeId: ids.vehicleType,
    clientId: side.clientIds.vehicle,
  });
  ids.photo = randomUUID();
  const photo = await request(app)
    .put(`/api/customers/${ids.customer}/vehicles/${ids.vehicle}/photos/${ids.photo}`)
    .set("Cookie", side.cookie)
    .set("Origin", ORIGIN)
    .set("Content-Type", "image/jpeg")
    .send(await jpeg());
  expect(photo.status, photo.text).toBe(201);
  ids.appointment = await create(
    side,
    "/appointments",
    appointmentBody(side, { clientId: side.clientIds.appointment }),
  );
  const edit = await send(side, "patch", `/appointments/${ids.appointment}`, {
    model: `${mark} edited`,
    clientId: side.clientIds.appointmentEdit,
  });
  expect(edit.status, edit.text).toBe(200);
  ids.sale = await create(side, "/sales", saleBody(side, { clientId: side.clientIds.sale }));
  return side;
}

async function counts(db: Db): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    out[name] = await db.collection(name).countDocuments();
  }
  return out;
}

// The foreign reference is the only fault: same request with A's own record succeeds, and the
// refused one left A exactly as it was.
async function onlyTheReference(
  method: Method,
  path: string,
  own: Body,
  foreign: Body,
  refusal: number[] = [400, 404],
  success = 201,
): Promise<void> {
  const before = await dump(A.db);
  const refused = await asA(method, path, foreign);
  expect(refusal, refused.text).toContain(refused.status);
  expect(await dump(A.db)).toBe(before);
  const accepted = await asA(method, path, own);
  expect(accepted.status, accepted.text).toBe(success);
}

// A change aimed at B's record by id: not found, and A unchanged too.
async function notFoundInA(method: Method, path: string, body?: Body): Promise<void> {
  const before = await dump(A.db);
  const res = await asA(method, path, body);
  expect(res.status, res.text).toBe(404);
  expect(await dump(A.db)).toBe(before);
}

async function listing(path: string, own: string): Promise<void> {
  const res = await asA("get", path);
  expect(res.status, res.text).toBe(200);
  expect(res.text).toContain(own);
}

const ownService = (name: string) => create(A, "/services", { name, price: 100 });

// Which of B's ids each kind of reference points at.
const mapKind = {
  serviceId: "service",
  employeeId: "staff",
  vehicleTypeId: "vehicleType",
} as const;

const cases: Record<string, () => Promise<void>> = {
  "GET /appointments": () => listing(`/appointments?${RANGE}`, A.mark),
  "POST /appointments": async () => {
    const fresh = () => appointmentBody(A);
    for (const kind of ["serviceId", "employeeId", "vehicleTypeId"] as const) {
      const own = fresh();
      await onlyTheReference("post", "/appointments", own, {
        ...own,
        [kind]: B.ids[mapKind[kind]],
      });
    }
    // Without a vehicle type the company's default one is used.
    const bare = fresh();
    delete bare.vehicleTypeId;
    const before = await counts(B.db);
    const created = await asA("post", "/appointments", bare);
    expect(created.status, created.text).toBe(201);
    expect(await counts(B.db)).toEqual(before);
    // The same client id as B's record creates A's own, never B's.
    const reused = await asA("post", "/appointments", {
      ...fresh(),
      clientId: B.clientIds.appointment,
    });
    expect(reused.status, reused.text).toBe(201);
    expect(reused.body.id).not.toBe(B.ids.appointment);
    expect(reused.body.model).toBe(`${A.mark} model`);
  },
  "PATCH /appointments/:id": async () => {
    await notFoundInA("patch", `/appointments/${B.ids.appointment}`, { model: "changed" });
    const other = await ownService(`${A.mark} other`);
    const mine = await create(A, "/appointments", appointmentBody(A));
    const path = `/appointments/${mine}`;
    await onlyTheReference(
      "patch",
      path,
      { serviceId: other },
      { serviceId: B.ids.service },
      [400],
      200,
    );
    await onlyTheReference(
      "patch",
      path,
      { employeeId: A.ids.staff },
      { employeeId: B.ids.staff },
      [400],
      200,
    );
    // An edit id used in B is only an edit id here.
    const edited = await asA("patch", path, {
      model: `${A.mark} again`,
      clientId: B.clientIds.appointmentEdit,
    });
    expect(edited.status, edited.text).toBe(200);
    expect(edited.body.model).toBe(`${A.mark} again`);
  },
  "POST /appointments/:id/cancel": async () => {
    await notFoundInA("post", `/appointments/${B.ids.appointment}/cancel`);
    const mine = await create(A, "/appointments", appointmentBody(A));
    expect((await asA("post", `/appointments/${mine}/cancel`)).status).toBe(200);
  },
  "GET /services": () => listing("/services", A.mark),
  "POST /services": async () => {
    const before = await counts(B.db);
    const res = await asA("post", "/services", { name: `${A.mark} new`, price: 100 });
    expect(res.status, res.text).toBe(201);
    expect(await counts(B.db)).toEqual(before);
  },
  "PATCH /services/:id": async () => {
    await notFoundInA("patch", `/services/${B.ids.service}`, { name: "changed" });
    expect((await asA("patch", `/services/${A.ids.service}`, { price: 5100 })).status).toBe(200);
  },
  "PUT /services/:id/recipe": async () => {
    const line = { mode: "direct", amount: 1 };
    await notFoundInA("put", `/services/${B.ids.service}/recipe`, {
      lines: [{ productId: A.ids.product, ...line }],
    });
    const path = `/services/${await ownService(`${A.mark} recipe`)}/recipe`;
    const withProduct = (productId: string) => ({ lines: [{ productId, ...line }] });
    await onlyTheReference(
      "put",
      path,
      withProduct(A.ids.product),
      withProduct(B.ids.product),
      [400],
      200,
    );
    const byType = (typeId: string) => ({
      lines: [{ productId: A.ids.product, mode: "vehicles", counts: { [typeId]: 1 } }],
    });
    await onlyTheReference(
      "put",
      path,
      byType(A.ids.vehicleType),
      byType(B.ids.vehicleType),
      [400],
      200,
    );
  },
  "GET /staff": () => listing("/staff", `${A.mark} staff`),
  "GET /products": () => listing("/products", A.mark),
  "POST /products": async () => {
    const before = await counts(B.db);
    const res = await asA("post", "/products", {
      name: `${A.mark} new`,
      unit: "ml",
      price: 100,
      quantity: 1,
    });
    expect(res.status, res.text).toBe(201);
    expect(await counts(B.db)).toEqual(before);
  },
  "PATCH /products/:id": async () => {
    await notFoundInA("patch", `/products/${B.ids.product}`, { price: 1 });
    expect((await asA("patch", `/products/${A.ids.product}`, { price: 1100 })).status).toBe(200);
  },
  "POST /products/:id/adjust": async () => {
    await notFoundInA("post", `/products/${B.ids.product}/adjust`, { delta: 1 });
    expect((await asA("post", `/products/${A.ids.product}/adjust`, { delta: 1 })).status).toBe(200);
  },
  "GET /vehicle-types": () => listing("/vehicle-types", A.mark),
  "POST /vehicle-types": async () => {
    const before = await counts(B.db);
    const res = await asA("post", "/vehicle-types", { name: `${A.mark} new`, weight: 2 });
    expect(res.status, res.text).toBe(201);
    expect(await counts(B.db)).toEqual(before);
  },
  "PATCH /vehicle-types/:id": async () => {
    await notFoundInA("patch", `/vehicle-types/${B.ids.vehicleType}`, { weight: 3 });
    expect(
      (await asA("patch", `/vehicle-types/${A.ids.vehicleType}`, { weight: 1.6 })).status,
    ).toBe(200);
  },
  "GET /customers": async () => {
    await listing("/customers", A.mark);
    const search = await asA("get", `/customers?q=${B.mark}`);
    expect(search.status).toBe(200);
    expect(search.body.customers).toEqual([]);
    await listing(`/customers?q=${A.mark}`, A.mark);
  },
  "POST /customers": async () => {
    const before = await counts(B.db);
    const plain = await asA("post", "/customers", { name: `${A.mark} new`, phone: A.phone });
    expect(plain.status, plain.text).toBe(201);
    expect(await counts(B.db)).toEqual(before);
    const reused = await asA("post", "/customers", {
      name: `${A.mark} reuse`,
      phone: A.phone,
      clientId: B.clientIds.customer,
    });
    expect(reused.status, reused.text).toBe(201);
    expect(reused.body.id).not.toBe(B.ids.customer);
    expect(reused.body.name).toBe(`${A.mark} reuse`);
  },
  "GET /customers/:id": async () => {
    await notFoundInA("get", `/customers/${B.ids.customer}`);
    await listing(`/customers/${A.ids.customer}`, A.mark);
  },
  "POST /customers/:id/vehicles": async () => {
    const vehicle = (typeId?: string): Body => ({
      plate: "ABC123",
      model: `${A.mark} model`,
      ...(typeId === undefined ? {} : { vehicleTypeId: typeId }),
    });
    await notFoundInA("post", `/customers/${B.ids.customer}/vehicles`, vehicle(A.ids.vehicleType));
    const path = `/customers/${A.ids.customer}/vehicles`;
    await onlyTheReference(
      "post",
      path,
      vehicle(A.ids.vehicleType),
      vehicle(B.ids.vehicleType),
      [400],
    );
    // Without a vehicle type the company's default one is used.
    const bare = await asA("post", path, vehicle());
    expect(bare.status, bare.text).toBe(201);
    const reused = await asA("post", path, {
      ...vehicle(A.ids.vehicleType),
      clientId: B.clientIds.vehicle,
    });
    expect(reused.status, reused.text).toBe(201);
    expect(reused.body.id).not.toBe(B.ids.vehicle);
  },
  "PATCH /customers/:id/vehicles/:vehicleId": async () => {
    const own = `/customers/${A.ids.customer}/vehicles/${A.ids.vehicle}`;
    await notFoundInA("patch", `/customers/${B.ids.customer}/vehicles/${B.ids.vehicle}`, {
      name: "x",
    });
    await notFoundInA("patch", `/customers/${A.ids.customer}/vehicles/${B.ids.vehicle}`, {
      name: "x",
    });
    await notFoundInA("patch", `/customers/${B.ids.customer}/vehicles/${A.ids.vehicle}`, {
      name: "x",
    });
    expect((await asA("patch", own, { name: `${A.mark} renamed` })).status).toBe(200);
  },
  "PUT /customers/:id/vehicles/:vehicleId/photos/:photoId": async () => {
    const put = async (customer: string, vehicle: string, photo: string) => {
      const path = `/customers/${customer}/vehicles/${vehicle}/photos/${photo}`;
      const before = await dump(B.db);
      const res = await request(app)
        .put(`/api${path}`)
        .set("Cookie", A.cookie)
        .set("Origin", ORIGIN)
        .set("Content-Type", "image/jpeg")
        .send(await jpeg());
      expect(await dump(B.db)).toBe(before);
      return res;
    };
    expect((await put(B.ids.customer, B.ids.vehicle, randomUUID())).status).toBe(404);
    expect((await put(A.ids.customer, B.ids.vehicle, randomUUID())).status).toBe(404);
    expect((await put(A.ids.customer, A.ids.vehicle, randomUUID())).status).toBe(201);
  },
  "GET /customers/:id/vehicles/:vehicleId/photos/:photoId": async () => {
    await notFoundInA(
      "get",
      `/customers/${B.ids.customer}/vehicles/${B.ids.vehicle}/photos/${B.ids.photo}`,
    );
    await notFoundInA(
      "get",
      `/customers/${A.ids.customer}/vehicles/${A.ids.vehicle}/photos/${B.ids.photo}`,
    );
    const own = await send(
      A,
      "get",
      `/customers/${A.ids.customer}/vehicles/${A.ids.vehicle}/photos/${A.ids.photo}`,
    );
    expect(own.status).toBe(200);
  },
  "DELETE /customers/:id/vehicles/:vehicleId/photos/:photoId": async () => {
    await notFoundInA(
      "delete",
      `/customers/${B.ids.customer}/vehicles/${B.ids.vehicle}/photos/${B.ids.photo}`,
    );
    await notFoundInA(
      "delete",
      `/customers/${A.ids.customer}/vehicles/${A.ids.vehicle}/photos/${B.ids.photo}`,
    );
    const mine = `/customers/${A.ids.customer}/vehicles/${A.ids.vehicle}/photos/${A.ids.photo}`;
    expect((await asA("delete", mine)).status).toBe(200);
  },
  "GET /sales": () => listing(`/sales?${RANGE}`, A.mark),
  "POST /sales": async () => {
    const own = () => saleBody(A);
    const foreign: [string, Body][] = [
      ["customer", { customerId: B.ids.customer }],
      ["vehicle", { vehicleId: B.ids.vehicle }],
      ["service", { lines: [{ kind: "service", refId: B.ids.service, quantity: 1 }] }],
      ["product", { lines: [{ kind: "product", refId: B.ids.product, quantity: 1 }] }],
    ];
    for (const [, over] of foreign) {
      await onlyTheReference("post", "/sales", own(), { ...own(), ...over }, [404]);
    }
    const reused = await asA("post", "/sales", { ...own(), clientId: B.clientIds.sale });
    expect(reused.status, reused.text).toBe(201);
    expect(reused.body.id).not.toBe(B.ids.sale);
    expect(reused.body.lines[0].name).toBe(`${A.mark} service`);
  },
  "GET /sales/:id": async () => {
    await notFoundInA("get", `/sales/${B.ids.sale}`);
    await listing(`/sales/${A.ids.sale}`, A.mark);
  },
  "POST /sales/:id/cancel": async () => {
    await notFoundInA("post", `/sales/${B.ids.sale}/cancel`);
    const mine = await create(A, "/sales", saleBody(A));
    expect((await asA("post", `/sales/${mine}/cancel`)).status).toBe(200);
  },
  "GET /projection": () => listing("/projection", `${A.mark} product`),
};

interface Layer {
  handle: { stack?: Layer[] };
  route?: { path: string; methods: Record<string, boolean> };
  match(path: string): unknown;
}

// Every `METHOD /prefix/path` behind the staff gate, read from the router itself. Express 5 keeps no
// mount path on a layer, so a mounted router is matched against the prefixes the table knows.
function mountedRoutes(router: Router, known: string[]): string[] {
  const [gate, ...mounted] = (router as unknown as { stack: Layer[] }).stack;
  expect(gate?.route ?? gate?.handle.stack, "first layer must be the staff gate").toBeUndefined();
  const found: string[] = [];
  const add = (prefix: string, layer: Layer) => {
    for (const method of Object.keys(layer.route?.methods ?? {})) {
      const path = layer.route?.path === "/" ? "" : layer.route?.path;
      found.push(`${method.toUpperCase()} ${prefix}${path}`);
    }
  };
  for (const layer of mounted) {
    if (layer.route) {
      add("", layer);
      continue;
    }
    const inner = layer.handle.stack;
    if (inner === undefined)
      throw new Error("A layer behind the gate is neither route nor router.");
    const prefixes = known.filter((prefix) => layer.match(prefix) !== false);
    if (prefixes.length !== 1) {
      throw new Error(`A mounted router matches ${prefixes.length} known prefixes: ${prefixes}`);
    }
    for (const sub of inner) {
      if (sub.route === undefined)
        throw new Error(`Router ${prefixes[0]} holds a non-route layer.`);
      add(prefixes[0] ?? "", sub);
    }
  }
  return found;
}

beforeAll(async () => {
  const started = await startTestDb();
  ({ control, stop } = started);
  const dbA = started.db;
  const dbB = control.client.db(`${dbA.databaseName}_b`);
  app = createApp({
    control,
    now: () => T0,
    allowedOrigins: [ORIGIN],
    photos: fakePhotoStore(),
    mountProtected: (router) => {
      protectedRouter = router;
    },
  });
  alpha = await seed(MARK_A, dbA, PHONE_A);
  bravo = await seed(MARK_B, dbB, PHONE_B);
  controlCollections = await collectionsOf(control);
});
afterAll(async () => {
  await stop();
});

describe("isolation between two companies", () => {
  it("has a case for every operational route and a route for every case", () => {
    const known = [
      ...new Set(Object.keys(cases).map((key) => `/${key.split(" ")[1]?.split("/")[1]}`)),
    ];
    expect(mountedRoutes(protectedRouter, known).sort()).toEqual(Object.keys(cases).sort());
  });

  it("mounts nothing outside the staff gate except health, sign-in and the panel", () => {
    const routers = (app.router as unknown as { stack: Layer[] }).stack.filter(
      (layer) => layer.route !== undefined || layer.handle.stack !== undefined,
    );
    expect(routers).toHaveLength(1);
    const [health, auth, panel, gated, ...others] = routers[0]?.handle.stack ?? [];
    expect(health?.handle).toBe(healthRouter);
    expect(auth?.match("/auth")).not.toBe(false);
    expect(auth?.match("/other")).toBe(false);
    expect(panel?.match("/admin")).not.toBe(false);
    expect(panel?.match("/other")).toBe(false);
    // Inside the panel only sign-out and `/me` (which carries the gate itself) come before
    // its gate, a plain middleware that is neither a route nor a router.
    const [panelAuth, panelGate] = panel?.handle.stack ?? [];
    expect(panelAuth?.match("/auth")).not.toBe(false);
    expect(panelAuth?.match("/other")).toBe(false);
    expect(panelAuth?.handle.stack?.map((layer) => layer.route?.path)).toEqual([
      "/sign-out",
      "/me",
    ]);
    expect(panelGate).toBeDefined();
    expect(panelGate?.handle).not.toBe(notFound);
    expect(panelGate?.route ?? panelGate?.handle.stack).toBeUndefined();
    expect(panelGate?.match("/anything")).not.toBe(false);
    expect(gated?.handle).toBe(protectedRouter);
    expect(others).toEqual([]);
  });

  it.each(Object.keys(cases))("%s needs a session", async (route) => {
    const [method = "", path = ""] = route.split(" ");
    const url = `/api${path.replace(/:\w+/g, "0".repeat(24))}`;
    const res = await request(app)[method.toLowerCase() as Method](url).set("Origin", ORIGIN);
    expect(res.status, res.text).toBe(401);
  });

  describe("the first company acts", () => {
    beforeAll(() => act(alpha, bravo));
    it.each(Object.entries(cases))("%s", (_route, run) => run());
  });

  describe("the second company acts", () => {
    beforeAll(() => act(bravo, alpha));
    it.each(Object.entries(cases))("%s", (_route, run) => run());
  });

  it("leaves no data in a third place", async () => {
    const { databases } = await control.client
      .db("admin")
      .admin()
      .listDatabases({ nameOnly: true });
    const own = databases.map((d) => d.name).filter((n) => n.startsWith(alpha.db.databaseName));
    expect(own.sort()).toEqual([control, alpha.db, bravo.db].map((db) => db.databaseName).sort());
    expect(await collectionsOf(control)).toEqual(controlCollections);
  });
});
