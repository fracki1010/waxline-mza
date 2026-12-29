import { useCallback, useRef, useState, type FormEvent, type Ref } from "react";
import { flushSync } from "react-dom";
import { Drawer, DrawerFoot } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import { FIELD, INPUT } from "../../shared/formClasses";
import { formatQuantity } from "../../shared/formatQuantity";
import { messages, paymentChannelNames } from "../../shared/messages";
import { marginLabel } from "../../shared/margin";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useCustomers } from "../customers/customers";
import { useProducts } from "../products/products";
import { useServices } from "../services/services";
import { todayLocal } from "../appointments/slots";
import { PaymentIcon, PaymentMark, type PaymentIconId } from "./PaymentMark";
import { SaleDetail } from "./SaleDetail";
import {
  PAYMENT_CHANNELS,
  money,
  refusalMessage,
  useRecordSale,
  useSales,
  type PaymentChannel,
  type Sale,
  type SaleInput,
} from "./sales";

type Line = { kind: "service" | "product"; refId: string; quantity: string };

export function SalesScreen() {
  const heading = useScreenFocus();
  const [day, setDay] = useState(todayLocal());
  const [creating, setCreating] = useState(false);
  const closeCreating = useCallback(() => setCreating(false), []);
  const sales = useSales(day);
  const customers = useCustomers("");
  const [openId, setOpenId] = useState<string | null>(null);
  // The card that was open, so going back lands on it.
  const [lastOpenId, setLastOpenId] = useState<string | null>(null);
  const customerName = (id: string) => customers.data?.find((c) => c.id === id)?.name ?? "";
  // Cash of the day counts only sales that were not cancelled.
  const active = (sales.data ?? []).filter((sale) => sale.status !== "cancelled");
  const cashTotal = active.reduce((sum, sale) => sum + sale.total, 0);

  if (openId !== null) {
    return (
      <SaleDetail
        saleId={openId}
        onBack={() => {
          setLastOpenId(openId);
          setOpenId(null);
        }}
      />
    );
  }

  return (
    <section className="flex flex-col gap-space-md py-space-sm">
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-headline-md text-headline-md text-on-surface outline-none"
      >
        {messages.salesTitle}
      </h1>
      <label className="flex flex-col gap-space-xs font-label-md text-label-md text-on-surface-variant">
        {messages.dayLabel}
        <input
          type="date"
          className="h-12 rounded-xl border-0 bg-surface-container-lowest px-space-md font-body-lg text-body-lg text-on-surface shadow-sm"
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setLastOpenId(null);
          }}
        />
      </label>
      <Fab label={messages.newSale} onClick={() => setCreating(true)} />
      <Drawer open={creating} title={messages.newSale} onClose={closeCreating}>
        <SaleForm onDone={closeCreating} />
      </Drawer>
      {sales.isPending && <p role="status">{messages.loading}</p>}
      {sales.isError && <p role="alert">{messages.genericError}</p>}
      {sales.data?.length === 0 && (
        <p className="font-body-md text-body-md text-on-surface-variant">{messages.emptySales}</p>
      )}
      {sales.data && (
        <div className="flex flex-col gap-space-xs rounded-xl bg-primary-fixed p-space-md text-on-primary-fixed shadow-sm">
          <span className="font-label-md text-label-md">{messages.cashToday}</span>
          <span className="font-headline-lg text-headline-lg">{money(cashTotal)}</span>
          <span className="font-body-sm text-body-sm">
            {messages.salesCount(String(active.length))}
          </span>
        </div>
      )}
      <ul className="flex flex-col gap-space-sm">
        {sales.data?.map((sale) => (
          <SaleRow
            key={sale.id}
            sale={sale}
            customer={customerName(sale.customerId)}
            restoreFocus={sale.id === lastOpenId}
            onOpen={() => setOpenId(sale.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function SaleRow({
  sale,
  customer,
  restoreFocus,
  onOpen,
}: {
  sale: Sale;
  customer: string;
  restoreFocus: boolean;
  onOpen: () => void;
}) {
  const cancelled = sale.status === "cancelled";
  const time = new Date(sale.createdAt).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return (
    <li>
      <button
        type="button"
        autoFocus={restoreFocus}
        onClick={onOpen}
        className={`box-border flex min-h-[44px] w-full flex-col items-start gap-space-xs rounded-xl border-0 p-space-md text-left shadow-sm ${cancelled ? "bg-surface-container-low" : "bg-surface-container-lowest"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99]`}
      >
        <span className="font-title-md text-title-md text-on-surface">
          {[time, customer].filter(Boolean).join(" · ")} ·{" "}
          <span className={cancelled ? "line-through" : ""}>{money(sale.total)}</span>
          {cancelled && <span> ({messages.saleCancelled})</span>}
        </span>
        <span className="font-body-sm text-body-sm text-on-surface-variant">
          {sale.lines.map((line) => `${line.name} × ${formatQuantity(line.quantity)}`).join(", ")}
        </span>
        <span className="font-body-sm text-body-sm text-on-surface-variant">
          {messages.marginLabel}: <span>{marginLabel(sale.margin)}</span>
        </span>
        <span className="font-body-sm text-body-sm text-on-surface">
          <PaymentMark payment={sale.payment} />
        </span>
      </button>
    </li>
  );
}

const TILE =
  "box-border flex min-h-[44px] items-center gap-space-sm rounded-xl border-2 border-outline-variant bg-surface-container-lowest px-space-sm py-space-xs font-label-lg text-label-lg text-on-surface transition-colors peer-checked:border-primary peer-checked:bg-primary-fixed peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2";

// A native radio, hidden but still the focus target; its tile shows the state.
function PaymentChoice({
  name,
  value,
  checked,
  onChange,
  inputRef,
  icon,
  label,
  className = "",
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  inputRef?: Ref<HTMLInputElement>;
  icon: PaymentIconId;
  label: string;
  className?: string;
}) {
  return (
    <label className="cursor-pointer">
      <input
        ref={inputRef}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span className={`${TILE} ${className}`}>
        <PaymentIcon id={icon} />
        <span>{label}</span>
      </span>
    </label>
  );
}

const GROUP = "mb-space-sm p-0 font-title-md text-title-md font-semibold text-on-surface";
const TEXT_ACTION =
  "inline-flex min-h-[44px] items-center gap-1 rounded-lg border-0 bg-transparent px-3 font-label-lg text-label-lg font-semibold text-primary";

function SaleForm({ onDone }: { onDone: () => void }) {
  const customers = useCustomers("");
  const services = useServices();
  const products = useProducts();
  const record = useRecordSale();
  const [customerId, setCustomerId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [lines, setLines] = useState<Line[]>([{ kind: "service", refId: "", quantity: "1" }]);
  const [method, setMethod] = useState<"" | "cash" | "transfer">("");
  const [channel, setChannel] = useState<"" | PaymentChannel>("");
  const [error, setError] = useState<string | null>(null);
  const methodRef = useRef<HTMLInputElement>(null);
  const channelRef = useRef<HTMLInputElement>(null);

  const customer = customers.data?.find((c) => c.id === customerId);
  const items = (kind: "service" | "product") =>
    kind === "service"
      ? (services.data ?? [])
          .filter((s) => s.active && s.price !== null)
          .map((s) => ({ id: s.id, name: s.name, price: s.price ?? 0 }))
      : (products.data ?? [])
          .filter((p) => p.active)
          .map((p) => ({ id: p.id, name: p.name, price: p.price }));

  const priceOf = (line: Line) => items(line.kind).find((i) => i.id === line.refId)?.price ?? 0;
  const total = lines.reduce((sum, line) => sum + priceOf(line) * (Number(line.quantity) || 0), 0);

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!customerId) {
      setError(messages.pickCustomer);
      return;
    }
    const payload: SaleInput["lines"] = [];
    for (const line of lines) {
      const quantity = Number(line.quantity);
      if (!line.refId || !Number.isInteger(quantity) || quantity < 1) {
        setError(messages.validationError);
        return;
      }
      payload.push({ kind: line.kind, refId: line.refId, quantity });
    }
    if (payload.length === 0) {
      setError(messages.addOneLine);
      return;
    }
    if (method === "" || (method === "transfer" && channel === "")) {
      // Drawn first: the message takes room, and the focus has to scroll the group clear of it.
      flushSync(() => setError(method === "" ? messages.pickPayment : messages.pickPaymentChannel));
      // The first group still missing gets the focus, so the fix is one key away.
      (method === "" ? methodRef : channelRef).current?.focus();
      return;
    }
    record.mutate(
      {
        customerId,
        vehicleId,
        lines: payload,
        payment: method === "cash" ? { method } : { method, channel: channel as PaymentChannel },
      },
      { onSuccess: onDone, onError: (err) => setError(refusalMessage(err)) },
    );
  }

  return (
    <form className="flex flex-col gap-space-lg" onSubmit={submit} aria-label={messages.newSale}>
      <div className="grid gap-gutter">
        <label className={FIELD}>
          {messages.saleCustomerLabel}
          <select
            className={INPUT}
            aria-label={messages.saleCustomerLabel}
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              setVehicleId("");
            }}
            required
          >
            <option value="">{messages.chooseOption}</option>
            {customers.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {customer && (
          <label className={FIELD}>
            {messages.saleVehicleLabel}
            <select
              className={INPUT}
              aria-label={messages.saleVehicleLabel}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              required
            >
              <option value="">{messages.chooseOption}</option>
              {customer.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} · {v.model}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <fieldset>
        <legend className={GROUP}>{messages.saleItemsLabel}</legend>
        {lines.map((line, index) => (
          <div key={index} className="sale-line">
            <label className={FIELD}>
              {messages.lineKindLabel}
              <select
                className={INPUT}
                aria-label={messages.lineKindLabel}
                value={line.kind}
                onChange={(e) =>
                  updateLine(index, { kind: e.target.value as Line["kind"], refId: "" })
                }
              >
                <option value="service">{messages.kindService}</option>
                <option value="product">{messages.kindProduct}</option>
              </select>
            </label>
            <label className={FIELD}>
              {messages.saleQuantityLabel}
              <input
                className={INPUT}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={line.quantity}
                onChange={(e) => updateLine(index, { quantity: e.target.value })}
              />
            </label>
            <label className={FIELD}>
              {messages.lineItemLabel}
              <select
                className={INPUT}
                aria-label={messages.lineItemLabel}
                value={line.refId}
                onChange={(e) => updateLine(index, { refId: e.target.value })}
                required
              >
                <option value="">{messages.chooseOption}</option>
                {items(line.kind).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {money(item.price)}
                  </option>
                ))}
              </select>
            </label>
            {lines.length > 1 && (
              <button
                type="button"
                className={`${TEXT_ACTION} justify-self-end`}
                onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
              >
                {messages.removeLine}
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className={`${TEXT_ACTION} -ml-3 justify-self-start`}
          onClick={() =>
            setLines((current) => [...current, { kind: "service", refId: "", quantity: "1" }])
          }
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            add
          </span>
          {messages.addLine}
        </button>
      </fieldset>
      <fieldset role="radiogroup" aria-required="true">
        <legend className={GROUP}>{messages.paymentLabel}</legend>
        <div className="grid gap-space-sm min-[360px]:grid-cols-2">
          <PaymentChoice
            name="payment-method"
            value="cash"
            checked={method === "cash"}
            onChange={() => {
              setMethod("cash");
              setChannel("");
              setError(null);
            }}
            inputRef={methodRef}
            icon="cash"
            label={messages.paymentCash}
          />
          <PaymentChoice
            name="payment-method"
            value="transfer"
            checked={method === "transfer"}
            onChange={() => {
              setMethod("transfer");
              setError(null);
            }}
            icon="transfer"
            label={messages.paymentTransfer}
          />
        </div>
      </fieldset>
      {method === "transfer" && (
        <fieldset role="radiogroup" aria-required="true">
          <legend className={GROUP}>{messages.paymentChannelLabel}</legend>
          <div className="grid grid-cols-3 gap-space-xs">
            {PAYMENT_CHANNELS.map((id, index) => (
              <PaymentChoice
                key={id}
                name="payment-channel"
                value={id}
                checked={channel === id}
                onChange={() => {
                  setChannel(id);
                  setError(null);
                }}
                inputRef={index === 0 ? channelRef : undefined}
                icon={id}
                label={paymentChannelNames[id]}
                className="h-full flex-col justify-center text-center"
              />
            ))}
          </div>
        </fieldset>
      )}
      <DrawerFoot
        error={error}
        total={
          <p className="drawer-total m-0">
            {messages.saleTotal}
            <strong>{money(total)}</strong>
          </p>
        }
      >
        <button type="submit" disabled={record.isPending}>
          {messages.recordSale}
        </button>
      </DrawerFoot>
    </form>
  );
}
