import { randomBytes } from "node:crypto";
import type { ActivityEntry, Outcome, createActivityModel } from "../models/activity.js";
import { DuplicateCompanyError, type Company, type createCompanyModel } from "../models/company.js";
import type { FirstStaff } from "./company-registry.js";

export interface NewCompanyRequest {
  requestId: string;
  name: string;
  staff: FirstStaff;
}

export type CreationResult =
  { created: boolean; company: Company } | "USERNAME_TAKEN" | "NAME_TAKEN" | "CREATION_FAILED";

const logFailure = (error: unknown): void =>
  // The class only: driver messages can carry the connection string.
  console.error("Company creation failed:", error instanceof Error ? error.name : typeof error);

// The company stays invisible until the last step, one conditional write. Every attempt uses a
// database of its own, so an attempt that failed or was overtaken cannot touch the winner's.
export function createCompanyCreation(deps: {
  companies: ReturnType<typeof createCompanyModel>;
  activity: ReturnType<typeof createActivityModel>;
  setUp: (dbName: string, staff: FirstStaff, now: Date) => Promise<{ staffId: string }>;
}) {
  const { companies, activity, setUp } = deps;

  async function attempt(request: NewCompanyRequest, now: Date): Promise<Outcome<CreationResult>> {
    // Another attempt of this same request may have finished first; then its company is the answer.
    const orElse = async (refusal: CreationResult): Promise<Outcome<CreationResult>> => {
      const company = await companies.findByRequestId(request.requestId);
      return { done: false, result: company === null ? refusal : { created: false, company } };
    };
    const { requestId, name, staff } = request;
    const dbName = `waxline_c_${randomBytes(12).toString("hex")}`;
    let id: string;
    let staffId: string;
    try {
      await companies.discardUnfinished({ requestId, name, username: staff.username });
      ({ id } = await companies.insert(
        { requestId, name, usernames: [staff.username], dbName, status: "provisioning" },
        now,
      ));
      ({ staffId } = await setUp(dbName, staff, now));
    } catch (error) {
      if (error instanceof DuplicateCompanyError) {
        // Held by a company that exists, or only by another creation still under way.
        if (error.field === "username" && (await companies.isTaken({ username: staff.username }))) {
          return orElse("USERNAME_TAKEN");
        }
        if (error.field === "name" && (await companies.isTaken({ name }))) {
          return orElse("NAME_TAKEN");
        }
        return orElse("CREATION_FAILED");
      }
      // Nothing was activated and nothing else will do it: certain that there is no new company.
      logFailure(error);
      return { done: false, result: "CREATION_FAILED" };
    }
    // Outside the catch: without an answer from this write nobody knows whether the company exists.
    const company = await companies.activate(id);
    if (company === null) return orElse("CREATION_FAILED");
    return {
      done: true,
      result: { created: true, company },
      companyId: company.id,
      accountId: staffId,
    };
  }

  // Safe to repeat with the same `requestId` after any answer: it ends in one company.
  return async function createCompany(
    request: NewCompanyRequest,
    admin: ActivityEntry["admin"],
    now: Date,
  ): Promise<CreationResult> {
    try {
      return await activity.record(
        {
          admin,
          action: "create-company",
          company: { name: request.name },
          account: { username: request.staff.username },
        },
        now,
        () => attempt(request, now),
      );
    } catch (error) {
      logFailure(error);
      return "CREATION_FAILED";
    }
  };
}
