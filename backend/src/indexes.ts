import type { Db } from "mongodb";
import { ensureActivityIndexes } from "./models/activity.js";
import { ensureClientIdIndex } from "./models/client-id.js";
import { ensureAppointmentIndexes } from "./models/appointment.js";
import { ensureAdminIndexes } from "./models/admin.js";
import { ensureCompanyListIndexes } from "./models/company.js";
import { ensureStaffIndexes } from "./models/staff.js";
import { ensureLockoutIndexes } from "./services/lockout.js";
import { ensureSessionIndexes } from "./services/sessions.js";

export const ADMIN_SESSIONS = "adminSessions";
export const ADMIN_ATTEMPTS = "adminAttempts";

// Without the unique staff index a duplicate username would be silently accepted.
// Without the unique client id index a replayed offline write would create a second record.
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    ensureStaffIndexes(db),
    ensureAppointmentIndexes(db),
    ensureClientIdIndex(db.collection("appointments")),
    ensureClientIdIndex(db.collection("customers")),
    ensureClientIdIndex(db.collection("vehicles")),
    ensureClientIdIndex(db.collection("sales")),
  ]);
}

// The control database holds which companies exist and who may enter, never operational data.
export async function ensureControlIndexes(control: Db): Promise<void> {
  await Promise.all([
    ensureCompanyListIndexes(control),
    ensureAdminIndexes(control),
    ensureActivityIndexes(control),
    ensureSessionIndexes(control),
    ensureSessionIndexes(control, ADMIN_SESSIONS),
    ensureLockoutIndexes(control),
    ensureLockoutIndexes(control, ADMIN_ATTEMPTS),
  ]);
}
