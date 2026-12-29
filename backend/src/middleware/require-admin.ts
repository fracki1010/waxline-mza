import type { Request, RequestHandler } from "express";
import type { Access } from "../app.js";
import { sendError } from "./errors.js";
import { clearUnlessHeldBy, readSession, setSessionCookie } from "./session-cookie.js";

// Session -> super admin record, or null. The one place that decides it, shared by the panel gate and
// the staff app's `/me`, so the two can never disagree about who is signed in.
export async function resolveAdmin(access: Access, req: Request, now: Date) {
  const { id } = readSession(req);
  const session = id === null ? null : await access.adminSessions.resolve(id, now);
  // The account may have been removed or disabled while its session is still live.
  const admin = session === null ? null : await access.admins.findForGate(session.subject.adminId);
  if (
    id === null ||
    session === null ||
    admin === null ||
    admin.authVersion !== session.subject.authVersion
  ) {
    return null;
  }
  return {
    sessionId: id,
    touched: session.touched,
    admin: { id: admin.id, displayName: admin.displayName },
  };
}

// Never sets `res.locals.services`: the panel has no company data.
export const requireAdmin =
  (access: Access): RequestHandler =>
  async (req, res, next) => {
    const found = await resolveAdmin(access, req, res.locals.now);
    if (found === null) {
      const { id, present } = readSession(req);
      if (present) await clearUnlessHeldBy(access.sessions, res, id);
      sendError(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
      return;
    }
    if (found.touched) setSessionCookie(res, found.sessionId);
    res.locals.admin = found.admin;
    next();
  };
