import request, { type Response } from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BSON, type Db } from "mongodb";
import { Router, type Express } from "express";
import { createApp } from "../src/app.js";
import { ensureControlIndexes, ensureIndexes } from "../src/indexes.js";
import { createAdminModel } from "../src/models/admin.js";
import { hashPassword } from "../src/services/hash.js";
import { createSessions } from "../src/services/sessions.js";
import { registerCompany, startTestDb } from "./helpers.js";

// AC2, AC3 and AC4: who may call what. The routes are read from the running app, so a new one fails
// here until it has a line in one of the tables below. Sessions that are outdated, expired, or of a
// disabled account or suspended company belong to company-gate, sessions and admin-auth.test.ts.

// In the future, so MongoDB never purges a session in the middle of a test.
const T0 = new Date("2099-03-01T12:00:00Z");
const ORIGIN = "https://app.example";
const PASSWORD = "a good password";
// In every operational record, and in a staff field that the panel must not show.
const MARK = "OPERATIONAL-ONLY";

type Method = "get" | "post" | "patch" | "put" | "delete" | "head" | "options";
interface Layer {
  route?: { path: unknown; methods: Record<string, boolean> };
  handle: { stack?: Layer[] };
}
interface PanelCase {
  // Real ids and valid bodies: without the gate, each of these would work.
  body?: () => object;
  status: number;
  // Every field of the answer, no more and no fewer.
  fields: string[];
}

let control: Db;
let db: Db;
let stop: () => Promise<void>;
let app: Express;
let routes: string[];
let plain: string[];
let adminCookie: string;
let staffCookie: string;
let companyId: string;
let staffId: string;

const COMPANY = ["createdAt", "id", "name", "status"];
const ACCOUNT = ["active", "displayName", "id", "username"];
const under = (prefix: string, fields: string[]) => fields.map((field) => `${prefix}${field}`);
const newStaff = (username: string) => ({ displayName: "Nueva", username, password: PASSWORD });

const PANEL_PUBLIC = ["POST /admin/auth/sign-out"];
const STAFF_PUBLIC = ["GET /health", "POST /auth/sign-in", "POST /auth/sign-out"];
// Answers a visitor with 401 and a super admin with who they are, so the app can send them to the panel.
const STAFF_OR_ADMIN = "GET /auth/me";

// In this order: the last ones need what the first ones leave.
const PANEL: Record<string, PanelCase> = {
  "GET /admin/auth/me": { status: 200, fields: under("user.", ["displayName", "id"]) },
  "GET /admin/companies": {
    status: 200,
    fields: under("companies[].", [...COMPANY, "staffCount"]),
  },
  "GET /admin/companies/:id": {
    status: 200,
    fields: [...COMPANY, ...under("staff[].", ACCOUNT)],
  },
  "POST /admin/companies": {
    body: () => ({
      requestId: "11111111-1111-4111-8111-111111111111",
      name: "Otra",
      staff: newStaff("eva"),
    }),
    status: 201,
    fields: COMPANY,
  },
  "PATCH /admin/companies/:id": {
    body: () => ({ name: "Renombrada" }),
    status: 200,
    fields: COMPANY,
  },
  "POST /admin/companies/:id/suspend": { status: 200, fields: COMPANY },
  "POST /admin/companies/:id/reactivate": { status: 200, fields: COMPANY },
  "POST /admin/companies/:id/staff": {
    body: () => newStaff("leo"),
    status: 201,
    fields: ACCOUNT,
  },
  "POST /admin/companies/:id/staff/:staffId/disable": { status: 200, fields: ACCOUNT },
  "POST /admin/companies/:id/staff/:staffId/enable": { status: 200, fields: ACCOUNT },
  "POST /admin/companies/:id/staff/:staffId/reset-password": {
    body: () => ({ password: PASSWORD }),
    status: 200,
    fields: ACCOUNT,
  },
  "GET /admin/activity": {
    status: 200,
    fields: [
      "next:null",
      ...under("entries[].", [
        ...["account.id", "account.username", "action", "admin.id", "admin.name", "at"],
        ...["company.id", "company.name", "confirmed", "id"],
      ]),
    ],
  },
};

