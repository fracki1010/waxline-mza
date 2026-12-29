import { Router, type Response } from "express";
import { sendError } from "../middleware/errors.js";
import type { createAdminModel } from "../models/admin.js";
import type { ActivityAction, createActivityModel } from "../models/activity.js";
import { parseClientId } from "../models/client-id.js";
import {
  DuplicateCompanyError,
  normaliseCompanyName,
  type Company,
  type createCompanyModel,
} from "../models/company.js";
import type { createStaffModel } from "../models/staff.js";
import type { createCompanyCreation } from "../services/company-creation.js";
import { parseNewStaff } from "../services/credentials.js";
import { BUSY, withHashSlot } from "../services/hash-slots.js";
import { hashPassword } from "../services/hash.js";

const NAME_TAKEN = "Another company already uses this name.";
const USERNAME_TAKEN = "That username is already in use.";

// How long a company's database may take before the panel answers without it.
const STAFF_READ_MS = 3000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Never the database name: where a company's data lives is nobody's business outside the server.
const toJson = ({ id, name, status, createdAt }: Company) => ({
  id,
  name,
  status,
  createdAt,
});

function parseCreation(body: unknown) {
  if (!isRecord(body)) return null;
  const requestId = parseClientId(body.requestId);
  const name = normaliseCompanyName(body.name);
  const staff = parseNewStaff(body.staff);
  if (!requestId || name === null || staff === null) return null;
  return { requestId, name, ...staff };
}

export function createAdminCompaniesRouter(deps: {
  admins: ReturnType<typeof createAdminModel>;
  companies: ReturnType<typeof createCompanyModel>;
  activity: ReturnType<typeof createActivityModel>;
  createCompany: ReturnType<typeof createCompanyCreation>;
  staffOf: (dbName: string) => ReturnType<typeof createStaffModel>;
}): Router {
  const { admins, companies, activity, createCompany, staffOf } = deps;
  const router = Router();

  // Null when that company's database fails or takes too long, which must not hide the company or any other.
  async function readStaff<T>(
    company: Company,
    read: (staff: ReturnType<typeof createStaffModel>) => Promise<T>,
  ): Promise<T | null> {
    let timer: NodeJS.Timeout | undefined;
    const tooLong = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Too slow")), STAFF_READ_MS);
    });
    try {
      return await Promise.race([read(staffOf(company.dbName)), tooLong]);
    } catch (error) {
      // The class only: driver messages can carry the connection string.
      const kind = error instanceof Error ? error.name : typeof error;
      console.error(`Staff of company ${company.id} not available:`, kind);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Answers the company after `apply`, with one activity entry only if something changed.
  async function change(
    res: Response,
    id: string,
    action: ActivityAction,
    apply: (id: string) => Promise<Company | null>,
  ): Promise<void> {
    const company = await companies.findById(id);
    if (company === null) {
      sendError(res, 404, "NOT_FOUND", "Company not found.");
      return;
    }
    const { admin, now } = res.locals;
    const result = await activity.record<Company | "NAME_TAKEN" | null>(
      {
        admin: { id: admin.id, name: admin.displayName },
        action,
        // The name it had: a rename shows its new one in the list and in the next entry.
        company: { id: company.id, name: company.name },
      },
      now,
      async () => {
        try {
          const changed = await apply(company.id);
          return { done: changed !== null, result: changed };
        } catch (error) {
          if (error instanceof DuplicateCompanyError) return { done: false, result: "NAME_TAKEN" };
          throw error;
        }
      },
    );
    if (result === "NAME_TAKEN") {
      sendError(res, 409, result, NAME_TAKEN);
      return;
    }
    // Unchanged: read again, because another request may have just made this same change.
    res.json(toJson(result ?? (await companies.findById(company.id)) ?? company));
  }

  router.get("/", async (_req, res) => {
    const found = await companies.list();
    const counts = await Promise.all(found.map((c) => readStaff(c, (staff) => staff.count())));
    res.json({ companies: found.map((c, i) => ({ ...toJson(c), staffCount: counts[i] })) });
  });

  router.get("/:id", async (req, res) => {
    const company = await companies.findById(req.params.id);
    if (company === null) {
      sendError(res, 404, "NOT_FOUND", "Company not found.");
      return;
    }
    const staff = await readStaff(company, (accounts) => accounts.listAccounts());
    res.json({ ...toJson(company), staff });
  });

  router.patch("/:id", async (req, res) => {
    const name = normaliseCompanyName(isRecord(req.body) ? req.body.name : undefined);
    if (name === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Invalid company name.");
      return;
    }
    await change(res, req.params.id, "rename-company", (id) => companies.rename(id, name));
  });

  router.post("/:id/suspend", (req, res) =>
    change(res, req.params.id, "suspend-company", (id) => companies.setStatus(id, "suspended")),
  );

  router.post("/:id/reactivate", (req, res) =>
    change(res, req.params.id, "reactivate-company", (id) => companies.setStatus(id, "active")),
  );

  router.post("/", async (req, res) => {
    const input = parseCreation(req.body);
    if (input === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Invalid company or first account details.");
      return;
    }
    const { requestId, name, displayName, username, password } = input;
    const finished = await companies.findByRequestId(requestId);
    if (finished !== null) {
      res.json(toJson(finished));
      return;
    }
    // One sign-in form: a username is either a super admin's or a staff member's.
    if ((await admins.findByUsername(username)) !== null) {
      sendError(res, 409, "USERNAME_TAKEN", USERNAME_TAKEN);
      return;
    }
    const passwordHash = await withHashSlot(() => hashPassword(password));
    if (passwordHash === BUSY) {
      sendError(res, 429, "TOO_MANY_REQUESTS", "Server is busy. Try again shortly.");
      return;
    }
    const { id, displayName: adminName } = res.locals.admin;
    const result = await createCompany(
      { requestId, name, staff: { displayName, username, passwordHash } },
      { id, name: adminName },
      res.locals.now,
    );
    if (result === "USERNAME_TAKEN") {
      sendError(res, 409, result, USERNAME_TAKEN);
    } else if (result === "NAME_TAKEN") {
      sendError(res, 409, result, NAME_TAKEN);
    } else if (result === "CREATION_FAILED") {
      sendError(res, 500, result, "The company could not be created. It is safe to try again.");
    } else {
      res.status(result.created ? 201 : 200).json(toJson(result.company));
    }
  });

  return router;
}
