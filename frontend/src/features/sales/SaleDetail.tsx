import type { ReactNode } from "react";
import { formatQuantity } from "../../shared/formatQuantity";
import { marginLabel } from "../../shared/margin";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useCustomers, vehicleLabel } from "../customers/customers";
import { PaymentMark } from "./PaymentMark";
import { money, refusalMessage, useCancelSale, useSale } from "./sales";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-all duration-150";
const CARD = "rounded-xl border border-outline-variant bg-surface-container-lowest";
const LABEL = "m-0 font-label-md text-label-md text-on-surface-variant";
const VALUE = "m-0 font-body-lg text-body-lg text-on-surface";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className={LABEL}>{label}</dt>
      <dd className={VALUE}>{children}</dd>
    </div>
  );
}

export function SaleDetail({ saleId, onBack }: { saleId: string; onBack: () => void }) {
  const heading = useScreenFocus();
  const { sale, notFound, isError } = useSale(saleId);
  const customers = useCustomers("");
  const cancel = useCancelSale();

  // A customer or vehicle that cannot be found is left out rather than shown empty.
  const customer = customers.data?.find((c) => c.id === sale?.customerId);
  const vehicle = customer?.vehicles.find((v) => v.id === sale?.vehicleId);
  const cancelled = sale?.status === "cancelled";

  return (
    <section className="flex flex-col gap-space-lg py-space-sm">
      <button
        type="button"
        onClick={onBack}
        className={`-ml-1 inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-lg pr-3 font-label-lg text-label-lg text-primary hover:bg-surface-container active:scale-95 ${FOCUS}`}
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
          arrow_back
        </span>
        {messages.backToSales}
      </button>
      {!sale && !isError && <p role="status">{messages.loading}</p>}
      {!sale && isError && (
        <p role="alert">{notFound ? messages.saleNotFound : messages.genericError}</p>
      )}
      <h1
        ref={heading}
        tabIndex={-1}
        className="m-0 font-headline-md text-headline-md font-bold text-on-surface outline-none"
      >
        {messages.saleDetailTitle}
      </h1>
      {sale && (
        <>
          <dl className={`m-0 grid gap-space-md p-space-md ${CARD}`}>
            <Field label={messages.saleDateLabel}>{dateTime(sale.createdAt)}</Field>
            <Field label={messages.saleStatusLabel}>
              {cancelled ? (
                <span className="inline-flex items-center rounded-full bg-error-container px-2.5 py-0.5 font-label-md text-label-md text-on-error-container">
                  {messages.saleCancelled}
                </span>
              ) : (
                messages.saleActive
              )}
            </Field>
            {customer && <Field label={messages.saleCustomerLabel}>{customer.name}</Field>}
            {vehicle && (
              <Field label={messages.saleVehicleLabel}>
                {vehicle.plate} · {vehicleLabel(vehicle)}
              </Field>
            )}
            <Field label={messages.paymentLabel}>
              <PaymentMark payment={sale.payment} />
            </Field>
          </dl>

          <section aria-labelledby="sale-lines" className="flex flex-col gap-space-sm">
            <h2 id="sale-lines" className="m-0 font-headline-sm text-headline-sm text-on-surface">
              {messages.saleLinesTitle}
            </h2>
            <ul className="m-0 flex flex-col gap-space-sm p-0">
              {sale.lines.map((line, index) => (
                <li
                  key={index}
                  className={`flex items-start justify-between gap-space-sm p-space-md ${CARD}`}
                >
                  <div className="min-w-0">
                    <p className="m-0 font-title-md text-title-md text-on-surface">{line.name}</p>
                    <p className="m-0 mt-0.5 font-body-sm text-body-sm text-on-surface-variant">
                      {formatQuantity(line.quantity)} × {money(line.unitPrice)}
                    </p>
                  </div>
                  <span className="shrink-0 font-title-md text-title-md text-on-surface">
                    {money(line.lineTotal)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <dl className={`m-0 grid gap-space-md p-space-md ${CARD}`}>
            <div
              data-testid="sale-total"
              className="flex items-baseline justify-between gap-space-sm"
            >
              <dt className={LABEL}>{messages.saleTotal}</dt>
              <dd
                className={`font-headline-sm text-headline-sm font-bold ${cancelled ? "text-on-surface-variant line-through" : "text-on-surface"}`}
              >
                {money(sale.total)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-space-sm">
              <dt className={LABEL}>{messages.marginLabel}</dt>
              <dd className={VALUE}>{marginLabel(sale.margin)}</dd>
            </div>
          </dl>

          {!cancelled && (
            <button
              type="button"
              disabled={cancel.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    messages.cancelSaleConfirm(customer?.name ?? "", money(sale.total)),
                  )
                )
                  cancel.mutate(sale.id);
              }}
              className={`min-h-[44px] w-full rounded-xl border border-error bg-surface-container-lowest px-space-md font-label-lg text-label-lg text-error disabled:opacity-60 ${FOCUS}`}
            >
              {messages.cancelSale}
            </button>
          )}
          {cancel.isError && <p role="alert">{refusalMessage(cancel.error)}</p>}
        </>
      )}
    </section>
  );
}
