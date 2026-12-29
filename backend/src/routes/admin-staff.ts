import { Router, type Response } from "express";
import { sendError } from "../middleware/errors.js";
import type { createAdminModel } from "../models/admin.js";
import type { ActivityAction, Outcome, createActivityModel } from "../models/activity.js";
import type { Company, createCompanyModel } from "../models/company.js";
import {
  DuplicateUsernameError,
  type StaffAccount,
  type createStaffModel,
} from "../models/staff.js";
import { parseNewStaff } from "../services/credentials.js";
import { BUSY, withHashSlot } from "../services/hash-slots.js";
import { hashPassword } from "../services/hash.js";
import { normalizeNewPassword } from "../services/password-input.js";

type StaffModel = ReturnType<typeof createStaffModel>;

const accountNotFound = (res: Response) =>
  sendError(res, 404, "NOT_FOUND", "Staff account not found.");

// Null when the server is busy, already answered.
async function hashOrBusy(res: Response, password: string): Promise<string | null> {
  const hash = await withHashSlot(() => hashPassword(password));
  if (hash !== BUSY) return hash;
  sendError(res, 429, "TOO_MANY_REQUESTS", "Server is busy. Try again shortly.");
  return null;
}

// Mounted under `/companies/:id/staff`. `staffFor` gives only the accounts of a company.
export function createAdminStaffRouter(deps: {
  admins: ReturnType<typeof createAdminModel>;
  companies: ReturnType<typeof createCompanyModel>;
  activity: ReturnType<typeof createActivityModel>;
  staffFor: (dbName: string) => Promise<StaffModel>;
}): Router {
  const { admins, companies, activity, staffFor } = deps;
  const router = Router({ mergeParams: true });

  // The company of the address with its accounts, or null when there is none, already answered.
  async function open(
    res: Response,
    params: object,
  ): Promise<{ company: Company; staff: StaffModel } | null> {
    // `mergeParams` brings the id of the parent address, which the types cannot know.
    const company = await companies.findById((params as { id: string }).id);
    if (company !== null) return { company, staff: await staffFor(company.dbName) };
    sendError(res, 404, "NOT_FOUND", "Company not found.");
    return null;
  }

  const record = <T>(
    res: Response,
    action: ActivityAction,
    company: Company,
    account: { id?: string; username: string },
    run: () => Promise<Outcome<T>>,
  ): Promise<T> => {
    const { admin, now } = res.locals;
    const { id, name } = company;
    return activity.record(
      { admin: { id: admin.id, name: admin.displayName }, action, company: { id, name }, account },
      now,
      run,
    );
  };

  router.post("/", async (req, res) => {
    const input = parseNewStaff(req.body);
    if (input === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Invalid account details.");
      return;
    }
    const opened = await open(res, req.params);
    if (opened === null) return;
    const { displayName, username, password } = input;
    // One sign-in form: a username is either a super admin's or a staff member's.
    if ((await admins.findByUsername(username)) !== null) {
      sendError(res, 409, "USERNAME_TAKEN", "That username is already in use.");
      return;
    }
    const passwordHash = await hashOrBusy(res, password);
    if (passwordHash === null) return;
    const id = await record<string | null>(
      res,
      "add-staff",
      opened.company,
      { username },
      async () => {
        // shortcut: the name stays with this company if the account cannot be created, until a retry; upgrade by releasing it on failure if that ever blocks anyone.
        if (!(await companies.reserveUsername(opened.company.id, username))) {
          return { done: false, result: null };
        }
        try {
          const created = await opened.staff.createStaff(
            { displayName, username, passwordHash },
            res.locals.now,
          );
          return { done: true, result: created.id, accountId: created.id };
        } catch (error) {
          if (error instanceof DuplicateUsernameError) return { done: false, result: null };
          throw error;
        }
      },
    );
    if (id === null) {
      sendError(res, 409, "USERNAME_TAKEN", "That username is already in use.");
      return;
    }
    res.status(201).json({ id, displayName, username, active: true } satisfies StaffAccount);
  });

  const setActive = (path: string, action: ActivityAction, active: boolean) =>
    router.post(`/:staffId/${path}`, async (req, res) => {
      const opened = await open(res, req.params);
      if (opened === null) return;
      const { company, staff } = opened;
      const account = await staff.findAccount(req.params.staffId);
      if (account === null) return accountNotFound(res);
      await record(res, action, company, account, async () => ({
        done: active
          ? await staff.enable(account.id)
          : await staff.disable(account.id, res.locals.now),
        result: null,
      }));
      // Unchanged means that it was already so.
      res.json({ ...account, active });
    });
  setActive("disable", "disable-staff", false);
  setActive("enable", "enable-staff", true);

  router.post("/:staffId/reset-password", async (req, res) => {
    const password = normalizeNewPassword((req.body as { password?: unknown } | null)?.password);
    if (password === null) {
      sendError(res, 400, "VALIDATION_ERROR", "Invalid password.");
      return;
    }
    const opened = await open(res, req.params);
    if (opened === null) return;
    const { company, staff } = opened;
    const account = await staff.findAccount(req.params.staffId);
    if (account === null) return accountNotFound(res);
    const passwordHash = await hashOrBusy(res, password);
    if (passwordHash === null) return;
    const changed = await record(res, "reset-password", company, account, async () => {
      const done = await staff.setPassword(account.id, passwordHash);
      return { done, result: done };
    });
    if (!changed) return accountNotFound(res);
    res.json(account);
  });

  return router;
}
