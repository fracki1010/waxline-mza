import { useCallback, useEffect, useState } from "react";
import { Drawer } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useStaff } from "../services/services";
import { AppointmentDetail } from "./AppointmentDetail";
import { AppointmentForm } from "./AppointmentForm";
import { useAppointments, useCancelAppointment, type Appointment } from "./appointments";
import { currentAppointment } from "./currentAppointment";
import { dayRange, todayLocal } from "./slots";
import { useOutbox } from "../../shared/useOutbox";

const CARD =
  "flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm border-0";
const TIME_BLOCK =
  "flex shrink-0 flex-col items-center justify-center rounded-lg bg-primary-fixed px-2.5 py-2 text-on-primary-fixed min-w-[58px]";
const ACTION = "min-h-[44px] px-space-sm font-label-lg text-label-lg text-primary border-0";

// The shape of an appointment card, built from the same classes as the real one.
function AppointmentsSkeleton() {
  return (
    <Skeleton>
      {times(3, () => (
        <div className={CARD}>
          <div className="flex min-w-0 items-center gap-space-sm">
            <Bar className="h-11 w-[78px] shrink-0 rounded-lg" />
            <div className="flex min-w-0 flex-1 flex-col">
              <Bar text="text-headline-sm" className="w-1/2" />
              <Bar text="text-body-sm" className="w-3/4" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-space-xs">
            {["w-14", "w-10", "w-20"].map((width) => (
              <div key={width} className="flex min-h-[44px] items-center px-space-sm">
                <Bar text="text-label-lg" className={width} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </Skeleton>
  );
}

// 24-hour clock, matching the time inputs and the fixed slot list.
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

// Moves a YYYY-MM-DD day by whole days using local calendar arithmetic; keeps it unchanged if the input is cleared.
function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) return day;
  date.setDate(date.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function DayView() {
  const heading = useScreenFocus();
  const [day, setDay] = useState(todayLocal());
  const [editing, setEditing] = useState<Appointment | "new" | null>(null);
  const [viewing, setViewing] = useState<Appointment | null>(null);
  const closeEditing = useCallback(() => setEditing(null), []);
  const appointments = useAppointments(day);
  const staff = useStaff();
  const cancel = useCancelAppointment();
  // Appointments created offline on this day, shown until the server accepts them.
  const queued = useOutbox().filter((entry) => {
    if (entry.path !== "/api/appointments") return false;
    const { from, to } = dayRange(day);
    const at = new Date(String(entry.body.start)).getTime();
    return at >= from.getTime() && at < to.getTime();
  });
  const employeeName = (id: string) =>
    staff.data?.find((member) => member.id === id)?.displayName ?? "";
  // An agenda left open keeps its "next" and "in progress" label right to the minute.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  // The work order in progress is marked only on today's agenda.
  const current =
    day === todayLocal() && appointments.data
      ? currentAppointment(appointments.data, now)
      : undefined;
  const currentId = current?.id;

  if (viewing !== null) {
    return (
      <AppointmentDetail
        appointment={viewing}
        employeeName={employeeName(viewing.employeeId)}
        onBack={() => setViewing(null)}
        onEdit={() => {
          setEditing(viewing);
          setViewing(null);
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
        {messages.agendaTitle}
      </h1>
      <div className="flex items-center justify-between gap-space-sm rounded-xl bg-surface-container-lowest p-space-sm shadow-sm">
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-0 bg-surface-container-low p-0 text-on-surface-variant transition-transform active:scale-95"
          aria-label={messages.previousDay}
          onClick={() => setDay(shiftDay(day, -1))}
        >
          <svg
            aria-hidden="true"
            className="shrink-0"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m15 6-6 6 6 6" />
          </svg>
        </button>
        <label className="flex min-w-0 flex-col items-center gap-0.5 font-label-md text-label-md text-on-surface-variant">
          {messages.dayLabel}
          <input
            type="date"
            className="border-0 bg-transparent font-title-md text-title-md text-on-surface"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-0 bg-surface-container-low p-0 text-on-surface-variant transition-transform active:scale-95"
          aria-label={messages.nextDay}
          onClick={() => setDay(shiftDay(day, 1))}
        >
          <svg
            aria-hidden="true"
            className="shrink-0"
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
      </div>
      <Fab label={messages.newAppointment} onClick={() => setEditing("new")} />
      <Drawer
        open={editing !== null}
        title={editing === "new" ? messages.newAppointment : messages.editAppointment}
        onClose={closeEditing}
      >
        {editing !== null && (
          <AppointmentForm
            key={editing === "new" ? "new" : editing.id}
            day={day}
            initial={editing === "new" ? undefined : editing}
            onDone={closeEditing}
          />
        )}
      </Drawer>
      {appointments.isPending && <AppointmentsSkeleton />}
      {appointments.isError && <p role="alert">{messages.genericError}</p>}
      {appointments.data?.length === 0 && (
        <p className="font-body-md text-body-md text-on-surface-variant">{messages.emptyDay}</p>
      )}
      {cancel.isError && <p role="alert">{messages.genericError}</p>}
      <ul className="flex flex-col gap-space-sm">
        {queued.map((entry) => (
          <li
            key={entry.clientId}
            className={`${CARD} ${entry.status === "rejected" ? "bg-error-container text-on-error-container" : "bg-surface-container-low"}`}
          >
            <div className="flex min-w-0 items-center gap-space-sm">
              <span className={TIME_BLOCK}>
                <span className="font-label-lg text-label-lg leading-none">
                  {time(String(entry.body.start))}
                </span>
                <span className="font-label-sm text-label-sm">{time(String(entry.body.end))}</span>
              </span>
              <span className="min-w-0 font-body-sm text-body-sm">
                {entry.label}: {String(entry.body.customerName)} · {String(entry.body.plate)}{" "}
                {String(entry.body.model)}{" "}
                <span>
                  ({entry.status === "rejected" ? messages.queueRejected : messages.queuePending})
                </span>
              </span>
            </div>
          </li>
        ))}
        {appointments.data?.map((item) => (
          <li
            key={item.id}
            className={`${CARD} ${
              item.status === "cancelled"
                ? "opacity-60"
                : item.id === currentId
                  ? "ring-2 ring-primary"
                  : ""
            }`}
          >
            <div className="flex min-w-0 items-center gap-space-sm">
              <span className={TIME_BLOCK}>
                <span className="font-label-lg text-label-lg leading-none">{time(item.start)}</span>
                <span className="font-label-sm text-label-sm">{time(item.end)}</span>
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="font-headline-sm text-headline-sm text-on-surface">
                  {item.plate} {item.model}
                </span>
                <span className="truncate font-body-sm text-body-sm text-on-surface-variant">
                  {item.serviceName} · {employeeName(item.employeeId)} · {item.customerName}
                  {item.status === "cancelled" && <span> ({messages.cancelled})</span>}
                </span>
              </div>
              {item.id === currentId && (
                <span className="ml-auto shrink-0 rounded-full bg-primary-fixed px-2.5 py-1 font-label-sm text-label-sm text-on-primary-fixed">
                  {current?.state === "running" ? messages.inProgress : messages.upNext}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-space-xs">
              <button
                type="button"
                className={ACTION}
                aria-label={`${messages.viewOrder}: ${item.customerName}, ${time(item.start)}`}
                onClick={() => setViewing(item)}
              >
                {messages.viewOrder}
              </button>
              {item.status === "active" && (
                <>
                  <button
                    type="button"
                    className={ACTION}
                    aria-label={`${messages.editAppointment}: ${item.customerName}, ${time(item.start)}`}
                    onClick={() => setEditing(item)}
                  >
                    {messages.editAppointment}
                  </button>
                  <button
                    type="button"
                    className={ACTION}
                    aria-label={`${messages.cancelAppointment}: ${item.customerName}, ${time(item.start)}`}
                    onClick={() => {
                      if (
                        window.confirm(
                          messages.cancelAppointmentConfirm(item.customerName, time(item.start)),
                        )
                      )
                        cancel.mutate(item.id);
                    }}
                  >
                    {messages.cancelAppointment}
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