// Builds the app noting where each handler is mounted, which Express 5 does not keep. `plain` holds
// the address of every handler that is neither a route nor a router: what it answers is not visible.
function appWithRoutes(build: () => Express): { app: Express; routes: string[]; plain: string[] } {
  const mounts: { parent: unknown; path: unknown; child: unknown }[] = [];
  const proto = Router.prototype as unknown as { use: (...args: unknown[]) => unknown };
  const original = proto.use;
  const spy = vi.spyOn(proto, "use").mockImplementation(function (
    this: unknown,
    ...args: unknown[]
  ) {
    const path = typeof args[0] === "function" ? "/" : args[0];
    for (const child of args.flat()) mounts.push({ parent: this, path, child });
    return original.apply(this, args);
  });
  let built: Express;
  try {
    built = build();
  } finally {
    spy.mockRestore();
  }

  const found: string[] = [];
  const others: string[] = [];
  // Stops at anything it cannot read rather than miss a route: lists, patterns, repeated mounts.
  const readable = (path: unknown, where: string): string => {
    if (typeof path !== "string") throw new Error(`Unreadable address under "${where}".`);
    return path === "/" ? "" : path;
  };
  const walk = (router: { stack?: Layer[] }, prefix: string): void => {
    for (const layer of router.stack ?? []) {
      if (layer.route !== undefined) {
        const address = `${prefix}${readable(layer.route.path, prefix)}`;
        // Requests below go to /api, so a route elsewhere would be tested at the wrong address.
        if (!address.startsWith("/api/")) throw new Error(`"${address}" is outside /api.`);
        for (const method of Object.keys(layer.route.methods)) {
          found.push(`${method.toUpperCase()} ${address.slice("/api".length)}`);
        }
        continue;
      }
      const at = mounts.filter((m) => m.parent === router && m.child === layer.handle);
      if (at.length !== 1) throw new Error(`A handler under "${prefix}" has ${at.length} mounts.`);
      const address = `${prefix}${readable(at[0]?.path, prefix)}`;
      if (layer.handle.stack === undefined) others.push(address);
      else walk(layer.handle, address);
    }
  };
  walk(built.router as unknown as { stack: Layer[] }, "");
  return { app: built, routes: found, plain: others };
}

const call = (route: string, cookie: string | null, body?: object): Promise<Response> => {
  const [method = "", path = ""] = route.split(" ");
  const url = `/api${path.replace(":id", companyId).replace(":staffId", staffId)}`;
  expect(url).not.toContain(":");
  const r = request(app)[method.toLowerCase() as Method](url).set("Origin", ORIGIN);
  if (cookie !== null) void r.set("Cookie", cookie);
  return body === undefined ? r : r.send(body);
};

const everything = async (): Promise<string> => {
  const out: string[] = [];
  for (const each of [control, db]) {
    for (const collection of await each.collections()) {
      const docs = await collection.find().sort({ _id: 1 }).toArray();
      out.push(collection.namespace, BSON.EJSON.stringify(docs));
    }
  }
  return out.sort().join("\n");
};

async function expectRefused(
  route: string,
  cookie: string | null,
  body?: object,
): Promise<Response> {
  const before = await everything();
  const res = await call(route, cookie, body);
  expect(res.status, `${route}: ${res.text}`).toBe(401);
  expect(res.body).toEqual({ error: { code: "UNAUTHENTICATED", message: expect.any(String) } });
  expect(await everything()).toBe(before);
  return res;
}

// "a.b" for an object in a field and "a[].b" for each object of a list. Null and empty values say so,
// because they would hide that a field is missing or not expected.
function fieldsOf(value: unknown, path = ""): string[] {
  if (value === null) return [`${path}:null`];
  if (typeof value !== "object") return [path];
  if (Object.keys(value).length === 0) return [`${path}:empty`];
  if (Array.isArray(value)) return [...new Set(value.flatMap((v) => fieldsOf(v, `${path}[]`)))];
  return Object.entries(value).flatMap(([key, v]) => fieldsOf(v, path ? `${path}.${key}` : key));
}

beforeAll(async () => {
  ({ db, control, stop } = await startTestDb());
  await Promise.all([ensureControlIndexes(control), ensureIndexes(db)]);
  companyId = (await registerCompany(control, db, { usernames: ["ana"], now: T0 })).id;
  const passwordHash = await hashPassword(PASSWORD);
  const { insertedId } = await db
    .collection("staff")
    .insertOne({ username: "ana", displayName: "Ana", passwordHash, createdAt: T0, note: MARK });
  staffId = insertedId.toHexString();
  for (const name of ["customers", "products", "services", "sales", "appointments"]) {
    await db.collection(name).insertOne({ name: MARK, customerName: MARK });
  }
  const { id: adminId } = await createAdminModel(control).create(
    { username: "duena", displayName: "Dueña", passwordHash },
    T0,
  );
  const admins = createSessions(control, "adminSessions");
  adminCookie = `__session=${(await admins.create({ adminId, authVersion: 0 }, T0)).id}`;
  const subject = { companyId, staffId, authVersion: 0 };
  staffCookie = `__session=${(await createSessions(control).create(subject, T0)).id}`;
  ({ app, routes, plain } = appWithRoutes(() =>
    createApp({ control, now: () => T0, allowedOrigins: [ORIGIN] }),
  ));
});
afterAll(async () => {
  await stop();
});

const isPanel = (route: string) => / \/admin(\/|$)/.test(route);

