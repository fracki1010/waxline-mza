import { messages } from "../../shared/messages";
import { initialsOf } from "../../shared/initials";
import type { Appointment } from "./appointments";

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

const CARD = "rounded-xl border border-outline-variant bg-surface-container-lowest p-space-md";
const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-all duration-150";

interface Props {
  appointment: Appointment;
  employeeName: string;
  onBack: () => void;
  onEdit: () => void;
}

// Read-only order summary; only the fields the appointment record actually holds.
export function AppointmentDetail({ appointment, employeeName, onBack, onEdit }: Props) {
  const cancelled = appointment.status === "cancelled";
  return (
    <section
      aria-labelledby="order-detail-title"
      className="flex flex-col gap-space-lg py-space-sm"
    >
      <button
        type="button"
        onClick={onBack}
        className={`-ml-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg pr-3 font-label-lg text-label-lg text-primary hover:bg-surface-container active:scale-95 ${FOCUS}`}
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
          arrow_back
        </span>
        {messages.backToAgenda}
      </button>

      <div className="flex items-start justify-between gap-space-sm">
        <div className="flex min-w-0 flex-col gap-space-xs">
          <h2
            id="order-detail-title"
            className="font-headline-md text-headline-md font-bold text-on-surface"
          >
            {messages.orderDetail}
          </h2>
          <span className="font-body-md text-body-md text-on-surface-variant">
            {time(appointment.start)}–{time(appointment.end)}
          </span>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 font-label-sm text-label-sm font-semibold ${
            cancelled
              ? "bg-error-container text-on-error-container"
              : "bg-tertiary-fixed text-on-tertiary-fixed"
          }`}
        >
          {cancelled ? messages.cancelled : messages.orderStatusActive}
        </span>
      </div>

      <section
        aria-label={messages.customerGroup}
        className={`flex items-center gap-space-md ${CARD}`}
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container-highest font-title-md text-title-md text-on-surface-variant"
        >
          {initialsOf(appointment.customerName)}
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-title-md text-title-md text-on-surface">
            {appointment.customerName}
          </span>
          <a
            href={`tel:${appointment.customerPhone}`}
            className={`truncate font-body-sm text-body-sm text-primary hover:underline ${FOCUS}`}
          >
            {appointment.customerPhone}
          </a>
        </div>
      </section>

      <section aria-label={messages.vehicleGroup} className={CARD}>
        <div className="flex items-center gap-space-sm">
          <span className="rounded-lg bg-surface-container-high px-2.5 py-0.5 font-title-md text-title-md font-bold tracking-wider text-on-surface">
            {appointment.plate}
          </span>
          <span className="font-body-md text-body-md text-on-surface-variant">
            {appointment.model}
          </span>
        </div>
        <dl className="mt-space-md grid grid-cols-2 gap-space-md">
          <div className="flex flex-col">
            <dt className="font-label-sm text-label-sm text-on-surface-variant">
              {messages.serviceLabel}
            </dt>
            <dd className="font-title-md text-title-md text-on-surface">
              {appointment.serviceName}
            </dd>
          </div>
          <div className="flex flex-col">
            <dt className="font-label-sm text-label-sm text-on-surface-variant">
              {messages.employeeLabel}
            </dt>
            <dd className="font-title-md text-title-md text-on-surface">{employeeName}</dd>
          </div>
        </dl>
      </section>

      {!cancelled && (
        <button
          type="button"
          onClick={onEdit}
          className={`flex min-h-[44px] w-full items-center justify-center gap-space-sm rounded-xl border border-outline-variant bg-surface-container-lowest font-label-lg text-label-lg text-primary hover:bg-surface-container active:scale-95 ${FOCUS}`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            edit
          </span>
          {messages.editAppointment}
        </button>
      )}
    </section>
  );
}
