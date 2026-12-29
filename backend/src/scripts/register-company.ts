import type { Db } from "mongodb";
import { ensureControlIndexes } from "../indexes.js";
import { DuplicateCompanyError, createCompanyModel, type Company } from "../models/company.js";

export type Counts = Record<string, number>;

async function countAll(db: Db): Promise<Counts> {
  const found = await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray();
  const names = found.map(({ name }) => name).filter((name) => !name.startsWith("system."));
  const counts: Counts = {};
  for (const name of names.sort()) counts[name] = await db.collection(name).countDocuments();
  return counts;
}

// Makes a database that already has data a company. It only reads that database: the single write
// goes to the control database, so the data stays where the previous release can still use it.
export async function registerExistingDatabase(input: {
  control: Db;
  db: Db;
  name: string;
  now: Date;
}): Promise<{ company: Company; before: Counts; after: Counts | null }> {
  const { control, db, name, now } = input;
  // Checked here too because the index build below would already write to it.
  if (db.databaseName.toLowerCase() === control.databaseName.toLowerCase()) {
    throw new TypeError(`"${db.databaseName}" is the control database, not a company`);
  }
  const before = await countAll(db);
  // MongoDB opens a mistyped name as an empty database instead of failing.
  if (!before.staff) throw new TypeError(`Database "${db.databaseName}" has no staff accounts`);

  await ensureControlIndexes(control);
  // Said before the insert, so that a repeat run is always refused for the same reason.
  if (await control.collection("companies").countDocuments({ dbName: db.databaseName })) {
    throw new DuplicateCompanyError("dbName");
  }
  // Its accounts stay where they are: only their usernames are copied, to find the company at sign-in.
  const usernames = (
    await db
      .collection("staff")
      .find({}, { projection: { username: 1 } })
      .toArray()
  ).map((s) => s.username as string);
  const company = await createCompanyModel(control).insert(
    { name, usernames, dbName: db.databaseName, status: "active" },
    now,
  );
  // The company is already registered here, so a failed count must not read as a failed registration.
  const after = await countAll(db).catch(() => null);
  return { company, before, after };
}

// Only our own fixed messages are echoed; driver errors can embed the connection string.
export function describeFailure(error: unknown): string {
  if (error instanceof DuplicateCompanyError) {
    if (error.field === "username") {
      return "Nothing changed: a username in this database already belongs to another company";
    }
    const field = error.field === "dbName" ? "database" : error.field;
    return `Nothing changed: a company with this ${field} is already registered`;
  }
  return error instanceof TypeError
    ? error.message
    : "Could not confirm the registration. It is safe to run it again";
}
