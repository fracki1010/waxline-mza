import { randomUUID } from "node:crypto";
import request, { type Response } from "supertest";
import { ObjectId, type Db } from "mongodb";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import { createAdminModel } from "../src/models/admin.js";
import { createPhotoStore } from "../src/services/photo-store.js";
import { createSessions } from "../src/services/sessions.js";
import { FAKE, startStandIn, type StandIn } from "./cloudinary-stand-in.js";
import { fakePhotoStore, jpeg, registerCompany, startTestDb } from "./helpers.js";

const ORIGIN = "https://app.example";
const T0 = new Date("2026-03-02T12:00:00Z");
const MB = 1_048_576;

let db: Db;
let control: Db;
let stop: () => Promise<void>;
let app: Express;
let photos: ReturnType<typeof fakePhotoStore>;
let ana: { cookie: string; companyId: string };
let bea: { cookie: string; companyId: string };
let dbB: Db;
let customerId: string;
let vehicleId: string;
let image: Buffer;

async function company(inDb: Db, username: string) {
  const { id: companyId } = await registerCompany(control, inDb, { usernames: [username] });
  const { insertedId } = await inDb
    .collection("staff")
    .insertOne({ username, displayName: username, passwordHash: "x", createdAt: T0 });
  const subject = { companyId, staffId: insertedId.toHexString(), authVersion: 0 };
  const cookie = `__session=${(await createSessions(control).create(subject, T0)).id}`;
  return { cookie, companyId };
}

const as = (who: { cookie: string } | null, method: "get" | "put" | "delete", path: string) => {
  const r = request(app)[method](`/api${path}`).set("Origin", ORIGIN);
  return who === null ? r : r.set("Cookie", who.cookie);
};
const photoPath = (photoId: string, vehicle = vehicleId, customer = customerId) =>
  `/customers/${customer}/vehicles/${vehicle}/photos/${photoId}`;
const put = (photoId: string, bytes: Buffer = image, who: { cookie: string } | null = ana) =>
  as(who, "put", photoPath(photoId)).set("Content-Type", "image/jpeg").send(bytes);
const keyOf = (photoId: string, company = ana.companyId, vehicle = vehicleId) =>
  `waxline/${company}/${vehicle}/${photoId}`;
const stored = async () =>
  ((await db.collection("vehicles").findOne({ _id: new ObjectId(vehicleId) }))?.photos ?? []) as {
    id: string;
  }[];

async function addVehicle(inDb: Db, who: { cookie: string }, plate = "AB123CD") {
  const customer = await request(app)
    .post("/api/customers")
    .set("Cookie", who.cookie)
    .set("Origin", ORIGIN)
    .send({ name: "María López", phone: "+54 11 5555-0001" });
  const vehicle = await request(app)
    .post(`/api/customers/${customer.body.id}/vehicles`)
    .set("Cookie", who.cookie)
    .set("Origin", ORIGIN)
    .send({ plate, name: "Fiat Cronos" });
  expect(vehicle.status).toBe(201);
  return { customerId: customer.body.id as string, vehicleId: vehicle.body.id as string };
}

beforeAll(async () => {
  const started = await startTestDb();
  ({ db, control, stop } = started);
  dbB = control.client.db(`${db.databaseName}_b`);
  photos = fakePhotoStore();
  app = createApp({ control, now: () => T0, allowedOrigins: [ORIGIN], photos });
  ana = await company(db, "ana");
  bea = await company(dbB, "bea");
  image = await jpeg();
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  for (const each of [db, dbB]) await each.collection("vehicles").deleteMany({});
  photos.objects.clear();
  photos.fault.put = photos.fault.get = photos.fault.remove = false;
  ({ customerId, vehicleId } = await addVehicle(db, ana));
});
afterEach(() => {
  vi.restoreAllMocks();
});

// Holds every put inside the store until `count` requests are in it, so they overlap for certain
// instead of by luck. A request that never arrives fails the test after 5 s rather than hanging it.
function overlapPuts(count: number) {
  const original = photos.put.bind(photos);
  let inside = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  vi.spyOn(photos, "put").mockImplementation(async (key, bytes) => {
    if (++inside === count) release();
    let timer!: NodeJS.Timeout;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`only ${inside} of ${count} puts overlapped`)),
        5000,
      );
    });
    await Promise.race([gate, late]).finally(() => clearTimeout(timer));
    return original(key, bytes);
  });
}

