import { isValidDisplayName, isValidUsername } from "../models/staff.js";
import { normalizeNewPassword, normalizePassword } from "./password-input.js";
import { normaliseUsername } from "./username.js";

const MAX_USERNAME = 64;

// The username and password of a sign-in body, or null when either cannot be one.
export function parseCredentials(body: unknown): { username: string; password: string } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { username, password } = body as Record<string, unknown>;
  if (typeof username !== "string" || typeof password !== "string") return null;
  const length = username.trim().length;
  if (length < 1 || length > MAX_USERNAME || !username.isWellFormed() || password.length === 0) {
    return null;
  }
  const normalised = normalizePassword(password);
  return normalised === null ? null : { username, password: normalised };
}

// The details of a staff account to create, ready to store, or null when any of them is invalid.
export function parseNewStaff(
  body: unknown,
): { displayName: string; username: string; password: string } | null {
  if (typeof body !== "object" || body === null) return null;
  const { displayName, username, password: typed } = body as Record<string, unknown>;
  const password = normalizeNewPassword(typed);
  if (password === null || !isValidDisplayName(displayName) || !isValidUsername(username)) {
    return null;
  }
  return { displayName: displayName.trim(), username: normaliseUsername(username), password };
}
