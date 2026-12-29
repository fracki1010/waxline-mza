import { useCallback, useState, type FormEvent } from "react";
import { ApiRefusal, refusalMessage } from "../../shared/apiRefusal";
import { Drawer, DrawerFoot } from "../../shared/Drawer";
import { FIELD, INPUT } from "../../shared/formClasses";
import { formatQuantity } from "../../shared/formatQuantity";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { VehicleTypeSelect } from "../vehicleTypes/VehicleTypeSelect";
import { useVehicleTypes } from "../vehicleTypes/vehicleTypes";
import { useAddVehicle, useCustomer, type CustomerSale } from "./customers";

const money = (pesos: number) => `$${pesos.toLocaleString("es-AR")}`;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });

const dayTime = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

// Summary of a sale: the services and products it covered, in the order they were sold.
const linesOf = (sale: CustomerSale) =>
  sale.lines.map((line) => `${line.name} × ${formatQuantity(line.quantity)}`).join(", ");

const CARD = "rounded-xl border border-outline-variant bg-surface-container-lowest";
const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-all duration-150";
const SECTION_TITLE = "font-headline-sm text-headline-sm text-on-surface";

function VehicleForm({ customerId, onDone }: { customerId: string; onDone: () => void }) {
  const [plate, setPlate] = useState("");
  const [model, setModel] = useState("");
  const [vehicleTypeId, setVehicleTypeId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useAddVehicle();

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate(
      { customerId, plate, model, vehicleTypeId: vehicleTypeId || undefined },
      { onSuccess: onDone, onError: (err) => setError(refusalMessage(err)) },
    );
  }

  return (
    <form className="form" onSubmit={submit} aria-label={messages.addVehicle}>
      <label className={FIELD}>
        {messages.plateLabel}
        <input
          className={INPUT}
          value={plate}
          onChange={(e) => setPlate(e.target.value)}
          required
        />
      </label>
      <label className={FIELD}>
        {messages.modelLabel}
        <input
          className={INPUT}
          value={model}
          onChange={(e) => setModel(e.target.value)}
          required
        />
      </label>
      <VehicleTypeSelect value={vehicleTypeId} onChange={setVehicleTypeId} />
      <DrawerFoot error={error}>
        <button type="submit" disabled={add.isPending}>
          {messages.addVehicle}
        </button>
      </DrawerFoot>
    </form>
  );
}