describe("adding a photo", () => {
  it("AC7: stores a clean copy under the company's key and returns the vehicle", async () => {
    const withGps = await sharp(image)
      .withExif({ IFD0: { Make: "FAKE-PHONE" }, IFD3: { GPSLatitudeRef: "S" } })
      .toBuffer();
    expect(withGps.includes("FAKE-PHONE")).toBe(true);
    const id = randomUUID();
    const res = await put(id, withGps);
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ id: vehicleId, photos: [{ id }] });
    expect([...photos.objects.keys()]).toEqual([keyOf(id)]);
    const keptBytes = photos.objects.get(keyOf(id))!;
    expect(keptBytes.includes("FAKE-PHONE")).toBe(false);
    expect((await sharp(keptBytes).metadata()).exif).toBeUndefined();
    expect(await stored()).toEqual([
      expect.objectContaining({ id, createdBy: expect.any(String) }),
    ]);
  });

  it("AC11: the same photo sent again is kept once, whatever the case of its id", async () => {
    const id = randomUUID();
    expect((await put(id)).status).toBe(201);
    const again = await put(id.toUpperCase());
    expect(again.status).toBe(200);
    expect(again.body.photos).toEqual([{ id }]);
    expect(photos.objects.size).toBe(1);
  });

  it("AC8: refuses a seventh photo and keeps six", async () => {
    for (let i = 0; i < 6; i++) expect((await put(randomUUID())).status).toBe(201);
    const res = await put(randomUUID());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PHOTO_LIMIT");
    expect(await stored()).toHaveLength(6);
    expect(photos.objects.size).toBe(6);
  });

  it("AC8: seven at the same time leave exactly six, in the document and in the store", async () => {
    overlapPuts(7);
    const results = await Promise.all(Array.from({ length: 7 }, () => put(randomUUID())));
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 201, 201, 409]);
    expect(await stored()).toHaveLength(6);
    expect(photos.objects.size).toBe(6);
    expect([...photos.objects.keys()].sort()).toEqual(
      (await stored()).map((p) => keyOf(p.id)).sort(),
    );
  });

  it("AC11: the same photo twice at the same time is one photo and stays in the store", async () => {
    const id = randomUUID();
    const results = await Promise.all([put(id), put(id), put(id)]);
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await stored()).toEqual([expect.objectContaining({ id })]);
    expect([...photos.objects.keys()]).toEqual([keyOf(id)]);
  });

  it("AC9: refuses what is not a photo, whatever it claims, and stores nothing", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
    const text = Buffer.from("not an image");
    const asJpeg = [text, svg, Buffer.alloc(MB), image.subarray(0, 50)];
    for (const bytes of asJpeg) {
      const res = await put(randomUUID(), bytes);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_PHOTO");
    }
    for (const type of ["image/png", "image/svg+xml", "text/plain", "application/json"]) {
      const res = await as(ana, "put", photoPath(randomUUID()))
        .set("Content-Type", type)
        .send(image);
      expect(res.status, type).toBe(400);
    }
    const noType = await as(ana, "put", photoPath(randomUUID())).send();
    expect(noType.status).toBe(400);
    expect(noType.body.error.code).toBe("INVALID_PHOTO");
    expect(photos.objects.size).toBe(0);
    expect(await stored()).toEqual([]);
  });

  it("refuses a body over 1 MB with 413, and takes one of exactly 1 MB to the check", async () => {
    const big = await put(randomUUID(), Buffer.alloc(MB + 1));
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect((await put(randomUUID(), Buffer.alloc(MB))).status).toBe(400);
  });

  it("answers 404 for a vehicle or customer that is not there, and a photo id that is not a UUID", async () => {
    const other = await addVehicle(db, ana, "ZZ999ZZ");
    const id = randomUUID();
    for (const path of [
      photoPath(id, new ObjectId().toHexString()),
      photoPath(id, "not-an-id"),
      photoPath(id, vehicleId, new ObjectId().toHexString()),
      // a photo under the wrong customer
      photoPath(id, vehicleId, other.customerId),
      photoPath("not-a-uuid"),
    ]) {
      const res = await as(ana, "put", path).set("Content-Type", "image/jpeg").send(image);
      expect(res.status, path).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
    expect(photos.objects.size).toBe(0);
  });

  it("works on a vehicle stored before the new fields existed", async () => {
    const { insertedId } = await db.collection("vehicles").insertOne({
      customerId: new ObjectId(customerId),
      plate: "OLD123",
      model: "Gol",
      createdBy: "x",
      createdAt: T0,
    });
    const old = insertedId.toHexString();
    const id = randomUUID();
    const res = await as(ana, "put", photoPath(id, old))
      .set("Content-Type", "image/jpeg")
      .send(image);
    expect(res.status, res.text).toBe(201);
    expect(res.body).toMatchObject({ plate: "OLD123", name: null, model: "Gol", photos: [{ id }] });
    expect((await as(ana, "get", photoPath(id, old))).status).toBe(200);
  });
});

