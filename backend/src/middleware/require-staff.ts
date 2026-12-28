import type { RequestHandler } from "express";
import type { Access } from "../app.js";
import { sendError } from "./errors.js";
import { clearUnlessHeldBy, readSession, setSessionCookie } from "./session-cookie.js";

// Session -> company -> staff record, in that order. Re-sends the cookie whenever the session was
// touched, including on the 403 and 409 answers, because the session itself stays valid.
export const requireStaff =
  (access: Access): RequestHandler =>
  async (req, res, next) => {
    const { id, present } = readSession(req);
    const session = id === null ? null : await access.sessions.resolve(id, res.locals.now);
    const company =
      session === null ? null : await access.companies.findById(session.subject.companyId);
    const services = company === null ? null : await access.servicesFor(company.dbName);
    // The account may have been removed or disabled while its session is still live.
    const member =
      session === null || services === null
        ? null
        : await services.staff.findForGate(session.subject.staffId);
    if (
      id === null ||
      session === null ||
      company === null ||
      services === null ||
      member === null ||
      member.authVersion !== session.subject.authVersion
    ) {
      // Clear only a cookie that was actually sent, or a race could delete one just set.
      if (present) await clearUnlessHeldBy(access.adminSessions, res, id);
      sendError(res, 401, "UNAUTHENTICATED", "Sign in to continue.");
      return;
    }
    if (session.touched) setSessionCookie(res, id);
    if (company.status === "suspended") {
      sendError(res, 403, "COMPANY_SUSPENDED", "This company has been suspended.");
      return;
    }
    const claimed = req.get("X-Company-Id");
    if (claimed !== undefined && claimed !== company.id) {
      sendError(res, 409, "COMPANY_MISMATCH", "This session belongs to another company.");
      return;
    }
    res.locals.services = services;
    res.locals.staff = { id: member.id, displayName: member.displayName };
    res.locals.company = { id: company.id, name: company.name, code: company.code };
    next();
  };
