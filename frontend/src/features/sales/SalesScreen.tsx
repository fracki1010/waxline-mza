import { useCallback, useRef, useState, type FormEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Drawer, DrawerFoot } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import { formatQuantity } from "../../shared/formatQuantity";
import { messages, paymentChannelNames } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { marginLabel } from "../../shared/margin";
import { Segments } from "../../shared/Segments";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { CustomerSearch, VehicleSummary, searchCustomers } from "../customers/CustomerSearch";
import { useCustomers, type Customer, type Vehicle } from "../customers/customers";
import { useProducts } from "../products/products";
import { useServices } from "../services/services";
import { todayLocal } from "../appointments/slots";
import { PaymentIcon, PaymentMark } from "./PaymentMark";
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
      {sales.isPending && <SalesSkeleton />}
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

const SALE_CARD =
  "box-border flex min-h-[44px] w-full flex-col items-start gap-space-xs rounded-xl border-0 p-space-md text-left shadow-sm";

// The cash box and the sale cards, built from the same classes as the real ones.
function SalesSkeleton() {
  return (
    <Skeleton>
      <div className="skeleton-on-primary flex flex-col gap-space-xs rounded-xl bg-primary-fixed p-space-md shadow-sm">
        <Bar text="text-label-md" className="w-1/4" />
        <Bar text="text-headline-lg" className="w-1/3" />
        <Bar text="text-body-sm" className="w-1/5" />
      </div>
      {times(3, () => (
        <div className={`${SALE_CARD} bg-surface-container-lowest`}>
          <Bar text="text-title-md" className="w-4/5" />
          <Bar text="text-body-sm" className="w-3/5" />
          <Bar text="text-body-sm" className="w-2/5" />
          <div className="flex items-center gap-space-xs">
            <Bar className="h-6 w-6 rounded-full" />
            <Bar text="text-body-sm" className="w-32" />
          </div>
        </div>
      ))}
    </Skeleton>
  );
}

