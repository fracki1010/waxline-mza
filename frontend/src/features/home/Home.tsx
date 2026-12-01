import { useRef, useState, type ComponentType } from "react";
import { OfflineBanner } from "../auth/OfflineBanner";
import { useSession, useSignOut } from "../auth/session";
import { DayView } from "../appointments/DayView";
import { useAppointments } from "../appointments/appointments";
import { todayLocal } from "../appointments/slots";
import { ServiceList } from "../services/ServiceList";
import { ProductList } from "../products/ProductList";
import { CustomerList } from "../customers/CustomerList";
import { SalesScreen } from "../sales/SalesScreen";
import { OutboxScreen } from "../queue/OutboxScreen";
import { SyncStatus } from "../queue/SyncStatus";
import { useOutbox } from "../../shared/useOutbox";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";

type View = "home" | "agenda" | "services" | "products" | "customers" | "sales" | "queue";

const SCREENS: Record<Exclude<View, "home">, ComponentType> = {
  agenda: DayView,
  services: ServiceList,
  products: ProductList,
  customers: CustomerList,
  sales: SalesScreen,
  queue: OutboxScreen,
};

// Today's figures from the agenda; shows nothing until the agenda data is known.
function TodaySummary() {
  const today = useAppointments(todayLocal());
  if (!today.data) return null;
  // The agenda feed returns active appointments only, so cancelled ones cannot be counted here.
  const active = today.data.filter((a) => a.status === "active");
  const now = Date.now();
  const upcoming = active.filter((a) => new Date(a.start).getTime() > now).length;
  return (
    <dl className="stats">
      <div className="stat">
        <dt>{messages.statToday}</dt>
        <dd>{active.length}</dd>
      </div>
      <div className="stat">
        <dt>{messages.statUpcoming}</dt>
        <dd>{upcoming}</dd>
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
        className={className ? `home-row ${className}` : "home-row"}
        onClick={onClick}
      >
        <span>{label}</span>
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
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

  if (view !== "home") {
    const Screen = SCREENS[view];
    return (
      <main className="screen">
        <OfflineBanner />
        <button type="button" className="back-link" onClick={() => setView("home")}>
          {messages.backHome}
        </button>
        <Screen />
      </main>
    );
  }

  // Today's date, in the staff's locale, shown above the greeting. Spanish keeps "de" lowercase,
  // so only the first letter is capitalised.
  const rawDate = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const dateLabel = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);

  return (
    <main className="screen">
      <p className="home-date">{dateLabel}</p>
      <h1 ref={heading} tabIndex={-1}>
        {messages.welcome(data?.displayName ?? "")}
      </h1>
      <OfflineBanner />
      <TodaySummary />
      <SyncStatus />
      <nav aria-label={messages.appName}>
        <ul className="home-list">
          <HomeRow label={messages.agendaButton} onClick={() => setView("agenda")} />
          <HomeRow label={messages.servicesButton} onClick={() => setView("services")} />
          <HomeRow label={messages.productsButton} onClick={() => setView("products")} />
          <HomeRow label={messages.customersButton} onClick={() => setView("customers")} />
          <HomeRow label={messages.salesButton} onClick={() => setView("sales")} />
          <HomeRow
            label={
              refused
                ? `${messages.queueButton}${queued > 0 ? ` (${queued})` : ""}: ${messages.queueRefusedCount(String(refusedCount))}`
                : queued > 0
                  ? `${messages.queueButton} (${queued})`
                  : messages.queueButton
            }
            className={refused ? "queue-refused" : queued > 0 ? "queue-waiting" : undefined}
            onClick={() => setView("queue")}
          />
        </ul>
      </nav>
      <button type="button" className="day-new" onClick={() => setView("agenda")}>
        {messages.newAppointment}
      </button>
      <button
        type="button"
        className="signout"
        aria-disabled={signOut.isPending}
        onClick={() => {
          if (busy.current || signOut.isPending) return;
          busy.current = true;
          signOut.mutate(undefined, { onSettled: () => (busy.current = false) });
        }}
      >
        {signOut.isPending ? messages.signingOut : messages.signOutButton}
      </button>
    </main>
  );
}
