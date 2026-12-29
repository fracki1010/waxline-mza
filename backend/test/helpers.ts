import { randomBytes } from "node:crypto";
import type { Express } from "express";
import { MongoClient, type Db } from "mongodb";
import { createApp } from "../src/app.js";
import { ensureControlIndexes, ensureIndexes } from "../src/indexes.js";
import { createCompanyModel, type Company, type CompanyStatus } from "../src/models/company.js";
import { createSessions } from "../src/services/sessions.js";

const uri = process.env.MONGODB_TEST_URI ?? "mongodb://127.0.0.1:27018";

// For vi.waitFor: its default of 1 s fails under a busy machine.
export const WAIT = { timeout: 10_000 };

// `db` stands for one company's database; `control` is the control database of the same client.
export async function startTestDb(): Promise<{ db: Db; control: Db; stop(): Promise<void> }> {
  let client: MongoClient;
  try {
    client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 3000, maxPoolSize: 5 });
  } catch (cause) {
    throw new Error(
      `Test MongoDB is not reachable at ${uri}. Start it with: bash scripts/test-db.sh up`,
      {
        cause,
      },
    );
  }
  const db = client.db(`test_${randomBytes(6).toString("hex")}`);
  const control = client.db(`${db.databaseName}_ctl`);
  // Companies created through the panel get names of their own, so they are noted for the clean-up.
  const created = new Set<string>();
  const open = client.db.bind(client);
  client.db = (name, options) => {
    if (name?.startsWith("waxline_c_")) created.add(name);
    return open(name, options);
  };
  return {
    db,
    control,
    stop: async () => {
      // Every database of this test shares the prefix, however far its set-up got.
      const { databases } = await client
        .db("admin")
        .admin()
        .listDatabases({ nameOnly: true, filter: { name: new RegExp(`^${db.databaseName}`) } });
      for (const name of [...databases.map((d) => d.name), ...created])
        await client.db(name).dropDatabase();
      await client.close();
    },
  };
}

// Records `db` as a company of `control`, as the panel will. Its usernames are the accounts the
// database already has, unless given; a company must hold at least one.
export async function registerCompany(
  control: Db,
  db: Db,
  over: { usernames?: string[]; name?: string; status?: CompanyStatus; now?: Date } = {},
): Promise<Company> {
  await ensureControlIndexes(control);
  const {
    name = `Company ${randomBytes(4).toString("hex")}`,
    status = "active",
    now = new Date(0),
  } = over;
  const existing = (await db.collection("staff").find().toArray()).map((s) => s.username as string);
  const usernames =
    over.usernames ?? (existing.length > 0 ? existing : [`owner-${db.databaseName}`]);
  return createCompanyModel(control).insert(
    { name, usernames, dbName: db.databaseName, status },
    now,
  );
}

// A fresh company with one signed-in staff member ("Ana") and the app on a fixed clock.
export async function signedInApp(options: { now: Date; origin: string }): Promise<{
  db: Db;
  control: Db;
  stop(): Promise<void>;
  app: Express;
  cookie: string;
  staffId: string;
  companyId: string;
}> {
  const { now, origin } = options;
  const { db, control, stop } = await startTestDb();
  await ensureIndexes(db);
  const company = await registerCompany(control, db, { usernames: ["ana"] });
  const { insertedId } = await db
    .collection("staff")
    .insertOne({ username: "ana", displayName: "Ana", passwordHash: "x", createdAt: now });
  const staffId = insertedId.toHexString();
  const subject = { companyId: company.id, staffId, authVersion: 0 };
  const cookie = `__session=${(await createSessions(control).create(subject, now)).id}`;
  const app = createApp({ control, now: () => now, allowedOrigins: [origin] });
  return { db, control, stop, app, cookie, staffId, companyId: company.id };
}
