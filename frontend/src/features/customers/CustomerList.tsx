import { useCallback, useState, type FormEvent } from "react";
import { ApiRefusal } from "../../shared/apiRefusal";
import { Drawer } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import { initialsOf } from "../../shared/initials";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useAddCustomer, useAddVehicle, useCustomers, type Customer } from "./customers";
import { VehicleTypeSelect } from "../vehicleTypes/VehicleTypeSelect";
import { useVehicleTypes } from "../vehicleTypes/vehicleTypes";

function refusalMessage(err: unknown): string {
  return err instanceof ApiRefusal && err.code === "VALIDATION_ERROR"
    ? messages.validationError
    : messages.genericError;
}

function VehicleForm({ customerId }: { customerId: string }) {
  const [plate, setPlate] = useState("");
  const [model, setModel] = useState("");
  const [vehicleTypeId, setVehicleTypeId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useAddVehicle();

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate(
      { customerId, plate, model, vehicleTypeId: vehicleTypeId || undefined },
      {
        onSuccess: () => {
          setPlate("");
          setModel("");
          setError(null);
        },
        onError: (err) => setError(refusalMessage(err)),
      },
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

function CustomerRow({ customer }: { customer: Customer }) {
  const [adding, setAdding] = useState(false);
  const types = useVehicleTypes();
  const typeName = (id: string | null | undefined) => types.data?.find((t) => t.id === id)?.name;
  return (
    <li className="record customer-record">
      <div className="customer-head">
        <span className="avatar" aria-hidden="true">
          {initialsOf(customer.name)}
        </span>
        <div>
          <span className="record-title">{customer.name}</span>
          <span className="record-detail">{customer.phone}</span>
        </div>
      </div>
      {customer.vehicles.length === 0 ? (
        <span className="record-detail">{messages.vehiclesEmpty}</span>
      ) : (
        <ul className="vehicles">
          {customer.vehicles.map((vehicle) => (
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
      {adding ? (
        <VehicleForm customerId={customer.id} />
      ) : (
        <div className="record-actions">
          <button
            type="button"
            aria-label={`${messages.addVehicle}: ${customer.name}`}
            onClick={() => setAdding(true)}
          >
            {messages.addVehicle}
          </button>
        </div>
      )}
    </li>
  );
}

function NewCustomerForm({ onDone }: { onDone: () => void }) {
  const add = useAddCustomer();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate(
      { name, phone },
      { onSuccess: onDone, onError: (err) => setError(refusalMessage(err)) },
    );
  }

  return (
    <form className="form" onSubmit={submit} aria-label={messages.addCustomer}>
      <label>
        {messages.customerNameLabel}
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label>
        {messages.customerPhoneLabel}
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
      </label>
      {error !== null && <p role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" disabled={add.isPending}>
          {messages.addCustomer}
        </button>
      </div>
    </form>
  );
}

export function CustomerList() {
  const heading = useScreenFocus();
  const [term, setTerm] = useState("");
  const customers = useCustomers(term);
  const [creating, setCreating] = useState(false);
  const closeCreating = useCallback(() => setCreating(false), []);

  return (
    <section>
      <h1 ref={heading} tabIndex={-1}>
        {messages.customersTitle}
      </h1>
      <label>
        {messages.customerSearchLabel}
        <input
          type="search"
          value={term}
          placeholder={messages.customerSearchHint}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      <Fab label={messages.newCustomer} onClick={() => setCreating(true)} />
      <Drawer open={creating} title={messages.newCustomer} onClose={closeCreating}>
        <NewCustomerForm onDone={closeCreating} />
      </Drawer>
      {customers.isPending && <p role="status">{messages.loading}</p>}
      {customers.isError && <p role="alert">{messages.genericError}</p>}
      {customers.data?.length === 0 && <p>{messages.customersEmpty}</p>}
      <ul className="record-list">
        {customers.data?.map((customer) => (
          <CustomerRow key={customer.id} customer={customer} />
        ))}
      </ul>
    </section>
  );
}
