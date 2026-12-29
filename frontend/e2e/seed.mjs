// Local test data only: seeds the E2E databases (two companies and the control database).
// Values are throwaway test values, never production data.
import { createRequire } from "node:module";
import { env } from "node:process";

const require = createRequire(import.meta.url);
const backend = new URL("../../backend/", import.meta.url);
const { MongoClient, ObjectId, Decimal128 } = require(
  new URL("node_modules/mongodb", backend).pathname,
);
const { ensureControlIndexes, ensureIndexes } = await import(new URL("dist/indexes.js", backend));
const { hashPassword } = await import(new URL("dist/services/hash.js", backend));
const { createStaffModel } = await import(new URL("dist/models/staff.js", backend));
const { createAdminModel } = await import(new URL("dist/models/admin.js", backend));
const { createCompanyModel } = await import(new URL("dist/models/company.js", backend));

export const E2E = {
  username: "e2e-staff",
  otherUsername: "e2e-staff-dos",
  password: "e2e-password-123",
  displayName: "E2E Staff",
};

const uri = env.E2E_MONGO_URI ?? "mongodb://127.0.0.1:27018/waxline_e2e";
// This script drops databases, the company list included, so it refuses anything but a local e2e one.
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\/\w+_e2e$/.test(uri)) {
  throw new Error("E2E_MONGO_URI must be a local database whose name ends in _e2e");
}
const client = await MongoClient.connect(uri);
const db = client.db();
const otherDb = client.db(`${db.databaseName}_b`);
const control = client.db(`${db.databaseName}_control`);
// The databases of the companies the panel tests created in earlier runs. Real ones are named alike,
// so the username must be one of those the tests use.
const created = await control
  .collection("companies")
  .find({ dbName: /^waxline_c_[0-9a-f]{24}$/, usernames: /^(e2e|a11y)-[0-9a-f]{8}$/ })
  .toArray();
for (const { dbName } of created) await client.db(dbName).dropDatabase();
for (const each of [db, otherDb, control]) await each.dropDatabase();
await Promise.all([ensureIndexes(db), ensureIndexes(otherDb), ensureControlIndexes(control)]);

const now = new Date();
await createAdminModel(control).create(
  {
    username: "e2e-admin",
    displayName: "E2E Admin",
    passwordHash: await hashPassword(E2E.password),
  },
  now,
);
const companies = createCompanyModel(control);
await companies.insert(
  {
    name: "Lavadero Uno",
    usernames: [E2E.username, "e2e-ana"],
    dbName: db.databaseName,
    status: "active",
  },
  now,
);
await companies.insert(
  {
    name: "Lavadero Dos",
    usernames: [E2E.otherUsername],
    dbName: otherDb.databaseName,
    status: "active",
  },
  now,
);
const staff = createStaffModel(db);
await staff.createStaff(
  {
    username: E2E.username,
    displayName: E2E.displayName,
    passwordHash: await hashPassword(E2E.password),
  },
  now,
);
const ana = await staff.createStaff(
  {
    username: "e2e-ana",
    displayName: "Ana",
    passwordHash: await hashPassword("unused-password-1"),
  },
  now,
);
// One product with stock, so the product list, the projection and a recipe line can be exercised.
const shampoo = new ObjectId();
await db.collection("products").insertOne({
  _id: shampoo,
  name: "Shampoo",
  unit: "ml",
  price: 0,
  quantity: Decimal128.fromString("5000.000"),
  unitCost: 3,
  yieldAutos: null,
  active: true,
  createdBy: "seed",
  updatedBy: "seed",
  createdAt: now,
  updatedAt: now,
});

// A product with no yield: a per-vehicle recipe line on it cannot be computed, so upcoming jobs using it are left out of the projection.
const toallas = new ObjectId();
await db.collection("products").insertOne({
  _id: toallas,
  name: "Toallas de microfibra",
  unit: "unidad",
  price: 0,
  quantity: Decimal128.fromString("40.000"),
  unitCost: 500,
  yieldAutos: null,
  active: true,
  createdBy: "seed",
  updatedBy: "seed",
  createdAt: now,
  updatedAt: now,
});

// The default vehicle type, so a per-vehicle recipe line can name it.
const auto = new ObjectId();
await db.collection("vehicle_types").insertOne({
  _id: auto,
  name: "auto",
  weight: Decimal128.fromString("1.000"),
  active: true,
  createdBy: "seed",
  updatedBy: "seed",
  createdAt: now,
  updatedAt: now,
});

const services = db.collection("services");
const lavado = new ObjectId();
await services.insertMany([
  {
    _id: lavado,
    name: "Lavado completo",
    active: true,
    // A direct line shows a product name and amount; a per-vehicle line shows the vehicle counts.
    recipe: [
      { productId: shampoo, mode: "direct", amount: Decimal128.fromString("250.000") },
      { productId: toallas, mode: "vehicles", counts: { [auto.toHexString()]: 1 } },
    ],
    createdAt: now,
    updatedAt: now,
  },
  { _id: new ObjectId(), name: "Encerado", active: false, createdAt: now, updatedAt: now },
]);

// One existing appointment for Ana today, 10:00-11:00 local, so the overlap rule can be tested.
const day = new Date();
day.setHours(10, 0, 0, 0);
const end = new Date(day);
end.setHours(11);
await db.collection("appointments").insertOne({
  customerName: "Juan Pérez",
  customerPhone: "+54 11 5555-1234",
  plate: "AB123CD",
  model: "Gol",
  serviceId: lavado,
  employeeId: new ObjectId(ana.id),
  start: day,
  end,
  status: "active",
  createdBy: "seed",
  updatedBy: "seed",
  createdAt: now,
  updatedAt: now,
});

// One upcoming appointment for tomorrow 10:00 using Lavado completo, so the projection has a job to count.
const tomorrow = new Date(day);
tomorrow.setDate(tomorrow.getDate() + 1);
const tomorrowEnd = new Date(tomorrow);
tomorrowEnd.setHours(11);
await db.collection("appointments").insertOne({
  customerName: "María Gómez",
  customerPhone: "+54 11 5555-9876",
  plate: "AC456EF",
  model: "Corsa",
  serviceId: lavado,
  employeeId: new ObjectId(ana.id),
  start: tomorrow,
  end: tomorrowEnd,
  status: "active",
  createdBy: "seed",
  updatedBy: "seed",
  createdAt: now,
  updatedAt: now,
});

// The second company: its own username, the same password, another person, other data.
await createStaffModel(otherDb).createStaff(
  {
    username: E2E.otherUsername,
    displayName: "E2E Dos",
    passwordHash: await hashPassword(E2E.password),
  },
  now,
);
await otherDb.collection("products").insertOne({
  name: "Cera de Dos",
  unit: "lata",
  price: 0,
  quantity: Decimal128.fromString("3.000"),
  unitCost: 100,
  yieldAutos: null,
  active: true,
  createdBy: "seed",
  updatedBy: "seed",
  createdAt: now,
  updatedAt: now,
});

await client.close();
console.log("seeded", uri);
