import { useCallback, useState, type ReactNode } from "react";
import { ApiRefusal } from "../../shared/apiRefusal";
import { Drawer } from "../../shared/Drawer";
import { formatQuantity } from "../../shared/formatQuantity";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useVehicleTypes } from "../vehicleTypes/vehicleTypes";
import { useCustomer, vehicleName, type CustomerSale } from "./customers";
import { VehicleEditor, VehicleForm } from "./VehicleForms";
import { PhotoGallery, PhotoImage, photoAltOf } from "./VehiclePhotos";
import { photoUrl } from "./photos";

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

// The page's own blocks (name, three figures, a vehicle, a sale), from the same classes as the real ones.
function CustomerDetailSkeleton() {
  const section = (card: ReactNode) => (
    <div className="flex flex-col gap-space-sm">
      <Bar text="text-headline-sm" className="my-[15px] w-1/3" />
      {card}
    </div>
  );
  return (
    <Skeleton className="flex flex-col gap-space-lg">
      <div className="flex flex-col">
        {/* The real h1 and p keep their legacy and browser margins. */}
        <div className="mb-5 mt-2 flex h-7 items-center">
          <Bar className="h-5 w-1/2 rounded" />
        </div>
        <Bar text="text-body-md" className="mb-3.5 mt-0.5 w-1/3" />
      </div>
      <div className="my-4 grid grid-cols-3 gap-gutter">
        {times(3, () => (
          <div className={`flex flex-col justify-between p-3 ${CARD}`}>
            <Bar text="text-label-sm" className="w-3/4" />
            <Bar text="text-title-md" className="mt-1 w-1/2" />
          </div>
        ))}
      </div>
      {section(
        <div className={`flex flex-col gap-space-sm p-space-md ${CARD}`}>
          <Bar text="text-title-md" className="my-4 w-3/5" />
          <Bar className="h-11 w-full rounded-xl" />
        </div>,
      )}
      {section(
        <div className={`flex items-start justify-between gap-space-sm p-space-md ${CARD}`}>
          <div className="min-w-0 flex-1">
            <Bar text="text-title-md" className="my-4 w-3/4" />
            <Bar text="text-body-sm" className="mb-[13px] mt-1 w-1/2" />
          </div>
          <Bar text="text-title-md" className="w-14 shrink-0" />
        </div>,
      )}
    </Skeleton>
  );
}

export function CustomerDetail({ customerId, onBack }: { customerId: string; onBack: () => void }) {
  const heading = useScreenFocus();
  const detail = useCustomer(customerId);
  const types = useVehicleTypes();
  const [addingVehicle, setAddingVehicle] = useState(false);
  const closeVehicle = useCallback(() => setAddingVehicle(false), []);
  const [editingId, setEditingId] = useState<string | null>(null);
  const closeEditing = useCallback(() => setEditingId(null), []);
  const [viewing, setViewing] = useState<{ vehicleId: string; index: number } | null>(null);
  const closeViewing = useCallback(() => setViewing(null), []);
  const typeName = (id: string | null | undefined) => types.data?.find((t) => t.id === id)?.name;

  const data = detail.data;
  const vehicles = data?.customer.vehicles ?? [];
  const editing = vehicles.find((v) => v.id === editingId);
  const viewed = vehicles.find((v) => v.id === viewing?.vehicleId);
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
      {detail.isPending && <CustomerDetailSkeleton />}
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
                  <li key={vehicle.id} className={`flex flex-col gap-space-sm p-space-md ${CARD}`}>
                    <div className="flex items-start justify-between gap-space-sm">
                      <div className="min-w-0">
                        <p className="font-title-md text-title-md font-bold text-on-surface [overflow-wrap:anywhere]">
                          <span>{vehicle.plate}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{vehicleName(vehicle)}</span>
                        </p>
                        {vehicle.name && vehicle.model && (
                          <p className="mt-0.5 font-body-sm text-body-sm text-on-surface-variant [overflow-wrap:anywhere]">
                            {messages.modelLabel} {vehicle.model}
                          </p>
                        )}
                      </div>
                      {typeName(vehicle.vehicleTypeId) && (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-surface-container px-2.5 py-1 font-label-sm text-label-sm text-on-surface-variant">
                          {typeName(vehicle.vehicleTypeId)}
                        </span>
                      )}
                    </div>
                    {vehicle.description && (
                      <p className="m-0 whitespace-pre-line font-body-md text-body-md text-on-surface [overflow-wrap:anywhere]">
                        {vehicle.description}
                      </p>
                    )}
                    <PhotoGallery
                      customerId={customerId}
                      vehicle={vehicle}
                      onOpen={(index) => setViewing({ vehicleId: vehicle.id, index })}
                    />
                    <button
                      type="button"
                      aria-label={messages.editVehicleOf(vehicle.plate)}
                      onClick={() => setEditingId(vehicle.id)}
                      className={`flex min-h-[44px] w-full items-center justify-center rounded-xl border border-outline-variant bg-surface-container-lowest font-label-lg text-label-lg text-primary hover:bg-surface-container active:scale-95 ${FOCUS}`}
                    >
                      {messages.editVehicle}
                    </button>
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
            <Drawer
              open={editing !== undefined}
              title={messages.editVehicle}
              label={editing ? messages.editVehicleOf(editing.plate) : messages.editVehicle}
              onClose={closeEditing}
            >
              {editing && (
                <VehicleEditor customerId={customerId} vehicle={editing} onDone={closeEditing} />
              )}
            </Drawer>
            <Drawer
              open={viewed !== undefined}
              title={messages.photoEnlargedTitle(
                String((viewing?.index ?? 0) + 1),
                String(viewed?.photos?.length ?? 0),
              )}
              label={
                viewed
                  ? photoAltOf(viewed, (viewing?.index ?? 0) + 1, viewed.photos?.length ?? 0)
                  : ""
              }
              onClose={closeViewing}
            >
              {viewed && viewing && viewed.photos?.[viewing.index] && (
                <div className="photo-large">
                  <PhotoImage
                    src={photoUrl(customerId, viewed.id, viewed.photos[viewing.index]!.id)}
                    alt={photoAltOf(viewed, viewing.index + 1, viewed.photos.length)}
                  />
                </div>
              )}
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
