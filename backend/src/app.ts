import express, { Router, type Express } from "express";
import type { Db } from "mongodb";
import { checkOrigin } from "./middleware/origin.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { requireAdmin } from "./middleware/require-admin.js";
import { requireStaff } from "./middleware/require-staff.js";
import { ADMIN_ATTEMPTS, ADMIN_SESSIONS } from "./indexes.js";
import { createAdminActivityRouter } from "./routes/admin-activity.js";
import { createAdminCompaniesRouter } from "./routes/admin-companies.js";
import { createAdminAuthRouter } from "./routes/admin-auth.js";
import { createAdminStaffRouter } from "./routes/admin-staff.js";
import { createVehicleTypesRouter } from "./routes/vehicle-types.js";
import { createAppointmentsRouter } from "./routes/appointments.js";
import { createAuthRouter } from "./routes/auth.js";
import { createCustomersRouter } from "./routes/customers.js";
import { createProductsRouter } from "./routes/products.js";
import { createProjectionRouter } from "./routes/projection.js";
import { createSalesRouter } from "./routes/sales.js";
import { createServicesRouter } from "./routes/services.js";
import { createStaffListRouter } from "./routes/staff.js";
import { healthRouter } from "./routes/health.js";
import { createCompanyCreation } from "./services/company-creation.js";
import { createCompanyRegistry, type CompanyServices } from "./services/company-registry.js";
import { createActivityModel } from "./models/activity.js";
import { createAdminModel } from "./models/admin.js";
import { createCompanyModel } from "./models/company.js";
import { createLockout } from "./services/lockout.js";
import type { PhotoStore } from "./services/photo-store.js";
import { createSessions } from "./services/sessions.js";

export interface AppDeps {
  // The control database. Company databases are reached only through it, by the registry.
  control: Db;
  now: () => Date;
  allowedOrigins: string[];
  // Where vehicle photos are kept. Without it the photo routes answer 424 and the rest works.
  photos?: PhotoStore;
  // Routes added here sit behind `requireStaff`; every API route outside sign-in/out and health must.
  mountProtected?: (router: Router) => void;
}

export type StaffSubject = { companyId: string; staffId: string; authVersion: number };
export type AdminSubject = { adminId: string; authVersion: number };

// Who may enter. Passed by closure to the gate and the auth routes, never kept in `app.locals`.
export interface Access {
  lockout: ReturnType<typeof createLockout>;
  sessions: ReturnType<typeof createSessions<StaffSubject>>;
  companies: ReturnType<typeof createCompanyModel>;
  servicesFor: (dbName: string) => Promise<CompanyServices>;
  adminLockout: ReturnType<typeof createLockout>;
  adminSessions: ReturnType<typeof createSessions<AdminSubject>>;
  admins: ReturnType<typeof createAdminModel>;
  // For sign-in: ends the session a cookie carries, of either kind. One browser, one identity.
  endSessions: (id: string | null) => Promise<void>;
}

declare module "express-serve-static-core" {
  interface Locals {
    // Set per request, bound to one company. Read it from `res.locals`, never from `app.locals`.
    services: CompanyServices;
    now: Date;
    staff: { id: string; displayName: string };
    company: { id: string; name: string };
    // Set only behind the super admin gate, which sets none of the company fields above.
    admin: { id: string; displayName: string };
  }
}

// Routes and services receive `control` and `now` from deps; never call `new Date()` directly.
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  // Lazy: a company database is opened on its first request, from a name read in the control database.
  const registry = createCompanyRegistry((name) => deps.control.client.db(name));
  const sessions = createSessions<StaffSubject>(deps.control);
  const adminSessions = createSessions<AdminSubject>(deps.control, ADMIN_SESSIONS);
  const access: Access = {
    lockout: createLockout(deps.control),
    sessions,
    companies: createCompanyModel(deps.control),
    servicesFor: registry.servicesFor,
    adminLockout: createLockout(deps.control, ADMIN_ATTEMPTS),
    adminSessions,
    admins: createAdminModel(deps.control),
    endSessions: async (id) => {
      if (id !== null) await Promise.all([sessions.destroy(id), adminSessions.destroy(id)]);
    },
  };
  app.use((_req, res, next) => {
    // One clock reading per request, shared by every service call.
    res.locals.now = deps.now();
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(checkOrigin(deps.allowedOrigins));
  app.use(express.json({ limit: "10kb" }));

  const api = Router();
  api.use(healthRouter);
  api.use("/auth", createAuthRouter(access));
  const admin = Router();
  admin.use("/auth", createAdminAuthRouter(access));
  admin.use(requireAdmin(access));
  const { companies } = access;
  const activity = createActivityModel(deps.control);
  const createCompany = createCompanyCreation({ companies, activity, setUp: registry.setUp });
  admin.use(
    "/companies",
    createAdminCompaniesRouter({
      admins: access.admins,
      companies,
      activity,
      createCompany,
      staffOf: registry.staffOf,
    }),
  );
  const staffFor = async (dbName: string) => (await registry.servicesFor(dbName)).staff;
  admin.use(
    "/companies/:id/staff",
    createAdminStaffRouter({ admins: access.admins, companies, activity, staffFor }),
  );
  admin.use("/activity", createAdminActivityRouter(activity));
  // Ends here: an unknown panel address must not fall through to the staff routes below.
  admin.use(notFound);
  api.use("/admin", admin);
  const protectedRoutes = Router();
  protectedRoutes.use(requireStaff(access));
  protectedRoutes.use("/appointments", createAppointmentsRouter());
  protectedRoutes.use("/services", createServicesRouter());
  protectedRoutes.use("/staff", createStaffListRouter());
  protectedRoutes.use("/products", createProductsRouter());
  protectedRoutes.use("/vehicle-types", createVehicleTypesRouter());
  protectedRoutes.use("/customers", createCustomersRouter(deps.photos));
  protectedRoutes.use("/sales", createSalesRouter());
  protectedRoutes.use("/projection", createProjectionRouter());
  deps.mountProtected?.(protectedRoutes);
  api.use(protectedRoutes);
  app.use("/api", api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
