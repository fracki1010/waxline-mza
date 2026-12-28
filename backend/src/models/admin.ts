import type { Db } from "mongodb";
import { createStaffModel, ensureStaffIndexes } from "./staff.js";

const COLLECTION = "admins";

export const ensureAdminIndexes = (control: Db): Promise<void> =>
  ensureStaffIndexes(control, COLLECTION);

// Super admin accounts follow the same rules as staff accounts, in the control database.
export function createAdminModel(control: Db) {
  const { createStaff, findByUsername, findForGate } = createStaffModel(control, COLLECTION);
  return { create: createStaff, findByUsername, findForGate };
}
