import type { Db } from "mongodb";
import { createAdminModel, ensureAdminIndexes } from "../models/admin.js";
import { DuplicateUsernameError } from "../models/staff.js";
import { hashPassword } from "../services/hash.js";
import { MIN_PASSWORD_LENGTH, normalizeNewPassword } from "../services/password-input.js";

export class InvalidPasswordError extends Error {
  constructor() {
    super(`Password must be at least ${MIN_PASSWORD_LENGTH} characters and at most 1024`);
    this.name = "InvalidPasswordError";
  }
}

export async function createAdmin(input: {
  control: Db;
  username: string;
  displayName: string;
  password: string;
  now: Date;
}): Promise<{ id: string }> {
  const password = normalizeNewPassword(input.password);
  if (password === null) throw new InvalidPasswordError();
  await ensureAdminIndexes(input.control);
  const passwordHash = await hashPassword(password);
  return createAdminModel(input.control).create(
    { username: input.username, displayName: input.displayName, passwordHash },
    input.now,
  );
}

export function parseArgs(args: string[]): { username: string; displayName: string } | null {
  const [username, displayName, ...rest] = args;
  if (username === undefined || displayName === undefined || rest.length > 0) return null;
  return { username, displayName };
}

export const exitCodeFor = (error: unknown): 0 | 1 => (error === undefined ? 0 : 1);

// Only our own fixed messages are echoed; driver errors can embed the connection string.
export function describeFailure(error: unknown): string {
  if (
    error instanceof DuplicateUsernameError ||
    error instanceof InvalidPasswordError ||
    error instanceof TypeError
  ) {
    return error.message;
  }
  return "Could not confirm the account was created. It is safe to run it again";
}
