import { Router } from "express";
import { sendError } from "../middleware/errors.js";
import { consumeRecipe, loadRecipeContext, projectRecipe } from "../services/recipe.js";
import { fromMilli, toMilli } from "../services/consumption.js";

// Read-only: stock now minus what the upcoming appointments will take. Nothing is lowered here.
function signed(milli: bigint): string {
  return milli < 0n ? `-${fromMilli(-milli)}` : fromMilli(milli);
}

export function createProjectionRouter(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const services = req.app.locals.services;
    const now = res.locals.now;
    const defaultType = await services.vehicleTypes.resolve(undefined, res.locals.staff.id, now);
    if (defaultType === null) {
      sendError(res, 500, "INTERNAL", "The default vehicle type is missing.");
      return;
    }
    const ctx = await loadRecipeContext(services);
    const serviceList = await services.serviceCatalog.list();
    const serviceById = new Map(serviceList.map((s) => [s._id.toHexString(), s]));

    const used = new Map<string, bigint>(); // product id → milli units taken by upcoming appointments
    let unprojectedAppointments = 0; // upcoming appointments whose consumption cannot be computed
    for (const appointment of await services.appointments.upcoming(now)) {
      const service = serviceById.get(appointment.serviceId.toHexString());
      if (!service) {
        unprojectedAppointments += 1;
        continue;
      }
      const typeId = (appointment.vehicleTypeId ?? defaultType).toHexString();
      const { items } = consumeRecipe(projectRecipe(service.recipe ?? [], typeId), ctx, 1);
      if (items === null) {
        unprojectedAppointments += 1;
        continue;
      }
      for (const item of items) {
        const key = item.productId.toHexString();
        used.set(key, (used.get(key) ?? 0n) + toMilli(item.amount));
      }
    }

    const products = await services.products.list();
    res.json({
      unprojectedAppointments,
      products: products.map((p) => {
        const id = p._id.toHexString();
        const current = toMilli(p.quantity.toString());
        return {
          id,
          name: p.name,
          unit: p.unit,
          currentQty: fromMilli(current),
          projectedQty: signed(current - (used.get(id) ?? 0n)),
        };
      }),
    });
  });

  return router;
}