describe("showing a photo", () => {
  it("AC12: serves the stored bytes as a JPEG that nothing may keep or sniff", async () => {
    const id = randomUUID();
    await put(id);
    const res = await as(ana, "get", photoPath(id)).responseType("blob");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual(photos.objects.get(keyOf(id)));
  });

  it("answers 404 for a photo the vehicle does not have, or that is gone from the store", async () => {
    const id = randomUUID();
    await put(id);
    expect((await as(ana, "get", photoPath(randomUUID()))).status).toBe(404);
    photos.objects.clear();
    const gone = await as(ana, "get", photoPath(id));
    expect(gone.status).toBe(404);
    expect(gone.body.error.code).toBe("NOT_FOUND");
  });

  it("answers 404 for the photo of another vehicle of the same customer", async () => {
    const id = randomUUID();
    await put(id);
    const second = await request(app)
      .post(`/api/customers/${customerId}/vehicles`)
      .set("Cookie", ana.cookie)
      .set("Origin", ORIGIN)
      .send({ plate: "CC333CC", name: "Gol" });
    expect((await as(ana, "get", photoPath(id, second.body.id))).status).toBe(404);
  });
});

describe("deleting a photo", () => {
  it("AC13: removes it from the vehicle and the store, and its address stops answering", async () => {
    const id = randomUUID();
    const keep = randomUUID();
    await put(id);
    await put(keep);
    const res = await as(ana, "delete", photoPath(id));
    expect(res.status).toBe(200);
    expect(res.body.photos).toEqual([{ id: keep }]);
    expect([...photos.objects.keys()]).toEqual([keyOf(keep)]);
    expect((await as(ana, "get", photoPath(id))).status).toBe(404);
    expect((await as(ana, "delete", photoPath(id))).status).toBe(404);
  });

  it("answers 404 when there is no such photo, vehicle or customer", async () => {
    const other = await addVehicle(db, ana, "ZZ999ZZ");
    const id = randomUUID();
    await put(id);
    for (const path of [
      photoPath(randomUUID()),
      photoPath(id, new ObjectId().toHexString()),
      photoPath(id, vehicleId, other.customerId),
      photoPath("not-a-uuid"),
    ]) {
      expect((await as(ana, "delete", path)).status, path).toBe(404);
    }
    expect(await stored()).toHaveLength(1);
    expect(photos.objects.size).toBe(1);
  });
});

