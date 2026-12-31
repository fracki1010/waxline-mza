import type { ReactNode, Ref } from "react";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { vehicleLabel, type Customer, type Vehicle } from "./customers";

// Finds a car by plate or customer. The results show only while something is typed.
export function CustomerSearch({
  term,
  onTerm,
  results,
  onPick,
  needsVehicle = false,
  action,
  inputRef,
  autoFocus,
}: {
  term: string;
  onTerm: (term: string) => void;
  results: { data?: Customer[]; isPending: boolean; isError: boolean };
  onPick: (customer: Customer, vehicle?: Vehicle) => void;
  needsVehicle?: boolean;
  action?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
}) {
  const found = results.data ?? [];
  return (
    <div className="grid gap-2">
      <div className="sheet-search">
        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
          search
        </span>
        <input
          ref={inputRef}
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          autoFocus={autoFocus}
          aria-label={messages.customerSearchLabel}
          placeholder={messages.customerSearchPlaceholder}
          value={term}
          onChange={(e) => onTerm(e.target.value)}
          // Enter searches; it must not send the form.
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        {action}
      </div>
      {term.trim() !== "" &&
        (found.length > 0 ? (
          <ul className="sheet-list">
            {found.flatMap((customer) =>
              customer.vehicles.length > 0
                ? customer.vehicles.map((vehicle) => (
                    <li key={vehicle.id}>
                      <button
                        type="button"
                        className="sheet-row"
                        onClick={() => onPick(customer, vehicle)}
                      >
                        <VehicleSummary customer={customer} vehicle={vehicle} />
                      </button>
                    </li>
                  ))
                : [
                    <li key={customer.id}>
                      {needsVehicle ? (
                        <div className="sheet-row">
                          <Texts title={customer.name} detail={messages.vehiclesEmpty} />
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="sheet-row"
                          onClick={() => onPick(customer)}
                        >
                          <Texts title={customer.name} detail={customer.phone} />
                        </button>
                      )}
                    </li>,
                  ],
            )}
          </ul>
        ) : results.isPending ? (
          <Skeleton className="sheet-list">
            {times(2, () => (
              <div className="sheet-row">
                <Bar className="h-9 w-20 shrink-0 rounded-[0.4375rem]" />
                <div className="grid min-w-0 flex-1 gap-1">
                  <Bar text="text-body-md" className="w-3/5" />
                  <Bar text="text-body-md" className="w-2/5" />
                </div>
              </div>
            ))}
          </Skeleton>
        ) : (
          <p role="status" className="m-0 px-1 font-body-md text-body-md text-on-surface-variant">
            {results.isError ? messages.genericError : messages.customersEmpty}
          </p>
        ))}
    </div>
  );
}

function Texts({ title, detail }: { title: string; detail: string }) {
  return (
    <span className="sheet-row-text">
      <span>{title}</span>
      <span>{detail}</span>
    </span>
  );
}

export function VehicleSummary({ customer, vehicle }: { customer: Customer; vehicle: Vehicle }) {
  return (
    <>
      <span className="sheet-plate">{vehicle.plate}</span>
      <Texts title={customer.name} detail={vehicleLabel(vehicle)} />
    </>
  );
}

// Upper case, accents, spaces and dashes make no difference: "ab 123" finds AB123CD.
const compact = (text: string) =>
  text
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

// The search over a list already loaded, so it also works without connection. A plate brings only
// its own vehicle; a name or a phone brings every vehicle of that customer.
export function searchCustomers(customers: Customer[], term: string): Customer[] {
  const wanted = compact(term);
  if (wanted === "") return [];
  return customers.flatMap((customer) => {
    if ([customer.name, customer.phone].some((text) => compact(text).includes(wanted))) {
      return [customer];
    }
    const vehicles = customer.vehicles.filter((v) => compact(v.plate).includes(wanted));
    return vehicles.length > 0 ? [{ ...customer, vehicles }] : [];
  });
}
