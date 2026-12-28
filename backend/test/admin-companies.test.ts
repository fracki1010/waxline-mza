import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Collection, type Db } from "mongodb";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { ensureControlIndexes, ensureIndexes } from "../src/indexes.js";
import { createAdminModel } from "../src/models/admin.js";
import { createStaffModel } from "../src/models/staff.js";
import { createSessions } from "../src/services/sessions.js";
import { registerCompany, startTestDb } from "./helpers.js";

// In the future, so MongoDB never purges a session in the middle of a test.
const T0 = new Date("2099-03-01T12:00:00Z");
const UNKNOWN = "0".repeat(24);

let north: Db;
let south: Db;
let control: Db;
let stop: () => Promise<void>;
let app: Express;
let cookie: string;
let adminId: string;
let northId: string;
let southId: string;
let staffId: string;
let staffCookie: string;
let errors: string[];

type Method = "get" | "post" | "patch";
const call = (method: Method, path: string, body?: object, session: string | null = cookie) => {
  const r = request(app)[method](`/api/admin/companies${path}`);
  if (session !== null) void r.set("Cookie", session);
  return body === undefined ? r : r.send(body);
};
const stored = () => control.collection("companies").find().sort({ code: 1 }).toArray();
const activity = () => control.collection("activity").find().sort({ _id: 1 }).toArray();
const asStaff = () => request(app).get("/api/customers").set("Cookie", staffCookie);

// Makes every read of one company's staff fail, or never answer.
function breakStaffOf(db: Db, how: "fails" | "hangs" = "fails") {
  for (const method of ["find", "countDocuments"] as const) {
    const original = Collection.prototype[method] as (...args: unknown[]) => unknown;
    vi.spyOn(Collection.prototype, method).mockImplementation(function (
      this: Collection,
      ...args: unknown[]
    ) {
      if (this.dbName === db.databaseName) {
        if (how === "hangs") return new Promise(() => undefined);
        throw new Error("SECRET-URI down");
      }
      return original.apply(this, args);
    } as never);
  }
}

beforeAll(async () => {
  ({ db: north, control, stop } = await startTestDb());
  // Shares the prefix, so the clean-up finds it.
  south = control.client.db(`${north.databaseName}_s`);
  await Promise.all([ensureControlIndexes(control), ensureIndexes(north), ensureIndexes(south)]);
  adminId = (
    await createAdminModel(control).create(
      { username: "duena", displayName: "Dueña", passwordHash: "x" },
      T0,
    )
  ).id;
  const admins = createSessions(control, "adminSessions");
  cookie = `__session=${(await admins.create({ adminId, authVersion: 0 }, T0)).id}`;
  const people = createStaffModel(north);
  const add = (username: string, displayName: string) =>
    people.createStaff({ username, displayName, passwordHash: "SECRET-HASH" }, T0);
  staffId = (await add("ana", "Ana Paz")).id;
  await people.disable((await add("beto", "Beto Ruiz")).id, T0);
  await north.collection("customers").insertMany([{ name: "Uno" }, { name: "Dos" }]);
  app = createApp({ control, now: () => T0, allowedOrigins: [] });
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await Promise.all(
    ["companies", "activity", "staffSessions"].map((c) => control.collection(c).deleteMany({})),
  );
  // Registered against alphabetical order.
  southId = (await registerCompany(control, south, { code: "sur", name: "sur", now: T0 })).id;
  northId = (await registerCompany(control, north, { code: "norte", name: "Norte", now: T0 })).id;
  const subject = { companyId: northId, staffId, authVersion: 0 };
  staffCookie = `__session=${(await createSessions(control).create(subject, T0)).id}`;
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a.join(" ")));
});
afterEach(() => {
  vi.restoreAllMocks();
});

const northJson = () => ({
  id: northId,
  name: "Norte",
  code: "norte",
  status: "active",
  createdAt: T0.toISOString(),
});

