import { useRef, useState, type ComponentType } from "react";
import { OfflineBanner } from "../auth/OfflineBanner";
import { useSession, useSignOut } from "../auth/session";
import { DayView } from "../appointments/DayView";
import { useAppointments } from "../appointments/appointments";
import { todayLocal } from "../appointments/slots";
import { ServiceList } from "../services/ServiceList";
import { VehicleTypeList } from "../vehicleTypes/VehicleTypeList";
import { ProductList } from "../products/ProductList";
import { CustomerList } from "../customers/CustomerList";
import { SalesScreen } from "../sales/SalesScreen";
import { OutboxScreen } from "../queue/OutboxScreen";
import { SyncStatus } from "../queue/SyncStatus";
import { SettingsScreen } from "../settings/SettingsScreen";
import { useOutbox } from "../../shared/useOutbox";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";

type View =
  | "home"
  | "agenda"
  | "services"
  | "vehicleTypes"
  | "products"
  | "customers"
  | "sales"
  | "queue"
  | "settings";

const SCREENS: Record<Exclude<View, "home">, ComponentType> = {
  agenda: DayView,
  services: ServiceList,
  vehicleTypes: VehicleTypeList,
  products: ProductList,
  customers: CustomerList,
  sales: SalesScreen,
  queue: OutboxScreen,
  settings: SettingsScreen,
};

type IconName = "home" | "calendar" | "droplet" | "box" | "users" | "receipt" | "plus" | "user";

// Line icons drawn in a 24px box; stroke takes the text colour, so tiles and nav tint them the same way.
const ICON_PATHS: Record<IconName, string> = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  calendar: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  droplet: "M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z",
  box: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  users:
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3a4 4 0 0 1 0 8M22 21c0-3-2-5-5-6",
  receipt: "M6 2h12v20l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  plus: "M12 5v14M5 12h14",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6",
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

// The five destinations of the bottom bar; products and the outbox are reached from the home tiles and rows.
const NAV: { view: View; label: string; icon: IconName }[] = [
  { view: "home", label: messages.homeNav, icon: "home" },
  { view: "agenda", label: messages.agendaNav, icon: "calendar" },
  { view: "services", label: messages.servicesButton, icon: "droplet" },
  { view: "customers", label: messages.customersButton, icon: "users" },
  { view: "sales", label: messages.salesButton, icon: "receipt" },
];

const tileClass =
  "flex min-h-[88px] flex-col items-center justify-center gap-space-sm rounded-xl border-0 bg-surface-container-lowest p-3.5 font-label-md text-label-md text-on-surface shadow-sm transition-transform active:scale-95";
const tileIconClass = "flex h-10 w-10 items-center justify-center rounded-xl";

// Today's figures from the agenda; shows nothing until the agenda data is known.
function TodaySummary() {
  const today = useAppointments(todayLocal());
  if (!today.data) return null;
  // The agenda feed returns active appointments only, so cancelled ones cannot be counted here.
  const active = today.data.filter((a) => a.status === "active");
  const now = Date.now();
  const upcoming = active.filter((a) => new Date(a.start).getTime() > now).length;
  const card =
    "flex flex-col justify-between gap-1 p-3.5 rounded-xl bg-surface-container-lowest shadow-sm";
  return (
    <dl className="m-0 grid grid-cols-2 gap-gutter">
      <div className={card}>
        <dt className="font-label-sm text-label-sm text-on-surface-variant truncate">
          {messages.statToday}
        </dt>
        <dd className="m-0 font-headline-lg text-headline-lg text-on-surface">{active.length}</dd>
      </div>
      <div className={card}>
        <dt className="font-label-sm text-label-sm text-on-surface-variant truncate">
          {messages.statUpcoming}
        </dt>
        <dd className="m-0 font-headline-lg text-headline-lg text-on-surface">{upcoming}</dd>
      </div>
    </dl>
  );
}

// One row of the home list: a full-width target with a chevron, so every area reads the same way.
function HomeRow({
  label,
  className,
  onClick,
}: {
  label: string;
  className?: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={`flex w-full min-h-[44px] items-center justify-between gap-space-sm border-0 p-3.5 rounded-xl bg-surface-container-lowest shadow-sm text-left font-label-lg text-label-lg text-on-surface active:scale-[0.99] transition-transform ${className ?? ""}`}
        onClick={onClick}
      >
        <span>{label}</span>
      </button>
    </li>
  );
}

