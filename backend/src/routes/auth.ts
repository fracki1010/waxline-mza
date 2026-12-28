import { Router } from "express";
import type { Access } from "../app.js";
import { sendError } from "../middleware/errors.js";
import { requireStaff } from "../middleware/require-staff.js";
import {
  clearUnlessHeldBy,
  readSessionId,
  setSessionCookie,
} from "../middleware/session-cookie.js";
import { parseCredentials } from "../services/credentials.js";
import { BUSY, withHashSlot } from "../services/hash-slots.js";
import { DUMMY_HASH, verifyPassword } from "../services/hash.js";
import { normaliseUsername } from "../services/username.js";

// Only a missing or blank code is a validation error; a malformed one fails like a wrong password.
function parseStaffCredentials(body: unknown) {
  const credentials = parseCredentials(body);
  if (credentials === null) return null;
  const { companyCode } = body as Record<string, unknown>;
  if (typeof companyCode !== "string" || companyCode.trim().length === 0) return null;
  return { companyCode, ...credentials };
}

// JSON keeps the pair unambiguous whatever is typed; the cut bounds what a malformed code can store.
const attemptKey = (companyCode: string, username: string): string =>
  JSON.stringify([companyCode.trim().toLowerCase().slice(0, 64), normaliseUsername(username)]);

export function createAuthRouter(access: Access): Router {
  const { lockout, sessions, companies, servicesFor, endSessions } = access;
  const router = Router();

  router.post("/sign-in", async (req, res) => {
    const now: Date = res.locals.now;
    const credentials = parseStaffCredentials(req.body);
    if (credentials === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Company code, username and password are required.");
      return;
    }
    const { companyCode, username, password } = credentials;
    const key = attemptKey(companyCode, username);
    // The slot also covers the lock check, which bounds its race window.
    const checked = await withHashSlot(async () => {
      // Counts this attempt up front, so a failed guess is never counted a second time.
      if (!(await lockout.reserve(key, now))) return "LOCKED";
      const company = await companies.findByCode(companyCode);
      const member =
        company === null
          ? null
          : await (await servicesFor(company.dbName)).staff.findByUsername(username);
      // Unknown codes and usernames pay the same hashing cost against a dummy hash.
      const valid = await verifyPassword(password, member?.passwordHash ?? DUMMY_HASH);
      return { company, member, valid };
    });
    if (checked === BUSY) {
      sendError(res, 429, "TOO_MANY_REQUESTS", "Server is busy. Try again shortly.");
      return;
    }
    if (checked === "LOCKED") {
      sendError(res, 429, "LOCKED", "Too many failed attempts. Try again later.");
      return;
    }
    const { company, member, valid } = checked;
    if (company === null || member === null || !valid || member.disabled) {
      sendError(res, 401, "INVALID_CREDENTIALS", "Incorrect company code, username or password.");
      return;
    }
    await lockout.clear(key);
    // Said only to someone who proved the password, so it does not reveal which codes exist.
    if (company.status === "suspended") {
      sendError(res, 403, "COMPANY_SUSPENDED", "This company has been suspended.");
      return;
    }
    // A shared device: whoever was signed in, staff or super admin, must not outlive this sign-in.
    await endSessions(readSessionId(req));
    // The version read with the hash, so a reset that overlaps this sign-in makes the session outdated.
    const subject = { companyId: company.id, staffId: member.id, authVersion: member.authVersion };
    const { id } = await sessions.create(subject, now);
    setSessionCookie(res, id);
    res.json({
      user: { id: member.id, displayName: member.displayName },
      company: { id: company.id, name: company.name, code: company.code },
    });
  });

  router.post("/sign-out", async (req, res) => {
    const id = readSessionId(req);
    if (id !== null) await sessions.destroy(id);
    await clearUnlessHeldBy(access.adminSessions, res, id);
    res.status(204).end();
  });

  router.get("/me", requireStaff(access), (_req, res) => {
    res.json({ user: res.locals.staff, company: res.locals.company });
  });

  return router;
}
