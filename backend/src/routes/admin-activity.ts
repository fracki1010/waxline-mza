import { Router } from "express";
import { sendError } from "../middleware/errors.js";
import type { createActivityModel } from "../models/activity.js";

export function createAdminActivityRouter(activity: ReturnType<typeof createActivityModel>) {
  const router = Router();

  router.get("/", async (req, res) => {
    const { before } = req.query;
    const page =
      before === undefined || typeof before === "string" ? await activity.list(before) : null;
    if (page === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Invalid page.");
      return;
    }
    res.json(page);
  });

  return router;
}