export function Home() {
  const { data } = useSession();
  const signOut = useSignOut();
  const heading = useScreenFocus();
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  const [view, setView] = useState<View>("home");
  const outboxEntries = useOutbox();
  const queued = outboxEntries.filter((e) => e.status === "pending").length;
  const refusedCount = outboxEntries.filter((e) => e.status === "rejected").length;
  const refused = refusedCount > 0;

  // Today's date, in the staff's locale, shown above the greeting. Spanish keeps "de" lowercase,
  // so only the first letter is capitalised.
  const rawDate = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const dateLabel = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);

  const queueLabel = refused
    ? `${messages.queueButton}${queued > 0 ? ` (${queued})` : ""}: ${messages.queueRefusedCount(String(refusedCount))}`
    : queued > 0
      ? `${messages.queueButton} (${queued})`
      : messages.queueButton;

  let body;
  if (view === "home") {
    body = (
      <>
        <section className="flex flex-col gap-space-md py-space-sm">
          <div className="flex min-w-0 flex-col">
            <p className="font-body-sm text-body-sm text-on-surface-variant">{dateLabel}</p>
            <h1
              ref={heading}
              tabIndex={-1}
              className="truncate font-headline-md text-headline-md text-on-surface outline-none"
            >
              {messages.welcome(data?.displayName ?? "")}
            </h1>
          </div>
          <OfflineBanner />
          <TodaySummary />
          <SyncStatus />
          <div className="grid grid-cols-3 gap-gutter">
            <button type="button" className={tileClass} onClick={() => setView("agenda")}>
              <span className={`${tileIconClass} bg-primary-fixed/50 text-on-primary-fixed`}>
                <Icon name="calendar" />
              </span>
              <span className="truncate">{messages.agendaButton}</span>
            </button>
            <button type="button" className={tileClass} onClick={() => setView("services")}>
              <span className={`${tileIconClass} bg-secondary-fixed/50 text-on-secondary-fixed`}>
                <Icon name="droplet" />
              </span>
              <span className="truncate">{messages.servicesButton}</span>
            </button>
            <button type="button" className={tileClass} onClick={() => setView("products")}>
              <span className={`${tileIconClass} bg-tertiary-fixed/50 text-on-tertiary-fixed`}>
                <Icon name="box" />
              </span>
              <span className="truncate">{messages.productsButton}</span>
            </button>
            <button type="button" className={tileClass} onClick={() => setView("customers")}>
              <span className={`${tileIconClass} bg-surface-container text-on-surface`}>
                <Icon name="users" />
              </span>
              <span className="truncate">{messages.customersButton}</span>
            </button>
            <button type="button" className={tileClass} onClick={() => setView("sales")}>
              <span className={`${tileIconClass} bg-primary-fixed/50 text-on-primary-fixed`}>
                <Icon name="receipt" />
              </span>
              <span className="truncate">{messages.salesButton}</span>
            </button>
            <button
              type="button"
              className="flex min-h-[88px] flex-col items-center justify-center gap-space-sm rounded-xl border-0 bg-primary p-3.5 font-label-md text-label-md text-on-primary shadow-sm transition-transform active:scale-95"
              onClick={() => setView("agenda")}
            >
              <span className={`${tileIconClass} bg-on-primary/15 text-on-primary`}>
                <Icon name="plus" />
              </span>
              <span className="truncate">{messages.newAppointment}</span>
            </button>
          </div>
          <ul className="flex flex-col gap-space-sm">
            <HomeRow label={messages.vehicleTypesButton} onClick={() => setView("vehicleTypes")} />
            <HomeRow
              label={queueLabel}
              className={
                refused
                  ? "queue-refused bg-error-container text-on-error-container"
                  : queued > 0
                    ? "queue-waiting bg-secondary-fixed/50 text-on-secondary-fixed"
                    : undefined
              }
              onClick={() => setView("queue")}
            />
          </ul>
          <button
            type="button"
            className="min-h-[44px] rounded-xl border-0 font-label-lg text-label-lg text-primary"
            aria-disabled={signOut.isPending}
            onClick={() => {
              if (busy.current || signOut.isPending) return;
              busy.current = true;
              signOut.mutate(undefined, { onSettled: () => (busy.current = false) });
            }}
          >
            {signOut.isPending ? messages.signingOut : messages.signOutButton}
          </button>
        </section>
      </>
    );
  } else {
    const Screen = SCREENS[view];
    body = (
      <>
        <OfflineBanner />
        <Screen />
      </>
    );
  }

  return (
    <>
      <header className="app-top">
        <span className="app-mark" aria-hidden="true">
          W
        </span>
        <span className="app-brand">{messages.appName}</span>
        <button
          type="button"
          className="app-user"
          aria-label={messages.settingsButton}
          aria-current={view === "settings" ? "page" : undefined}
          onClick={() => setView("settings")}
        >
          <Icon name="user" />
        </button>
      </header>
      <main className="screen app-main">{body}</main>
      <nav className="app-bottom" aria-label={messages.appName}>
        {NAV.map((item) => (
          <button
            key={item.view}
            type="button"
            className="app-nav-item"
            aria-current={view === item.view ? "page" : undefined}
            onClick={() => setView(item.view)}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
