import { useCallback, useState, type FormEvent } from "react";
import { refusalMessage } from "../../shared/apiRefusal";
import { Drawer, DrawerFoot } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import { initialsOf } from "../../shared/initials";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useVehicleTypes } from "../vehicleTypes/vehicleTypes";
import { CustomerDetail } from "./CustomerDetail";
import { useAddCustomer, useCustomers, vehicleName, type Customer } from "./customers";

const CARD =
  "flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm border-0";
const ACTION = "min-h-[44px] px-space-sm font-label-lg text-label-lg text-primary border-0";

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
      <div className="sheet-fields">
        <label>
          <span>{messages.customerNameLabel}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          <span>{messages.customerPhoneLabel}</span>
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </label>
      </div>
      <DrawerFoot error={error}>
        <button type="submit" disabled={add.isPending}>
          {messages.addCustomer}
        </button>
      </DrawerFoot>
    </form>
  );
}

// The shape of a customer card, built from the same classes as the real one.
function CustomersSkeleton() {
  return (
    <Skeleton>
      {times(3, () => (
        <div className={CARD}>
          <div className="flex min-w-0 items-center gap-space-sm">
            <Bar className="h-11 w-11 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col">
              <Bar text="text-title-md" className="w-1/2" />
              <Bar text="text-body-sm" className="w-1/3" />
            </div>
          </div>
          <div className="rounded-lg bg-surface-container-low px-space-sm py-space-xs">
            <Bar text="text-label-lg" className="w-3/4" />
          </div>
          <div className="flex min-h-[44px] items-center px-space-sm">
            <Bar text="text-label-lg" className="w-20" />
          </div>
        </div>
      ))}
    </Skeleton>
  );
}

function CustomerRow({ customer, onOpen }: { customer: Customer; onOpen: (id: string) => void }) {
  const types = useVehicleTypes();
  const typeName = (id: string | null | undefined) => types.data?.find((t) => t.id === id)?.name;
  return (
    <li className={CARD}>
      <div className="flex min-w-0 items-center gap-space-sm">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-fixed font-title-md text-title-md text-on-primary-fixed"
          aria-hidden="true"
        >
          {initialsOf(customer.name)}
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-title-md text-title-md text-on-surface">
            {customer.name}
          </span>
          <span className="font-body-sm text-body-sm text-on-surface-variant">
            {customer.phone}
          </span>
        </div>
      </div>
      {customer.vehicles.length === 0 ? (
        <span className="font-body-sm text-body-sm text-on-surface-variant">
          {messages.vehiclesEmpty}
        </span>
      ) : (
        <ul className="flex flex-col gap-space-xs">
          {customer.vehicles.map((vehicle) => (
            <li
              key={vehicle.id}
              className="flex flex-wrap items-center gap-space-xs rounded-lg bg-surface-container-low px-space-sm py-space-xs"
            >
              <span className="font-label-lg text-label-lg text-on-surface">{vehicle.plate}</span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">
                {vehicleName(vehicle)}
              </span>
              {vehicle.name && vehicle.model && (
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  {vehicle.model}
                </span>
              )}
              {typeName(vehicle.vehicleTypeId) && (
                <span className="rounded-full bg-secondary-fixed px-2 py-0.5 font-label-sm text-label-sm text-on-secondary-fixed">
                  {typeName(vehicle.vehicleTypeId)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-space-xs">
        <button
          type="button"
          className={ACTION}
          aria-label={`${messages.viewCustomer}: ${customer.name}`}
          onClick={() => onOpen(customer.id)}
        >
          {messages.viewCustomer}
        </button>
      </div>
    </li>
  );
}

export function CustomerList() {
  const heading = useScreenFocus();
  const [term, setTerm] = useState("");
  const customers = useCustomers(term);
  const [creating, setCreating] = useState(false);
  const closeCreating = useCallback(() => setCreating(false), []);
  const [openId, setOpenId] = useState<string | null>(null);

  if (openId !== null) {
    return <CustomerDetail customerId={openId} onBack={() => setOpenId(null)} />;
  }

  return (
    <section className="flex flex-col gap-space-md py-space-sm">
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-headline-md text-headline-md text-on-surface outline-none"
      >
        {messages.customersTitle}
      </h1>
      <label className="flex flex-col gap-space-xs font-label-md text-label-md text-on-surface-variant">
        {messages.customerSearchLabel}
        <input
          type="search"
          className="h-12 rounded-xl border-0 bg-surface-container-lowest px-space-md font-body-lg text-body-lg text-on-surface shadow-sm"
          value={term}
          placeholder={messages.customerSearchHint}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      <Fab label={messages.newCustomer} onClick={() => setCreating(true)} />
      <Drawer open={creating} title={messages.newCustomer} onClose={closeCreating}>
        <NewCustomerForm onDone={closeCreating} />
      </Drawer>
      {customers.isPending && <CustomersSkeleton />}
      {customers.isError && <p role="alert">{messages.genericError}</p>}
      {customers.data?.length === 0 && (
        <p className="font-body-md text-body-md text-on-surface-variant">
          {messages.customersEmpty}
        </p>
      )}
      <ul className="flex flex-col gap-space-sm">
        {customers.data?.map((customer) => (
          <CustomerRow key={customer.id} customer={customer} onOpen={setOpenId} />
        ))}
      </ul>
    </section>
  );
}
