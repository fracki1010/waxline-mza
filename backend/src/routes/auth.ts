import { Router } from "express";
import type { Access } from "../app.js";
import { sendError } from "../middleware/errors.js";
import { resolveAdmin } from "../middleware/require-admin.js";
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

export function createAuthRouter(access: Access): Router {
  const {
    lockout,
    adminLockout,
    sessions,
    adminSessions,
    admins,
    companies,
    servicesFor,
    endSessions,
  } = access;
  const router = Router();

  router.post("/sign-in", async (req, res) => {
    const now: Date = res.locals.now;
    const credentials = parseCredentials(req.body);
    if (credentials === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Username and password are required.");
      return;
    }
    const { username, password } = credentials;
    // Per username whatever the company, so nobody else is locked out by the guesses.
    const key = normaliseUsername(username);
    // The slot also covers the lock check, which bounds its race window.
    const checked = await withHashSlot(async () => {
      // A super admin's username is theirs alone: this attempt is theirs, and never falls back to staff.
      const admin = await admins.findByUsername(username);
      // Counts this attempt up front, so a failed guess is never counted a second time.
      if (!(await (admin === null ? lockout : adminLockout).reserve(key, now))) return "LOCKED";
      if (admin !== null) {
        return { admin, valid: await verifyPassword(password, admin.passwordHash) };
      }
      const company = await companies.findByUsername(username);
      const member =
        company === null
          ? null
          : await (await servicesFor(company.dbName)).staff.findByUsername(username);
      // Unknown usernames pay the same hashing cost against a dummy hash.
      const valid = await verifyPassword(password, member?.passwordHash ?? DUMMY_HASH);
      return { admin: null, company, member, valid };
    });
    if (checked === BUSY) {
      sendError(res, 429, "TOO_MANY_REQUESTS", "Server is busy. Try again shortly.");
      return;
    }
    if (checked === "LOCKED") {
      sendError(res, 429, "LOCKED", "Too many failed attempts. Try again later.");
      return;
    }
    if (checked.admin !== null) {
      const { admin, valid } = checked;
      if (!valid || admin.disabled) {
        sendError(res, 401, "INVALID_CREDENTIALS", "Incorrect username or password.");
        return;
      }
      await adminLockout.clear(key);
      await endSessions(readSessionId(req));
      // The version read with the hash, so a change that overlaps this sign-in outdates the session.
      const { id } = await adminSessions.create(
        { adminId: admin.id, authVersion: admin.authVersion },
        now,
      );
      setSessionCookie(res, id);
      res.json({ admin: { id: admin.id, displayName: admin.displayName } });
      return;
    }
    const { company, member, valid } = checked;
    if (company === null || member === null || !valid || member.disabled) {
      sendError(res, 401, "INVALID_CREDENTIALS", "Incorrect username or password.");
      return;
    }
    await lockout.clear(key);
    // Said only to someone who proved the password, so it does not reveal which usernames exist.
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
      company: { id: company.id, name: company.name },
    });
  });

  router.post("/sign-out", async (req, res) => {
    const id = readSessionId(req);
    if (id !== null) await sessions.destroy(id);
    await clearUnlessHeldBy(access.adminSessions, res, id);
    res.status(204).end();
  });

  // A super admin session answers here too, so the app can send them to the panel.
  router.get(
    "/me",
    async (req, res, next) => {
      const found = await resolveAdmin(access, req, res.locals.now);
      if (found === null) return next();
      if (found.touched) setSessionCookie(res, found.sessionId);
      res.json({ admin: found.admin });
    },
    requireStaff(access),
    (_req, res) => {
      res.json({ user: res.locals.staff, company: res.locals.company });
    },
  );

  return router;
}
