import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { ensureControlIndexes } from "../src/indexes.js";
import { createAdminModel } from "../src/models/admin.js";
import { DuplicateUsernameError } from "../src/models/staff.js";
import { startTestDb } from "./helpers.js";

const NOW = new Date("2026-01-01T00:00:00Z");
const input = { username: "duena", displayName: "Dueña", passwordHash: "hash-1" };

let db: Db;
let stop: () => Promise<void>;
let admins: ReturnType<typeof createAdminModel>;

beforeAll(async () => {
  ({ db, stop } = await startTestDb());
  await ensureControlIndexes(db);
  admins = createAdminModel(db);
});
afterAll(async () => {
  await stop();
});
beforeEach(async () => {
  await db.collection("admins").deleteMany({});
});

describe("super admin model", () => {
  it("finds a created account by any spelling of its username", async () => {
    const { id } = await admins.create({ ...input, username: " Duena " }, NOW);
    expect(await admins.findByUsername("DUENA")).toEqual({
      id,
      displayName: "Dueña",
      passwordHash: "hash-1",
      authVersion: 0,
      disabled: false,
    });
  });

  it("gives the session gate no password hash", async () => {
    const { id } = await admins.create(input, NOW);
    expect(await admins.findForGate(id)).toEqual({ id, displayName: "Dueña", authVersion: 0 });
    expect(await admins.findForGate("0".repeat(24))).toBeNull();
  });

  it("refuses a repeated username", async () => {
    await admins.create(input, NOW);
    await expect(admins.create({ ...input, username: "DUENA" }, NOW)).rejects.toBeInstanceOf(
      DuplicateUsernameError,
    );
  });

  it("is kept apart from staff accounts", async () => {
    await admins.create(input, NOW);
    expect(await db.collection("staff").countDocuments()).toBe(0);
  });
});
