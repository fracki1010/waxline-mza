import { useState, type FormEvent } from "react";
import { DrawerFoot } from "../../shared/Drawer";
import { messages } from "../../shared/messages";
import { ApiRefusal } from "../../shared/apiRefusal";
import { useServices, useStaff } from "../services/services";
import { VehicleTypeSelect } from "../vehicleTypes/VehicleTypeSelect";
import { CustomerSearch } from "../customers/CustomerSearch";
import { useCustomers, vehicleLabel, type Customer, type Vehicle } from "../customers/customers";
import { useSaveAppointment, type Appointment } from "./appointments";
import { FIXED_SLOT_STARTS, addOneHour, instantOn, rangeProblem } from "./slots";

const REFUSAL_MESSAGES: Record<string, string> = {
  APPOINTMENT_OVERLAP: messages.overlapError,
  VALIDATION_ERROR: messages.validationError,
  NOT_FOUND: messages.notFoundError,
  OFFLINE_BLOCKED: messages.offlineBlocked,
};

const MAX_MODEL = 60;

const money = (pesos: number) => `$${pesos.toLocaleString("es-AR")}`;

interface Props {
  day: string;
  initial?: Appointment;
  onDone: () => void;
}

export function AppointmentForm({ day, initial, onDone }: Props) {
  const services = useServices();
  const staff = useStaff();
  const save = useSaveAppointment(initial?.id);
  const [term, setTerm] = useState("");
  const matches = useCustomers(term);

  const [customerName, setCustomerName] = useState(initial?.customerName ?? "");
  const [customerPhone, setCustomerPhone] = useState(initial?.customerPhone ?? "");
  const [plate, setPlate] = useState(initial?.plate ?? "");
  const [model, setModel] = useState(initial?.model ?? "");
  const [serviceId, setServiceId] = useState(initial?.serviceId ?? "");
  const [employeeId, setEmployeeId] = useState(initial?.employeeId ?? "");
  const [vehicleTypeId, setVehicleTypeId] = useState(initial?.vehicleTypeId ?? "");
  const initialStart = initial ? new Date(initial.start) : undefined;
  const initialEnd = initial ? new Date(initial.end) : undefined;
  const toTime = (d: Date) => d.toTimeString().slice(0, 5);
  const startFixed = initialStart && FIXED_SLOT_STARTS.includes(toTime(initialStart));
  // A new appointment starts on the first fixed slot, so both time fields are filled before submit.
  const defaultStart = FIXED_SLOT_STARTS[0] ?? "09:00";
  const [slot, setSlot] = useState(
    initial ? (startFixed ? toTime(initialStart) : "") : defaultStart,
  );
  const [startTime, setStartTime] = useState(initialStart ? toTime(initialStart) : defaultStart);
  const [endTime, setEndTime] = useState(
    initialEnd ? toTime(initialEnd) : addOneHour(defaultStart),
  );
  const [error, setError] = useState<string | null>(null);

  // Editing keeps the current service even if it was deactivated since; new choices use active ones only.
  const selectableServices = (services.data ?? []).filter(
    (service) => service.active || service.id === initial?.serviceId,
  );
  const selectedService = selectableServices.find((service) => service.id === serviceId);

  // The same rule for people: a disabled one stays only on the appointment that already has them.
  const selectableStaff = (staff.data ?? []).filter(
    (member) => member.active !== false || member.id === initial?.employeeId,
  );

  // Choosing a result fills the customer and, when a vehicle was picked, its plate, model and type.
  function pickCustomer(customer: Customer, vehicle?: Vehicle) {
    setCustomerName(customer.name);
    setCustomerPhone(customer.phone);
    if (vehicle) {
      setPlate(vehicle.plate);
      setModel(vehicleLabel(vehicle).slice(0, MAX_MODEL)); // the agenda keeps 60 characters
      if (vehicle.vehicleTypeId) setVehicleTypeId(vehicle.vehicleTypeId);
    }
    setTerm("");
  }

  function startNew() {
    setCustomerName("");
    setCustomerPhone("");
    setPlate("");
    setModel("");
    setVehicleTypeId("");
    setTerm("");
  }

  function pickSlot(value: string) {
    setSlot(value);
    if (value !== "") {
      setStartTime(value);
      setEndTime(addOneHour(value));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!customerName || !customerPhone || !plate || !model || !serviceId || !employeeId) {
      setError(messages.requiredFields);
      return;
    }
    const start = instantOn(day, startTime);
    const end = instantOn(day, endTime);
    const problem = rangeProblem(day, start, end);
    if (problem !== null) {
      setError(
        problem === "END_BEFORE_START" ? messages.endBeforeStartError : messages.otherDayError,
      );
      return;
    }
    save.mutate(
      {
        customerName,
        customerPhone,
        plate,
        model,
        serviceId,
        employeeId,
        start,
        end,
        vehicleTypeId: vehicleTypeId || undefined,
      },
      {
        onSuccess: onDone,
        onError: (err) => {
          const code = err instanceof ApiRefusal ? err.code : "";
          setError(REFUSAL_MESSAGES[code] ?? messages.genericError);
        },
      },
    );
  }

  return (
    <form
      className="form"
      onSubmit={submit}
      aria-label={initial ? messages.editAppointment : messages.newAppointment}
    >
      {initial === undefined && (
        <CustomerSearch
          term={term}
          onTerm={setTerm}
          results={matches}
          onPick={pickCustomer}
          action={
            <button type="button" className="sheet-text-button" onClick={startNew}>
              {messages.newButton}
            </button>
          }
        />
      )}
      <fieldset>
        <legend className="sheet-legend">{messages.customerGroup}</legend>
        <div className="sheet-fields">
          <label>
            <span>{messages.customerNameLabel}</span>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              required
            />
          </label>
          <label>
            <span>{messages.customerPhoneLabel}</span>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              required
            />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend className="sheet-legend">{messages.vehicleGroup}</legend>
        <div className="sheet-fields">
          <label>
            <span>{messages.plateLabel}</span>
            <input value={plate} onChange={(e) => setPlate(e.target.value)} required />
          </label>
          <label>
            <span>{messages.modelLabel}</span>
            <input value={model} onChange={(e) => setModel(e.target.value)} required />
          </label>
        </div>
      </fieldset>
      <VehicleTypeSelect value={vehicleTypeId} onChange={setVehicleTypeId} />
      <fieldset>
        <legend className="sheet-legend">{messages.serviceGroup}</legend>
        <div className="sheet-list">
          {selectableServices.map((service) => (
            <label key={service.id} className="sheet-row">
              <input
                type="radio"
                name="service"
                value={service.id}
                checked={serviceId === service.id}
                onChange={() => setServiceId(service.id)}
                required
                className="sr-only"
              />
              <span className="sheet-row-text">
                <span>{service.name}</span>
                <span>
                  {typeof service.price === "number" && <strong>{money(service.price)}</strong>}
                  {typeof service.price === "number" && service.durationMinutes != null && " · "}
                  {service.durationMinutes != null &&
                    messages.durationMinutes(String(service.durationMinutes))}
                </span>
              </span>
              <span
                className={`material-symbols-outlined text-[24px] ${serviceId === service.id ? "text-primary" : "text-outline"}`}
                aria-hidden="true"
              >
                {serviceId === service.id ? "check_circle" : "radio_button_unchecked"}
              </span>
            </label>
          ))}
        </div>
        <div className="sheet-fields">
          <label>
            <span>{messages.employeeLabel}</span>
            <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
              <option value="">{messages.chooseOption}</option>
              {selectableStaff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend className="sheet-legend">{messages.slotLabel}</legend>
        <div className="grid grid-cols-4 gap-2">
          {FIXED_SLOT_STARTS.map((time) => (
            <label key={time} className="sheet-tile sheet-tile-time">
              <input
                type="radio"
                name="slot"
                value={time}
                checked={slot === time}
                onChange={() => pickSlot(time)}
                className="sr-only"
              />
              <span>{time}</span>
            </label>
          ))}
          <label className="sheet-tile sheet-tile-time col-span-4">
            <input
              type="radio"
              name="slot"
              value=""
              checked={slot === ""}
              onChange={() => pickSlot("")}
              className="sr-only"
            />
            <span>{messages.customSlot}</span>
          </label>
        </div>
        {/* Fixed slots already set start and end; the time fields are only for a custom slot. */}
        {slot === "" && (
          <div className="sheet-fields sheet-fields-pair">
            <label>
              <span>{messages.startLabel}</span>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </label>
            <label>
              <span>{messages.endLabel}</span>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
              />
            </label>
          </div>
        )}
      </fieldset>
      <DrawerFoot error={error}>
        <button type="submit" disabled={save.isPending}>
          {messages.saveAppointment}
          {typeof selectedService?.price === "number" && (
            <>
              {" "}
              <strong>{money(selectedService.price)}</strong>
            </>
          )}
        </button>
      </DrawerFoot>
    </form>
  );
}