describe("who may reach a photo", () => {
  let id: string;
  beforeEach(async () => {
    id = randomUUID();
    await put(id);
  });
  const calls = () => [
    () => as(bea, "get", photoPath(id)),
    () => as(bea, "delete", photoPath(id)),
    () => put(randomUUID(), image, bea),
  ];

  it("AC12: company B gets the answer it would get for a photo that does not exist", async () => {
    const bVehicle = await addVehicle(dbB, bea);
    const unknown = randomUUID();
    const asked = async (photo: string, vehicle: string, customer: string) =>
      (
        await Promise.all(
          (["get", "delete"] as const).map((m) => as(bea, m, photoPath(photo, vehicle, customer))),
        )
      ).map((r) => [r.status, r.body]);
    // B asking for A's photo by A's ids, and for a photo under its own vehicle that never existed.
    expect(await asked(id, vehicleId, customerId)).toEqual(
      await asked(unknown, bVehicle.vehicleId, bVehicle.customerId),
    );
    expect(await asked(id, bVehicle.vehicleId, bVehicle.customerId)).toEqual(
      await asked(unknown, bVehicle.vehicleId, bVehicle.customerId),
    );
    const put404 = await as(bea, "put", photoPath(randomUUID()))
      .set("Content-Type", "image/jpeg")
      .send(image);
    expect(put404.status).toBe(404);
    expect(await stored()).toEqual([expect.objectContaining({ id })]);
    expect(photos.objects.size).toBe(1);
  });

  it("refuses a signed-out person", async () => {
    for (const call of [
      () => as(null, "get", photoPath(id)),
      () => as(null, "delete", photoPath(id)),
      () => put(randomUUID(), image, null),
    ]) {
      const res = await call();
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    }
    expect(photos.objects.size).toBe(1);
  });

  it("refuses staff of a suspended company, and serves them again once active", async () => {
    const setStatus = (status: string) =>
      control
        .collection("companies")
        .updateOne(
          { $expr: { $eq: [{ $toString: "$_id" }, ana.companyId] } },
          { $set: { status } },
        );
    await setStatus("suspended");
    try {
      for (const call of [
        () => as(ana, "get", photoPath(id)),
        () => as(ana, "delete", photoPath(id)),
        () => put(randomUUID()),
      ]) {
        const res = await call();
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("COMPANY_SUSPENDED");
      }
      expect(photos.objects.size).toBe(1);
    } finally {
      await setStatus("active");
    }
    expect((await as(ana, "get", photoPath(id))).status).toBe(200);
  });

  it("refuses the super admin", async () => {
    const { id: adminId } = await createAdminModel(control).create(
      { username: "duena", displayName: "Dueña", passwordHash: "x" },
      T0,
    );
    const session = await createSessions(control, "adminSessions").create(
      { adminId, authVersion: 0 },
      T0,
    );
    const admin = { cookie: `__session=${session.id}` };
    for (const call of [
      () => as(admin, "get", photoPath(id)),
      () => as(admin, "delete", photoPath(id)),
      () => put(randomUUID(), image, admin),
    ]) {
      expect((await call()).status).toBe(401);
    }
    expect(photos.objects.size).toBe(1);
  });

  it("keeps company B's calls away from A's photo whatever they send", async () => {
    for (const call of calls()) expect((await call()).status).toBe(404);
    expect(photos.objects.size).toBe(1);
  });
});