describe("GET /api/admin/companies", () => {
  it("lists every finished company by name, with how many accounts it has", async () => {
    await control
      .collection("companies")
      .updateOne({ code: "sur" }, { $set: { status: "suspended" } });
    const unfinished = { code: "medio", name: "Medio", status: "provisioning" } as const;
    await registerCompany(control, control.client.db(`${north.databaseName}_m`), unfinished);
    const res = await call("get", "");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      companies: [
        { ...northJson(), staffCount: 2 },
        {
          id: southId,
          name: "sur",
          code: "sur",
          status: "suspended",
          createdAt: T0.toISOString(),
          staffCount: 0,
        },
      ],
    });
  });

  it("is an empty list when there are no companies", async () => {
    await control.collection("companies").deleteMany({});
    expect((await call("get", "")).body).toEqual({ companies: [] });
  });

  it("answers the rest of the list when one company's database fails", async () => {
    breakStaffOf(south);
    const res = await call("get", "");
    expect(res.status).toBe(200);
    expect(res.body.companies.map((c: { staffCount: unknown }) => c.staffCount)).toEqual([2, null]);
    expect(errors).toHaveLength(1);
    expect(errors.join() + res.text).not.toContain("SECRET");
  });
});

describe("a company whose database never answers", () => {
  it("does not hold up the list for long", async () => {
    breakStaffOf(south, "hangs");
    const res = await call("get", "");
    expect(res.status).toBe(200);
    expect(res.body.companies.map((c: { staffCount: unknown }) => c.staffCount)).toEqual([2, null]);
  });
});

describe("GET /api/admin/companies/:id", () => {
  it("answers the company and its accounts, without credentials", async () => {
    const res = await call("get", `/${northId}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...northJson(),
      staff: [
        { id: staffId, displayName: "Ana Paz", username: "ana", active: true },
        { id: expect.any(String), displayName: "Beto Ruiz", username: "beto", active: false },
      ],
    });
  });

  // It must stay possible to open it, because suspending it happens there.
  it("still answers the company when its database fails", async () => {
    breakStaffOf(north);
    const res = await call("get", `/${northId}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...northJson(), staff: null });
    expect(errors.join() + res.text).not.toContain("SECRET");
  });
});

describe("renaming", () => {
  const rename = (name: unknown, id = northId) => call("patch", `/${id}`, { name });

  it("changes the name and nothing else, and staff see it at their next request", async () => {
    const before = await stored();
    const res = await rename("  Norte Centro ");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...northJson(), name: "Norte Centro" });
    expect(await stored()).toEqual([
      { ...before[0], name: "Norte Centro", nameKey: "norte centro" },
      before[1],
    ]);
    const me = await request(app).get("/api/auth/me").set("Cookie", staffCookie);
    expect(me.body.company.name).toBe("Norte Centro");
  });

  // Each entry holds the name the company had, so the whole history of names can be read.
  it("records the name it had", async () => {
    await rename("Segundo");
    await rename("Tercero");
    expect(await activity()).toEqual(
      ["Norte", "Segundo"].map((name) => ({
        _id: expect.anything(),
        at: T0,
        admin: { id: adminId, name: "Dueña" },
        action: "rename-company",
        company: { id: northId, name },
        state: "done",
      })),
    );
  });

  it("accepts another spelling of its own name", async () => {
    expect((await rename("NORTE")).body.name).toBe("NORTE");
    expect(await activity()).toHaveLength(1);
  });

  it("changes nothing and records nothing when the name is the same", async () => {
    const res = await rename("Norte ");
    expect(res.status).toBe(200);
    expect(res.body).toEqual(northJson());
    expect(await activity()).toEqual([]);
  });

  it("refuses the name of another company, recording nothing", async () => {
    const before = await stored();
    const res = await rename(" SUR");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("NAME_TAKEN");
    expect(await stored()).toEqual(before);
    expect(await activity()).toEqual([]);
  });

  it("lets only one of two companies take the same new name at once", async () => {
    for (let round = 0; round < 5; round++) {
      await control.collection("activity").deleteMany({});
      const both = await Promise.all([northId, southId].map((id) => rename(`Nuevo ${round}`, id)));
      expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await activity()).toMatchObject([{ state: "done" }]);
    }
  });

  it("is not blocked by a creation that never finished", async () => {
    const unfinished = { code: "medio", name: "Medio", status: "provisioning" } as const;
    await registerCompany(control, control.client.db(`${north.databaseName}_m`), unfinished);
    expect((await rename("Medio")).status).toBe(200);
  });

  it.each([undefined, "", "  ", 7, "a".repeat(101), "\ud800", { $ne: "" }])(
    "refuses %j as a name",
    async (name) => {
      const res = await rename(name);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(await activity()).toEqual([]);
    },
  );

  it("leaves an unconfirmed entry when nobody knows whether it was renamed", async () => {
    const original = Collection.prototype.findOneAndUpdate;
    vi.spyOn(Collection.prototype, "findOneAndUpdate").mockImplementation(function (
      this: Collection,
      ...args: unknown[]
    ) {
      if (this.collectionName === "companies") return Promise.reject(new Error("lost"));
      return original.apply(this, args as never);
    } as never);
    expect((await rename("Otro")).status).toBe(500);
    expect(await activity()).toMatchObject([{ action: "rename-company", state: "pending" }]);
  });
});

