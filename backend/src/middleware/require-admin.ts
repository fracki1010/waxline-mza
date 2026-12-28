import type { RequestHandler } from "express";
import type { Access } from "../app.js";
import { sendError } from "./errors.js";
import { clearUnlessHeldBy, readSession, setSessionCookie } from "./session-cookie.js";

// Session -> super admin record. Never sets `res.locals.services`: the panel has no company data.
export const requireAdmin =
  (access: Access): RequestHandler =>
  async (req, res, next) => {
    const { id, present } = readSession(req);
    const session = id === null ? null : await access.adminSessions.resolve(id, res.locals.now);
    // The account may have been removed or disabled while its session is still live.
    const admin =
      session === null ? null : await access.admins.findForGate(session.subject.adminId);
    if (
      id === null ||
      session === null ||
      admin === null ||
      admin.authVersion !== session.subject.authVersion
    ) {
      if (present) await clearUnlessHeldBy(access.sessions, res, id);
      sendError(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
      return;
    }
    if (session.touched) setSessionCookie(res, id);
    res.locals.admin = { id: admin.id, displayName: admin.displayName };
    next();
  };