describe("when the photo store fails or is missing", () => {
  const unavailable = (res: Response) => {
    expect(res.status, res.text).toBe(424);
    expect(res.body.error.code).toBe("PHOTOS_UNAVAILABLE");
  };

  it("AC18: a failed put answers 424 and leaves the vehicle without the photo", async () => {
    photos.fault.put = true;
    unavailable(await put(randomUUID()));
    expect(await stored()).toEqual([]);
  });

  it("AC18: a failed get answers 424", async () => {
    const id = randomUUID();
    await put(id);
    photos.fault.get = true;
    unavailable(await as(ana, "get", photoPath(id)));
  });

  it("AC13: a failed delete answers 424 and the photo stays on the vehicle and in the store", async () => {
    const id = randomUUID();
    await put(id);
    photos.fault.remove = true;
    unavailable(await as(ana, "delete", photoPath(id)));
    expect(await stored()).toEqual([expect.objectContaining({ id })]);
    expect(photos.objects.size).toBe(1);
  });

  it("AC18: the customer's page and the vehicle texts keep working", async () => {
    photos.fault.put = photos.fault.get = photos.fault.remove = true;
    const detail = await request(app)
      .get(`/api/customers/${customerId}`)
      .set("Cookie", ana.cookie)
      .set("Origin", ORIGIN);
    expect(detail.status).toBe(200);
    const edit = await request(app)
      .patch(`/api/customers/${customerId}/vehicles/${vehicleId}`)
      .set("Cookie", ana.cookie)
      .set("Origin", ORIGIN)
      .send({ name: "Fiat Cronos 2" });
    expect(edit.status).toBe(200);
  });

  it("answers 424 on every photo route when no store is configured, and the rest works", async () => {
    const bare = createApp({ control, now: () => T0, allowedOrigins: [ORIGIN] });
    const id = randomUUID();
    const send = (method: "get" | "put" | "delete") => {
      const call = request(bare)[method](`/api${photoPath(id)}`);
      return call.set("Cookie", ana.cookie).set("Origin", ORIGIN);
    };
    unavailable(await send("get"));
    unavailable(await send("delete"));
    unavailable(await send("put").set("Content-Type", "image/jpeg").send(image));
    const detail = await request(bare)
      .get(`/api/customers/${customerId}`)
      .set("Cookie", ana.cookie)
      .set("Origin", ORIGIN);
    expect(detail.status).toBe(200);
  });

  it("removes the stored copy of the request that lost the race for the last place", async () => {
    for (let i = 0; i < 5; i++) await put(randomUUID());
    // Both see five, both store; one wins the sixth place. The loser's own object must go.
    const [a, b] = [randomUUID(), randomUUID()];
    overlapPuts(2);
    const results = await Promise.all([put(a), put(b)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stored()).toHaveLength(6);
    expect(photos.objects.size).toBe(6);
  });
});

describe("through the real store against a local stand-in", () => {
  let standIn: StandIn;
  const log = () => [
    ...vi.mocked(console.log).mock.calls,
    ...vi.mocked(console.error).mock.calls,
    ...vi.mocked(console.warn).mock.calls,
    ...vi.mocked(console.info).mock.calls,
  ];
  const realApp = () =>
    createApp({
      control,
      now: () => T0,
      allowedOrigins: [ORIGIN],
      photos: createPhotoStore({ ...FAKE, cloud: FAKE.cloud, base: standIn.base }, () => T0),
    });

  beforeAll(async () => {
    standIn = await startStandIn(T0);
  });
  afterAll(async () => {
    await standIn.close();
  });
  beforeEach(() => {
    standIn.mode = "ok";
    standIn.objects.clear();
    standIn.seen.length = 0;
    for (const method of ["log", "error", "warn", "info"] as const) {
      vi.spyOn(console, method).mockImplementation(() => {});
    }
  });

  it("AC13, AC17: puts, shows and deletes a photo, and Cloudinary no longer has it", async () => {
    app = realApp();
    const id = randomUUID();
    expect((await put(id)).status).toBe(201);
    expect([...standIn.objects.keys()]).toEqual([keyOf(id)]);
    const shown = await as(ana, "get", photoPath(id)).responseType("blob");
    expect(shown.status).toBe(200);
    expect(shown.body).toEqual(standIn.objects.get(keyOf(id)));
    expect((await as(ana, "delete", photoPath(id))).status).toBe(200);
    expect(standIn.objects.size).toBe(0);
    expect(standIn.seen.map((s) => s.problem)).toEqual(["", "", ""]);
  });

  it("AC17: a failing Cloudinary shows nothing of it in any answer or log", async () => {
    app = realApp();
    const id = randomUUID();
    await put(id);
    standIn.mode = "fail";
    const answers = [
      await put(randomUUID()),
      await as(ana, "get", photoPath(id)),
      await as(ana, "delete", photoPath(id)),
    ];
    const shown = JSON.stringify([answers.map((r) => [r.status, r.text, r.headers]), log()]);
    expect(answers.map((r) => r.status)).toEqual([424, 424, 424]);
    for (const secret of [
      FAKE.key,
      FAKE.secret,
      standIn.base,
      "127.0.0.1",
      "waxline/",
      "cloudinary",
    ]) {
      expect(shown.toLowerCase()).not.toContain(secret.toLowerCase());
    }
  });

  it("AC17: no answer for a photo or a vehicle holds a Cloudinary address, key or public id", async () => {
    app = realApp();
    const id = randomUUID();
    const added = await put(id);
    const detail = await request(app)
      .get(`/api/customers/${customerId}`)
      .set("Cookie", ana.cookie)
      .set("Origin", ORIGIN);
    for (const text of [added.text, detail.text]) {
      for (const secret of [FAKE.key, FAKE.secret, standIn.base, "waxline/", "cloudinary"]) {
        expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
      }
    }
    expect(log()).toEqual([]);
  });
});
