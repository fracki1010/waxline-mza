import type { Db } from "mongodb";
import { ensureIndexes } from "../indexes.js";
import { createAppointmentModel } from "../models/appointment.js";
import { createCustomerModel } from "../models/customer.js";
import { createProductModel } from "../models/product.js";
import { createSaleModel } from "../models/sale.js";
import { createServiceModel } from "../models/service.js";
import { createStaffModel } from "../models/staff.js";
import { createVehicleTypeModel } from "../models/vehicle-type.js";

// Everything a route may read or change, bound to one company's database.
export interface CompanyServices {
  staff: ReturnType<typeof createStaffModel>;
  appointments: ReturnType<typeof createAppointmentModel>;
  serviceCatalog: ReturnType<typeof createServiceModel>;
  products: ReturnType<typeof createProductModel>;
  customers: ReturnType<typeof createCustomerModel>;
  sales: ReturnType<typeof createSaleModel>;
  vehicleTypes: ReturnType<typeof createVehicleTypeModel>;
}

export interface FirstStaff {
  username: string;
  displayName: string;
  passwordHash: string;
}

export function createCompanyRegistry(dbOf: (name: string) => Db) {
  const ready = new Map<string, Promise<CompanyServices>>();

  async function open(name: string): Promise<CompanyServices> {
    const db = dbOf(name);
    // Without the unique indexes a duplicate username or a replayed write would be accepted.
    await ensureIndexes(db);
    return {
      staff: createStaffModel(db),
      appointments: createAppointmentModel(db),
      serviceCatalog: createServiceModel(db),
      products: createProductModel(db),
      customers: createCustomerModel(db),
      sales: createSaleModel(db),
      vehicleTypes: createVehicleTypeModel(db),
    };
  }

  return {
    // Prepares a new company's database. Not memoised: the attempt may still fail or be overtaken.
    async setUp(name: string, first: FirstStaff, now: Date): Promise<{ staffId: string }> {
      const { staff, vehicleTypes } = await open(name);
      const { id } = await staff.createStaff(first, now);
      await vehicleTypes.ensureDefault(id, now);
      return { staffId: id };
    },

    // Only for reading accounts from the panel. It skips the indexes, so that listing every company
    // does not check them all; a write needs `servicesFor`, or a repeated username could get in.
    staffOf: (name: string) => createStaffModel(dbOf(name)),

    servicesFor(name: string): Promise<CompanyServices> {
      const known = ready.get(name);
      if (known !== undefined) return known;
      const opening = open(name);
      ready.set(name, opening);
      // A failure is forgotten, so the next request tries again and no other company is affected.
      opening.catch(() => ready.delete(name));
      return opening;
    },
  };
}
