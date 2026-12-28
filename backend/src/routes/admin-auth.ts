import { Router } from "express";
import type { Access } from "../app.js";
import { sendError } from "../middleware/errors.js";
import { requireAdmin } from "../middleware/require-admin.js";
import {
  clearUnlessHeldBy,
  readSessionId,
  setSessionCookie,
} from "../middleware/session-cookie.js";
import { BUSY, withHashSlot } from "../services/hash-slots.js";
import { DUMMY_HASH, verifyPassword } from "../services/hash.js";
import { parseCredentials } from "../services/credentials.js";

// Same rules as staff sign-in, without a company.
export function createAdminAuthRouter(access: Access): Router {
  const { adminLockout, adminSessions, admins, endSessions } = access;
  const router = Router();

  router.post("/sign-in", async (req, res) => {
    const now: Date = res.locals.now;
    const credentials = parseCredentials(req.body);
    if (credentials === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Username and password are required.");
      return;
    }
    const { username, password } = credentials;
    const checked = await withHashSlot(async () => {
      if (!(await adminLockout.reserve(username, now))) return "LOCKED";
      const admin = await admins.findByUsername(username);
      const valid = await verifyPassword(password, admin?.passwordHash ?? DUMMY_HASH);
      return { admin, valid };
    });
    if (checked === BUSY) {
      sendError(res, 429, "TOO_MANY_REQUESTS", "Server is busy. Try again shortly.");
      return;
    }
    if (checked === "LOCKED") {
      sendError(res, 429, "LOCKED", "Too many failed attempts. Try again later.");
      return;
    }
    const { admin, valid } = checked;
    if (admin === null || !valid || admin.disabled) {
      sendError(res, 401, "INVALID_CREDENTIALS", "Incorrect username or password.");
      return;
    }
    await adminLockout.clear(username);
    await endSessions(readSessionId(req));
    // The version read with the hash, so a change that overlaps this sign-in outdates the session.
    const subject = { adminId: admin.id, authVersion: admin.authVersion };
    const { id } = await adminSessions.create(subject, now);
    setSessionCookie(res, id);
    res.json({ user: { id: admin.id, displayName: admin.displayName } });
  });

  router.post("/sign-out", async (req, res) => {
    const id = readSessionId(req);
    if (id !== null) await adminSessions.destroy(id);
    await clearUnlessHeldBy(access.sessions, res, id);
    res.status(204).end();
  });

  router.get("/me", requireAdmin(access), (_req, res) => {
    res.json({ user: res.locals.admin });
  });

  return router;
}