export function CustomerDetail({ customerId, onBack }: { customerId: string; onBack: () => void }) {
  const heading = useScreenFocus();
  const detail = useCustomer(customerId);
  const types = useVehicleTypes();
  const [addingVehicle, setAddingVehicle] = useState(false);
  const closeVehicle = useCallback(() => setAddingVehicle(false), []);
  const typeName = (id: string | null | undefined) => types.data?.find((t) => t.id === id)?.name;

  const data = detail.data;
  const notFound = detail.error instanceof ApiRefusal && detail.error.code === "NOT_FOUND";

  return (
    <section className="flex flex-col gap-space-lg py-space-sm">
      <button
        type="button"
        onClick={onBack}
        className={`-ml-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg pr-3 font-label-lg text-label-lg text-primary hover:bg-surface-container active:scale-95 ${FOCUS}`}
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
          arrow_back
        </span>
        {messages.backToCustomers}
      </button>
      {detail.isPending && <p role="status">{messages.loading}</p>}
      {detail.isError && (
        <p role="alert">{notFound ? messages.customerNotFound : messages.genericError}</p>
      )}
      {data && (
        <>
          <div className="flex flex-col">
            <h1
              ref={heading}
              tabIndex={-1}
              className="font-headline-md text-headline-md font-bold text-on-surface outline-none"
            >
              {data.customer.name}
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 font-body-md text-body-md text-on-surface-variant">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                call
              </span>
              {data.customer.phone}
            </p>
          </div>

          <dl className="grid grid-cols-3 gap-gutter">
            <div className={`flex flex-col justify-between p-3 ${CARD}`}>
              <dt className="font-label-sm text-label-sm text-on-surface-variant">
                {messages.customerSalesCount}
              </dt>
              <dd className="mt-1 font-title-md text-title-md font-bold text-on-surface">
                {data.stats.salesCount}
              </dd>
            </div>
            <div className={`flex flex-col justify-between p-3 ${CARD}`}>
              <dt className="font-label-sm text-label-sm text-on-surface-variant">
                {messages.customerSpent}
              </dt>
              <dd className="mt-1 font-title-md text-title-md font-bold text-on-surface">
                {money(data.stats.spent)}
              </dd>
            </div>
            <div className={`flex flex-col justify-between p-3 ${CARD}`}>
              <dt className="font-label-sm text-label-sm text-on-surface-variant">
                {messages.customerLastVisit}
              </dt>
              <dd className="mt-1 font-title-md text-title-md font-bold text-on-surface">
                {data.stats.lastVisit ? day(data.stats.lastVisit) : "—"}
              </dd>
            </div>
          </dl>

          <section aria-labelledby="customer-vehicles" className="flex flex-col gap-space-sm">
            <h2 id="customer-vehicles" className={SECTION_TITLE}>
              {messages.vehiclesTitle}
            </h2>
            {data.customer.vehicles.length === 0 ? (
              <p className="font-body-md text-body-md text-on-surface-variant">
                {messages.vehiclesEmpty}
              </p>
            ) : (
              <ul className="flex flex-col gap-space-sm">
                {data.customer.vehicles.map((vehicle) => (
                  <li
                    key={vehicle.id}
                    className={`flex items-center justify-between gap-space-sm p-space-md ${CARD}`}
                  >
                    <div className="min-w-0">
                      <p className="font-title-md text-title-md font-bold text-on-surface">
                        {vehicle.plate}
                      </p>
                      <p className="mt-0.5 font-body-sm text-body-sm text-on-surface-variant">
                        {vehicle.model}
                      </p>
                    </div>
                    {typeName(vehicle.vehicleTypeId) && (
                      <span className="inline-flex items-center rounded-full bg-surface-container px-2.5 py-1 font-label-sm text-label-sm text-on-surface-variant">
                        {typeName(vehicle.vehicleTypeId)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => setAddingVehicle(true)}
              className={`flex min-h-[44px] w-full items-center justify-center gap-space-sm rounded-xl border border-outline-variant bg-surface-container-lowest font-label-lg text-label-lg text-primary hover:bg-surface-container active:scale-95 ${FOCUS}`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                add
              </span>
              {messages.addVehicle}
            </button>
            <Drawer open={addingVehicle} title={messages.addVehicleTitle} onClose={closeVehicle}>
              <VehicleForm customerId={customerId} onDone={closeVehicle} />
            </Drawer>
          </section>

          <section aria-labelledby="customer-sales" className="flex flex-col gap-space-sm">
            <h2 id="customer-sales" className={SECTION_TITLE}>
              {messages.customerSalesTitle}
            </h2>
            {data.sales.length === 0 ? (
              <p className="font-body-md text-body-md text-on-surface-variant">
                {messages.customerNoVisits}
              </p>
            ) : (
              <ul className="flex flex-col gap-space-sm">
                {data.sales.map((sale) => {
                  const cancelled = sale.status === "cancelled";
                  return (
                    <li
                      key={sale.id}
                      className={`flex items-start justify-between gap-space-sm p-space-md ${CARD} ${
                        cancelled ? "bg-surface-container-low opacity-75" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-space-sm">
                          <p
                            className={`font-title-md text-title-md ${
                              cancelled ? "text-on-surface-variant" : "text-on-surface"
                            }`}
                          >
                            {dayTime(sale.createdAt)}
                            {sale.vehiclePlate && ` · ${sale.vehiclePlate}`}
                          </p>
                          {cancelled && (
                            <span className="inline-flex items-center rounded-full bg-error-container px-2 py-0.5 font-label-sm text-label-sm text-on-error-container">
                              {messages.saleCancelled}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
                          {linesOf(sale)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-title-md text-title-md ${
                          cancelled
                            ? "text-on-surface-variant line-through"
                            : "font-bold text-on-surface"
                        }`}
                      >
                        {money(sale.total)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="customer-appointments" className="flex flex-col gap-space-sm">
            <h2 id="customer-appointments" className={SECTION_TITLE}>
              {messages.customerAppointmentsTitle}
            </h2>
            {data.appointments.length === 0 ? (
              <p className="font-body-md text-body-md text-on-surface-variant">
                {messages.customerNoAppointments}
              </p>
            ) : (
              <ul className="flex flex-col gap-space-sm">
                {data.appointments.map((appt) => (
                  <li
                    key={appt.id}
                    className={`flex items-center justify-between gap-space-sm p-space-md ${CARD}`}
                  >
                    <div className="min-w-0">
                      <p className="font-title-md text-title-md text-on-surface">
                        {dayTime(appt.start)} · {appt.serviceName}
                      </p>
                      <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
                        {appt.plate} {appt.model}
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className="material-symbols-outlined shrink-0 text-[20px] text-primary"
                    >
                      event
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
