import { Router } from "express";
import type { Access } from "../app.js";
import { requireAdmin } from "../middleware/require-admin.js";
import { clearUnlessHeldBy, readSessionId } from "../middleware/session-cookie.js";

// Signing in happens at `/api/auth/sign-in`, the one sign-in for everybody.
export function createAdminAuthRouter(access: Access): Router {
  const { adminSessions } = access;
  const router = Router();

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