// A row of the item list in the new-sale sheet.
function ItemRowSkeleton() {
  return (
    <div className="sheet-row">
      <div className="grid min-w-0 flex-1 gap-1">
        <Bar text="text-body-md" className="w-3/5" />
        <Bar text="text-body-md" className="w-2/5" />
      </div>
      <Bar className="h-11 w-11 shrink-0 rounded-full" />
    </div>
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
        className={`${SALE_CARD} ${cancelled ? "bg-surface-container-low" : "bg-surface-container-lowest"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99]`}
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

// A native radio, hidden but still the focus target; its tile shows the state.
function SaleForm({ onDone }: { onDone: () => void }) {
  const customers = useCustomers("");
  const services = useServices();
  const products = useProducts();
  const record = useRecordSale();
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<{ customer: Customer; vehicle: Vehicle } | null>(null);
  const [changing, setChanging] = useState(false);
  const [kind, setKind] = useState<Line["kind"]>("service");
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<"" | "cash" | "transfer">("");
  const [channel, setChannel] = useState<"" | PaymentChannel>("");
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<HTMLInputElement>(null);
  const methodRef = useRef<HTMLInputElement>(null);
  const channelRef = useRef<HTMLInputElement>(null);

  const results = { ...customers, data: customers.data && searchCustomers(customers.data, term) };
  const isLine = (line: Line, of: Line["kind"], id: string) =>
    line.kind === of && line.refId === id;
  const chosen = (of: Line["kind"], id: string) => lines.some((line) => isLine(line, of, id));
  // Something already chosen stays in the list even if it stops being sold, so it can be taken out.
  const items: Record<Line["kind"], Item[]> = {
    service: (services.data ?? [])
      .filter((s) => (s.active && s.price !== null) || chosen("service", s.id))
      .map((s) => ({
        id: s.id,
        name: s.name,
        price: s.price ?? 0,
        detail:
          s.durationMinutes == null ? null : messages.durationMinutes(String(s.durationMinutes)),
      })),
    product: (products.data ?? [])
      .filter((p) => p.active || chosen("product", p.id))
      .map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        detail: `${formatQuantity(p.quantity)} ${p.unit}`,
      })),
  };
  const priceOf = (line: Line) => items[line.kind].find((i) => i.id === line.refId)?.price ?? 0;
  const total = lines.reduce((sum, line) => sum + priceOf(line) * (Number(line.quantity) || 0), 0);
  const list = kind === "service" ? services : products;

  // Whatever is being typed keeps the line, even empty or zero; only the minus button (null) takes it out.
  function setQuantity(refId: string, quantity: string | null) {
    setError(null);
    setLines((current) => {
      if (quantity === null) return current.filter((line) => !isLine(line, kind, refId));
      if (!current.some((line) => isLine(line, kind, refId))) {
        return [...current, { kind, refId, quantity }];
      }
      return current.map((line) => (isLine(line, kind, refId) ? { ...line, quantity } : line));
    });
  }

  // Drawn first: the message takes room, and the focus has to scroll what is missing clear of it.
  function refuse(message: string, missing: RefObject<HTMLInputElement | null>) {
    flushSync(() => setError(message));
    missing.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!picked) return refuse(messages.pickCustomer, searchRef);
    if (lines.length === 0) return refuse(messages.addOneLine, kindRef);
    const payload: SaleInput["lines"] = [];
    for (const line of lines) {
      const quantity = Number(line.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        const form = event.currentTarget;
        flushSync(() => {
          setKind(line.kind);
          setError(messages.validationError);
        });
        form.querySelector<HTMLInputElement>(".sheet-stepper input:invalid")?.focus();
        return;
      }
      payload.push({ kind: line.kind, refId: line.refId, quantity });
    }
    if (method === "") return refuse(messages.pickPayment, methodRef);
    if (method === "transfer" && channel === "") {
      return refuse(messages.pickPaymentChannel, channelRef);
    }
    record.mutate(
      {
        customerId: picked.customer.id,
        vehicleId: picked.vehicle.id,
        lines: payload,
        payment: method === "cash" ? { method } : { method, channel: channel as PaymentChannel },
      },
      { onSuccess: onDone, onError: (err) => setError(refusalMessage(err)) },
    );
  }

  const kindLabel = (of: Line["kind"], label: string) => {
    const count = lines.filter((line) => line.kind === of).length;
    return count === 0 ? label : `${label} (${count})`;
  };

  return (
    <form className="form" onSubmit={submit} aria-label={messages.newSale}>
      {picked ? (
        <div className="sheet-list">
          <div className="sheet-row">
            <VehicleSummary customer={picked.customer} vehicle={picked.vehicle} />
            <button
              type="button"
              className="sheet-text-button"
              // The result that was pressed is gone: the focus goes to what replaced it.
              autoFocus
              onClick={() => {
                setPicked(null);
                setChanging(true);
              }}
            >
              {messages.changeVehicle}
            </button>
          </div>
        </div>
      ) : (
        <CustomerSearch
          term={term}
          onTerm={setTerm}
          results={results}
          needsVehicle
          inputRef={searchRef}
          autoFocus={changing}
          onPick={(customer, vehicle) => {
            if (!vehicle) return;
            setPicked({ customer, vehicle });
            setTerm("");
            setError(null);
          }}
        />
      )}
      <div className="grid gap-2.5">
        <Segments
          name="item-kind"
          legend={messages.saleItemsLabel}
          hideLegend
          options={[
            { value: "service", label: kindLabel("service", messages.servicesTitle) },
            { value: "product", label: kindLabel("product", messages.productsTitle) },
          ]}
          value={kind}
          onChange={setKind}
          firstRef={kindRef}
        />
        {items[kind].length > 0 ? (
          <ul className="sheet-list">
            {items[kind].map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                quantity={lines.find((line) => isLine(line, kind, item.id))?.quantity}
                onChange={(quantity) => setQuantity(item.id, quantity)}
              />
            ))}
          </ul>
        ) : list.isPending ? (
          <Skeleton className="sheet-list">{times(3, ItemRowSkeleton)}</Skeleton>
        ) : (
          <p role="status" className="m-0 px-1 font-body-md text-body-md text-on-surface-variant">
            {list.isError
              ? messages.genericError
              : kind === "service"
                ? messages.noPricedServices
                : messages.productsEmpty}
          </p>
        )}
      </div>
      <Segments
        name="payment-method"
        legend={messages.paymentLabel}
        required
        options={[
          { value: "cash", label: messages.paymentCash, icon: "payments" },
          { value: "transfer", label: messages.paymentTransfer, icon: "swap_horiz" },
        ]}
        value={method}
        onChange={(value) => {
          setMethod(value);
          if (value === "cash") setChannel("");
          setError(null);
        }}
        firstRef={methodRef}
      />
      {method === "transfer" && (
        <fieldset role="radiogroup" aria-required="true">
          <legend className="sheet-legend">{messages.paymentChannelLabel}</legend>
          <div className="grid grid-cols-3 gap-2">
            {PAYMENT_CHANNELS.map((id, index) => (
              <label key={id} className="sheet-tile min-h-[72px]">
                <input
                  ref={index === 0 ? channelRef : undefined}
                  type="radio"
                  name="payment-channel"
                  value={id}
                  checked={channel === id}
                  onChange={() => {
                    setChannel(id);
                    setError(null);
                  }}
                  className="sr-only"
                />
                <PaymentIcon id={id} />
                <span>{paymentChannelNames[id]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <DrawerFoot error={error}>
        <button type="submit" disabled={record.isPending}>
          {messages.recordSale} <strong>{money(total)}</strong>
        </button>
      </DrawerFoot>
    </form>
  );
}

interface Item {
  id: string;
  name: string;
  price: number;
  detail: string | null;
}

// One service or product: a tap on the row adds it, and then its quantity is stepped or typed.
function ItemRow({
  item,
  quantity,
  onChange,
}: {
  item: Item;
  quantity: string | undefined;
  onChange: (quantity: string | null) => void;
}) {
  const add = useRef<HTMLButtonElement>(null);
  const on = quantity !== undefined;
  const count = Number(quantity) || 0;
  return (
    <li className="sheet-row" data-on={on}>
      <span className="sheet-row-text">
        <span>{item.name}</span>
        <span>
          <strong>{money(item.price)}</strong>
          {item.detail && ` · ${item.detail}`}
        </span>
      </span>
      <span className="sheet-stepper" data-on={on}>
        {on && (
          <>
            <button
              type="button"
              aria-label={messages.oneLessItem(item.name)}
              onClick={() => {
                onChange(count <= 1 ? null : String(count - 1));
                if (count <= 1) add.current?.focus(); // this button goes away with the line
              }}
            >
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                remove
              </span>
            </button>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              required
              aria-label={messages.itemQuantity(item.name)}
              value={quantity}
              onChange={(e) => onChange(e.target.value)}
            />
          </>
        )}
        <button
          ref={add}
          type="button"
          aria-label={on ? messages.oneMoreItem(item.name) : messages.addItem(item.name)}
          onClick={() => onChange(String(count + 1))}
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            add
          </span>
        </button>
      </span>
    </li>
  );
}
