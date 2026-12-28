import { Router } from "express";

// Read-only list of staff members: active ones are offered for an appointment, all of them name one.
export function createStaffListRouter(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { staff } = res.locals.services;
    const members = await staff.list();
    res.json({
      staff: members.map(({ id, displayName, active }) => ({ id, displayName, active })),
    });
  });

  return router;
}
