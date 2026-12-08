import { useCallback, useState } from "react";
import { Drawer } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useStaff } from "../services/services";
import { AppointmentDetail } from "./AppointmentDetail";
import { AppointmentForm } from "./AppointmentForm";
import { useAppointments, useCancelAppointment, type Appointment } from "./appointments";
import { currentAppointmentId } from "./currentAppointment";
import { dayRange, todayLocal } from "./slots";
import { useOutbox } from "../../shared/useOutbox";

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
  // The work order in progress is marked only on today's agenda.
  const currentId =
    day === todayLocal() && appointments.data
      ? currentAppointmentId(appointments.data, Date.now())
      : undefined;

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
    <section>
      <h1 ref={heading} tabIndex={-1}>
        {messages.agendaTitle}
      </h1>
      <div className="day-nav">
        <button
          type="button"
          className="day-step"
          aria-label={messages.previousDay}
          onClick={() => setDay(shiftDay(day, -1))}
        >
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
            <path d="m15 6-6 6 6 6" />
          </svg>
        </button>
        <label>
          {messages.dayLabel}
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <button
          type="button"
          className="day-step"
          aria-label={messages.nextDay}
          onClick={() => setDay(shiftDay(day, 1))}
        >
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
      {appointments.isPending && <p role="status">{messages.loading}</p>}
      {appointments.isError && <p role="alert">{messages.genericError}</p>}
      {appointments.data?.length === 0 && <p>{messages.emptyDay}</p>}
      {cancel.isError && <p role="alert">{messages.genericError}</p>}
      <ul className="agenda">
        {queued.map((entry) => (
          <li
            key={entry.clientId}
            className={entry.status === "rejected" ? "appt appt-rejected" : "appt appt-pending"}
          >
            <span className="appt-time">
              {time(String(entry.body.start))}–{time(String(entry.body.end))}
            </span>
            <span className="appt-detail">
              {entry.label}: {String(entry.body.customerName)} · {String(entry.body.plate)}{" "}
              {String(entry.body.model)}{" "}
              <span>
                ({entry.status === "rejected" ? messages.queueRejected : messages.queuePending})
              </span>
            </span>
          </li>
        ))}
        {appointments.data?.map((item) => (
          <li
            key={item.id}
            className={
              item.status === "cancelled"
                ? "appt appt-cancelled"
                : item.id === currentId
                  ? "appt appt-current"
                  : "appt"
            }
          >
            <span className="appt-time">
              {time(item.start)}–{time(item.end)}
              {item.id === currentId && <span className="appt-badge">{messages.inProgress}</span>}
            </span>
            <span className="appt-detail">
              {item.serviceName} · {employeeName(item.employeeId)} · {item.customerName} ·{" "}
              {item.plate} {item.model}
              {item.status === "cancelled" && <span> ({messages.cancelled})</span>}
            </span>
            <span className="appt-actions">
              <button
                type="button"
                className="appt-view"
                aria-label={`${messages.viewOrder}: ${item.customerName}, ${time(item.start)}`}
                onClick={() => setViewing(item)}
              >
                {messages.viewOrder}
              </button>
            </span>
            {item.status === "active" && (
              <span className="appt-actions">
                <button
                  type="button"
                  aria-label={`${messages.editAppointment}: ${item.customerName}, ${time(item.start)}`}
                  onClick={() => setEditing(item)}
                >
                  {messages.editAppointment}
                </button>
                <button
                  type="button"
                  aria-label={`${messages.cancelAppointment}: ${item.customerName}, ${time(item.start)}`}
                  onClick={() => cancel.mutate(item.id)}
                >
                  {messages.cancelAppointment}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