describe("access matrix", () => {
  it("has a line for every panel route and a route for every line", () => {
    expect(routes.filter(isPanel).sort()).toEqual([...PANEL_PUBLIC, ...Object.keys(PANEL)].sort());
  });

  // Such a handler could answer without being a route. These are, for the whole app: the clock, the
  // origin check, the JSON reader and the two final answers; for the panel its gate and its final
  // answer; for the companies their gate.
  it("has no other handler that could answer by itself", () => {
    expect(plain.sort()).toEqual(["", "", "", "", "", "/api", "/api/admin", "/api/admin"]);
  });

  it("knows which staff routes need no session", () => {
    expect(routes).toEqual(expect.arrayContaining(STAFF_PUBLIC));
  });

  // First, while the data is as prepared: the super admin's turn below changes it.
  describe.each(Object.entries(PANEL))("%s", (route, { body }) => {
    it("refuses a visitor (AC4)", () => expectRefused(route, null, body?.()));

    it("refuses a made-up session", () =>
      expectRefused(route, `__session=${"A".repeat(43)}`, body?.()));

    it("refuses staff and leaves them signed in (AC2)", async () => {
      const res = await expectRefused(route, staffCookie, body?.());
      // Clearing the cookie here would sign them out of the app.
      expect(res.headers["set-cookie"]).toBeUndefined();
      expect((await call("GET /auth/me", staffCookie)).status).toBe(200);
    });
  });

  // Read from the app: a route added anywhere outside the gate fails here.
  it.each([
    ["a visitor", () => null],
    ["the super admin (AC3)", () => adminCookie],
  ])("refuses %s on every route of a company", async (_who, cookie) => {
    const gated = routes.filter(
      (r) => !isPanel(r) && !STAFF_PUBLIC.includes(r) && r !== STAFF_OR_ADMIN,
    );
    expect(gated).toContain("GET /customers");
    expect(gated).toContain("GET /sales/:id");
    for (const route of [
      "PATCH /customers/:id/vehicles/:vehicleId",
      ...["PUT", "GET", "DELETE"].map(
        (m) => `${m} /customers/:id/vehicles/:vehicleId/photos/:photoId`,
      ),
    ]) {
      expect(gated).toContain(route);
    }
    // Any id will do: the gate answers before the route looks at it.
    for (const route of gated) {
      const res = await expectRefused(route.replace(/:\w+/g, staffId), cookie());
      expect(res.headers["set-cookie"], route).toBeUndefined();
    }
    expect((await call("GET /admin/auth/me", adminCookie)).status).toBe(200);
  });

  it("answers a super admin at the staff /me with who they are, and refuses a visitor", async () => {
    expect(routes).toContain(STAFF_OR_ADMIN);
    await expectRefused(STAFF_OR_ADMIN, null);
    const res = await call(STAFF_OR_ADMIN, adminCookie);
    expect(res.status).toBe(200);
    expect(fieldsOf(res.body).sort()).toEqual(["admin.displayName", "admin.id"]);
  });

  // The panel has no sign-in of its own any more.
  it("has no sign-in at the panel", async () => {
    expect(routes).not.toContain("POST /admin/auth/sign-in");
    const body = { username: "duena", password: PASSWORD };
    expect((await call("POST /admin/auth/sign-in", null, body)).status).toBe(401);
    expect((await call("POST /admin/auth/sign-in", adminCookie, body)).status).toBe(404);
  });

  it.each([
    ["HEAD", "/admin/companies"],
    ["OPTIONS", "/admin/companies"],
    ["DELETE", "/admin/companies/:id"],
    ["GET", "/ADMIN/Companies/"],
    ["GET", "/admin%2Fcompanies"],
    ["GET", "/%61dmin/companies"],
    ["GET", "/admin"],
    ["GET", "/admin/customers"],
    ["HEAD", "/customers"],
    ["OPTIONS", "/customers"],
    ["GET", "/CUSTOMERS/"],
    ["GET", "/nothing-here"],
  ])("refuses whoever may not enter at %s %s", async (method, path) => {
    const panel = path.toLowerCase().startsWith("/admin");
    for (const cookie of [null, panel && !path.includes("%") ? staffCookie : adminCookie]) {
      const before = await everything();
      expect((await call(`${method} ${path}`, cookie)).status).toBe(401);
      expect(await everything()).toBe(before);
    }
  });

  // Also shows that the refusals above came from the gate and not from a bad request.
  describe("the super admin", () => {
    it.each(Object.entries(PANEL))("%s", async (route, { body, status, fields }) => {
      const res = await call(route, adminCookie, body?.());
      expect(res.status, res.text).toBe(status);
      expect([...new Set(fieldsOf(res.body))].sort()).toEqual([...fields].sort());
      expect(res.text).not.toContain(MARK);
      expect(res.text).not.toContain("$argon2");
      expect(res.text).not.toContain(db.databaseName);
    });

    it("finds nothing at an address the panel does not have", async () => {
      expect((await call("GET /admin/customers", adminCookie)).status).toBe(404);
    });
  });
});
