import { MongoClient } from "mongodb";
import { controlDbNameOf } from "../config.js";
import { describeFailure, registerExistingDatabase } from "./register-company.js";

async function run(): Promise<void> {
  const [code, name, ...rest] = process.argv.slice(2);
  if (code === undefined || name === undefined || rest.length > 0) {
    throw new TypeError('Usage: npm run register-company -- <code> "<name>"');
  }
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw new TypeError("MONGODB_URI is required");
  const controlDbName = controlDbNameOf(process.env);

  const client = await MongoClient.connect(uri);
  try {
    // The database named in the URI, which is the one the release before companies uses.
    const { company, before, after } = await registerExistingDatabase({
      control: client.db(controlDbName),
      db: client.db(),
      code,
      name,
      now: new Date(),
    });
    console.log(`Registered "${company.name}" with code ${company.code}`);
    console.log(`Database ${company.dbName}, control database ${controlDbName}`);
    if (after === null) {
      console.log("The records could not be counted again; compare them by hand. Before:", before);
      return;
    }
    console.log("Records per collection, before -> after:");
    for (const key of Object.keys({ ...before, ...after })) {
      console.log(`  ${key}: ${before[key] ?? 0} -> ${after[key] ?? 0}`);
    }
  } finally {
    await client.close();
  }
}

try {
  await run();
} catch (error) {
  console.error(describeFailure(error));
  process.exitCode = 1;
}
