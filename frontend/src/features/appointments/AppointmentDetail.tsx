import { messages } from "../../shared/messages";
import type { Appointment } from "./appointments";

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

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
    <section className="order-detail" aria-labelledby="order-detail-title">
      <button type="button" className="order-back" onClick={onBack}>
        {messages.backToAgenda}
      </button>
      <h2 id="order-detail-title" className="order-title">
        {messages.orderDetail}
      </h2>
      <div className="order-card">
        <span className={cancelled ? "order-status order-status-cancelled" : "order-status"}>
          {cancelled ? messages.cancelled : messages.orderStatusActive}
        </span>
        <span className="order-time">
          {time(appointment.start)}–{time(appointment.end)}
        </span>
        <dl className="order-fields">
          <div>
            <dt>{messages.customerNameLabel}</dt>
            <dd>{appointment.customerName}</dd>
          </div>
          <div>
            <dt>{messages.customerPhoneLabel}</dt>
            <dd>{appointment.customerPhone}</dd>
          </div>
          <div>
            <dt>{messages.plateLabel}</dt>
            <dd>{appointment.plate}</dd>
          </div>
          <div>
            <dt>{messages.modelLabel}</dt>
            <dd>{appointment.model}</dd>
          </div>
          <div>
            <dt>{messages.serviceLabel}</dt>
            <dd>{appointment.serviceName}</dd>
          </div>
          <div>
            <dt>{messages.employeeLabel}</dt>
            <dd>{employeeName}</dd>
          </div>
        </dl>
      </div>
      {!cancelled && (
        <button type="button" className="order-edit" onClick={onEdit}>
          {messages.editAppointment}
        </button>
      )}
    </section>
  );
}
