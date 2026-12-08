import { useCallback, useState, type FormEvent } from "react";
import { ApiRefusal, refusalMessage } from "../../shared/apiRefusal";
import { Drawer } from "../../shared/Drawer";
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
  sale.lines.map((line) => `${line.name} × ${line.quantity}`).join(", ");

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
      <label>
        {messages.plateLabel}
        <input value={plate} onChange={(e) => setPlate(e.target.value)} required />
      </label>
      <label>
        {messages.modelLabel}
        <input value={model} onChange={(e) => setModel(e.target.value)} required />
      </label>
      <VehicleTypeSelect value={vehicleTypeId} onChange={setVehicleTypeId} />
      {error !== null && <p role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" disabled={add.isPending}>
          {messages.addVehicle}
        </button>
      </div>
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
    <section>
      <button type="button" onClick={onBack}>
        {messages.backToCustomers}
      </button>
      {detail.isPending && <p role="status">{messages.loading}</p>}
      {detail.isError && (
        <p role="alert">{notFound ? messages.customerNotFound : messages.genericError}</p>
      )}
      {data && (
        <>
          <h1 ref={heading} tabIndex={-1}>
            {data.customer.name}
          </h1>
          <p className="record-detail">{data.customer.phone}</p>

          <dl className="stats">
            <div className="stat">
              <dt>{messages.customerSalesCount}</dt>
              <dd>{data.stats.salesCount}</dd>
            </div>
            <div className="stat">
              <dt>{messages.customerSpent}</dt>
              <dd>{money(data.stats.spent)}</dd>
            </div>
            <div className="stat">
              <dt>{messages.customerLastVisit}</dt>
              <dd>{data.stats.lastVisit ? day(data.stats.lastVisit) : "—"}</dd>
            </div>
          </dl>

          <h2>{messages.vehiclesTitle}</h2>
          {data.customer.vehicles.length === 0 ? (
            <p className="record-detail">{messages.vehiclesEmpty}</p>
          ) : (
            <ul className="vehicles">
              {data.customer.vehicles.map((vehicle) => (
                <li key={vehicle.id} className="vehicle-row">
                  <span className="vehicle-plate">{vehicle.plate}</span>
                  <span className="vehicle-model">{vehicle.model}</span>
                  {typeName(vehicle.vehicleTypeId) && (
                    <span className="vehicle-chip">{typeName(vehicle.vehicleTypeId)}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setAddingVehicle(true)}>
            {messages.addVehicle}
          </button>
          <Drawer open={addingVehicle} title={messages.addVehicleTitle} onClose={closeVehicle}>
            <VehicleForm customerId={customerId} onDone={closeVehicle} />
          </Drawer>

          <h2>{messages.customerSalesTitle}</h2>
          {data.sales.length === 0 ? (
            <p className="record-detail">{messages.customerNoVisits}</p>
          ) : (
            <ul className="record-list">
              {data.sales.map((sale) => (
                <li
                  key={sale.id}
                  className={sale.status === "cancelled" ? "record record-cancelled" : "record"}
                >
                  <span className="record-title">
                    {dayTime(sale.createdAt)}
                    {sale.vehiclePlate && ` · ${sale.vehiclePlate}`}
                    {sale.status === "cancelled" && <span> ({messages.saleCancelled})</span>}
                  </span>
                  <span className="record-detail">{linesOf(sale)}</span>
                  <span className="record-price">{money(sale.total)}</span>
                </li>
              ))}
            </ul>
          )}

          <h2>{messages.customerAppointmentsTitle}</h2>
          {data.appointments.length === 0 ? (
            <p className="record-detail">{messages.customerNoAppointments}</p>
          ) : (
            <ul className="record-list">
              {data.appointments.map((appt) => (
                <li key={appt.id} className="record">
                  <span className="record-title">
                    {dayTime(appt.start)} · {appt.serviceName}
                  </span>
                  <span className="record-detail">
                    {appt.plate} {appt.model}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