describe("suspending and reactivating (AC7, AC8)", () => {
  it("refuses the next staff request, keeping the session, until it is reactivated", async () => {
    expect((await asStaff()).status).toBe(200);
    const counts = async () =>
      Promise.all(["customers", "staff"].map((c) => north.collection(c).countDocuments()));
    const before = await counts();

    const suspended = await call("post", `/${northId}/suspend`);
    expect(suspended.status).toBe(200);
    expect(suspended.body).toEqual({ ...northJson(), status: "suspended" });
    const refused = await asStaff();
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("COMPANY_SUSPENDED");

    const back = await call("post", `/${northId}/reactivate`);
    expect(back.body).toEqual(northJson());
    expect((await asStaff()).status).toBe(200);
    expect(await counts()).toEqual(before);
    expect((await activity()).map((e) => [e.action, e.company, e.state])).toEqual([
      ["suspend-company", { id: northId, name: "Norte" }, "done"],
      ["reactivate-company", { id: northId, name: "Norte" }, "done"],
    ]);
  });

  it.each(["suspend", "reactivate"])("repeating %s changes and records nothing", async (action) => {
    if (action === "reactivate") await call("post", `/${northId}/suspend`);
    await call("post", `/${northId}/${action}`);
    const [before, entries] = [await stored(), await activity()];
    const again = await call("post", `/${northId}/${action}`);
    expect(again.status).toBe(200);
    expect(again.body.status).toBe(action === "suspend" ? "suspended" : "active");
    expect(await stored()).toEqual(before);
    expect(await activity()).toEqual(entries);
  });

  it("records one entry when two suspend at once", async () => {
    const both = await Promise.all([1, 2].map(() => call("post", `/${northId}/suspend`)));
    expect(both.map((r) => r.body.status)).toEqual(["suspended", "suspended"]);
    expect(await activity()).toHaveLength(1);
  });

  it("touches only that company, and works with its database down", async () => {
    breakStaffOf(north);
    expect((await call("post", `/${northId}/suspend`)).status).toBe(200);
    expect((await stored()).map((c) => c.status)).toEqual(["suspended", "active"]);
  });
});

describe("every route on one company", () => {
  const routes: [Method, string, object?][] = [
    ["get", ""],
    ["patch", "", { name: "Otro" }],
    ["post", "/suspend"],
    ["post", "/reactivate"],
  ];

  it.each(routes)(
    "%s %s answers 404 for a company that is not there",
    async (method, path, body) => {
      const { id } = await registerCompany(control, control.client.db(`${north.databaseName}_m`), {
        code: "medio",
        status: "provisioning",
      });
      for (const target of [UNKNOWN, "junk", id]) {
        const res = await call(method, `/${target}${path}`, body);
        expect(res.status, target).toBe(404);
        expect(res.body.error.code).toBe("NOT_FOUND");
      }
      expect(await activity()).toEqual([]);
      expect((await stored()).find((c) => c.code === "medio")?.status).toBe("provisioning");
    },
  );

  it.each(routes)("%s %s needs a super admin session", async (method, path, body) => {
    const before = await stored();
    for (const session of [null, staffCookie]) {
      expect((await call(method, `/${northId}${path}`, body, session)).status).toBe(401);
    }
    expect(await stored()).toEqual(before);
  });
});
