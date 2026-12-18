import { useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { ApiRefusal } from "../../shared/apiRefusal";
import { useServices, useStaff, type ServiceCategory } from "../services/services";
import { categoryOf } from "../services/ServiceFields";
import { VehicleTypeSelect } from "../vehicleTypes/VehicleTypeSelect";
import { useCustomers, type Customer, type Vehicle } from "../customers/customers";
import { useSaveAppointment, type Appointment } from "./appointments";
import { FIXED_SLOT_STARTS, addOneHour, instantOn, rangeProblem } from "./slots";

const REFUSAL_MESSAGES: Record<string, string> = {
  APPOINTMENT_OVERLAP: messages.overlapError,
  VALIDATION_ERROR: messages.validationError,
  NOT_FOUND: messages.notFoundError,
  OFFLINE_BLOCKED: messages.offlineBlocked,
};

const money = (pesos: number) => `$${pesos.toLocaleString("es-AR")}`;

// Each category has its own icon; the data holds no icon of its own (same mapping as the services list).
const ICON: Record<ServiceCategory, string> = {
  lavados: "local_car_wash",
  detailing: "auto_awesome",
};

const SECTION =
  "flex flex-col gap-space-sm rounded-xl border-0 bg-surface-container-lowest p-space-md shadow-sm";
const LEGEND = "flex items-center gap-2 font-title-md text-title-md text-on-surface";
const FIELD = "flex flex-col gap-1.5 font-label-md text-label-md text-on-surface-variant";
const INPUT =
  "h-12 w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 font-body-md text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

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

  // Choosing a result fills the customer and, when a vehicle was picked, its plate, model and type.
  function pickCustomer(customer: Customer, vehicle?: Vehicle) {
    setCustomerName(customer.name);
    setCustomerPhone(customer.phone);
    if (vehicle) {
      setPlate(vehicle.plate);
      setModel(vehicle.model);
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
      className="flex flex-col gap-space-md"
      onSubmit={submit}
      aria-label={initial ? messages.editAppointment : messages.newAppointment}
    >
      {initial === undefined && (
        <section className={SECTION}>
          <div className="flex items-center gap-space-sm">
            <div className="relative min-w-0 flex-1">
              <span
                className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-on-surface-variant"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                aria-label={messages.customerSearchLabel}
                placeholder={messages.customerSearchPlaceholder}
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className={`${INPUT} pl-10`}
              />
            </div>
            <button
              type="button"
              onClick={startNew}
              className="flex h-12 shrink-0 items-center gap-1.5 rounded-lg border-0 bg-primary-fixed px-4 font-label-lg text-label-lg text-on-primary-fixed transition-transform active:scale-95"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add
              </span>
              <span>{messages.newButton}</span>
            </button>
          </div>
          {term.trim() !== "" &&
            (matches.data && matches.data.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {matches.data.flatMap((customer) =>
                  customer.vehicles.length > 0
                    ? customer.vehicles.map((vehicle) => (
                        <li key={vehicle.id}>
                          <button
                            type="button"
                            onClick={() => pickCustomer(customer, vehicle)}
                            className="flex w-full items-center justify-between gap-space-sm rounded-xl border-0 bg-surface-container-low p-space-sm text-left"
                          >
                            <span className="font-title-md text-title-md text-on-surface">
                              {vehicle.plate} · {vehicle.model}
                            </span>
                            <span className="truncate font-body-sm text-body-sm text-on-surface-variant">
                              {customer.name}
                            </span>
                          </button>
                        </li>
                      ))
                    : [
                        <li key={customer.id}>
                          <button
                            type="button"
                            onClick={() => pickCustomer(customer)}
                            className="flex w-full items-center justify-between gap-space-sm rounded-xl border-0 bg-surface-container-low p-space-sm text-left"
                          >
                            <span className="font-title-md text-title-md text-on-surface">
                              {customer.name}
                            </span>
                            <span className="font-body-sm text-body-sm text-on-surface-variant">
                              {customer.phone}
                            </span>
                          </button>
                        </li>,
                      ],
                )}
              </ul>
            ) : (
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {messages.customersEmpty}
              </p>
            ))}
        </section>
      )}
      <fieldset className={SECTION}>
        <legend className={LEGEND}>
          <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
            person
          </span>
          {messages.customerGroup}
        </legend>
        <label className={FIELD}>
          {messages.customerNameLabel}
          <input
            className={INPUT}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            required
          />
        </label>
        <label className={FIELD}>
          {messages.customerPhoneLabel}
          <input
            className={INPUT}
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            required
          />
        </label>
      </fieldset>
      <fieldset className={SECTION}>
        <legend className={LEGEND}>
          <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
            directions_car
          </span>
          {messages.vehicleGroup}
        </legend>
        <label className={FIELD}>
          {messages.plateLabel}
          <input
            className={INPUT}
            value={plate}
            onChange={(e) => setPlate(e.target.value)}
            required
          />
        </label>
        <label className={FIELD}>
          {messages.modelLabel}
          <input
            className={INPUT}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            required
          />
        </label>
        <VehicleTypeSelect value={vehicleTypeId} onChange={setVehicleTypeId} />
      </fieldset>
      <fieldset className={`${SECTION} p-0 shadow-none`}>
        <legend className={`${LEGEND} px-0`}>
          <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
            local_car_wash
          </span>
          {messages.serviceGroup}
        </legend>
        <div className="flex flex-col gap-space-sm">
          {selectableServices.map((service) => {
            const selected = serviceId === service.id;
            return (
              <label
                key={service.id}
                className={`box-border flex w-full cursor-pointer items-center justify-between gap-space-sm rounded-xl p-space-md transition-all active:scale-[0.99] ${selected ? "bg-primary-fixed/40 shadow-md" : "bg-surface-container-lowest shadow-sm"}`}
              >
                <input
                  type="radio"
                  name="service"
                  value={service.id}
                  checked={selected}
                  onChange={() => setServiceId(service.id)}
                  required
                  className="sr-only"
                />
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${selected ? "bg-primary text-on-primary" : "bg-surface-container-low text-on-surface-variant"}`}
                  >
                    <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                      {ICON[categoryOf(service)]}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-title-md text-title-md text-on-surface">
                      {service.name}
                    </span>
                    {service.durationMinutes !== null && (
                      <span className="font-body-sm text-body-sm text-on-surface-variant">
                        {messages.durationMinutes(String(service.durationMinutes))}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {typeof service.price === "number" && (
                    <span className="font-title-md text-title-md text-on-surface">
                      {money(service.price)}
                    </span>
                  )}
                  <span
                    className={`material-symbols-outlined text-[22px] ${selected ? "text-primary" : "text-outline-variant"}`}
                    aria-hidden="true"
                  >
                    {selected ? "check_circle" : "radio_button_unchecked"}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
        <label className={FIELD}>
          {messages.employeeLabel}
          <select
            className={INPUT}
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            required
          >
            <option value="">—</option>
            {staff.data?.map((member) => (
              <option key={member.id} value={member.id}>
                {member.displayName}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <fieldset className={SECTION}>
        <legend className={LEGEND}>
          <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
            schedule
          </span>
          {messages.slotLabel}
        </legend>
        <div className="grid grid-cols-4 gap-2">
          {FIXED_SLOT_STARTS.map((time) => (
            <label
              key={time}
              className={`flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl font-label-lg text-label-lg transition-all active:scale-95 ${slot === time ? "bg-primary text-on-primary shadow-sm" : "bg-surface-container-low text-on-surface"}`}
            >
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
          <label
            className={`col-span-4 flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl font-label-lg text-label-lg transition-all active:scale-95 ${slot === "" ? "bg-primary text-on-primary shadow-sm" : "bg-surface-container-low text-on-surface"}`}
          >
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
          <div className="grid grid-cols-2 gap-2">
            <label className={FIELD}>
              {messages.startLabel}
              <input
                className={INPUT}
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
            </label>
            <label className={FIELD}>
              {messages.endLabel}
              <input
                className={INPUT}
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
              />
            </label>
          </div>
        )}
      </fieldset>
      {error !== null && (
        <p
          role="alert"
          className="rounded-xl bg-error-container px-3.5 py-3 font-body-sm text-body-sm text-on-error-container"
        >
          {error}
        </p>
      )}
      <div className="flex items-center justify-between gap-space-md rounded-xl bg-surface-container-lowest p-space-md shadow-lg">
        <div className="flex min-w-0 flex-col">
          <span className="font-label-sm text-label-sm text-on-surface-variant">
            {messages.saleTotal}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-headline-md text-headline-md text-on-surface">
              {selectedService && typeof selectedService.price === "number"
                ? money(selectedService.price)
                : "—"}
            </span>
            {selectedService?.durationMinutes != null && (
              <span className="font-body-sm text-body-sm text-on-surface-variant">
                · {messages.durationMinutes(String(selectedService.durationMinutes))}
              </span>
            )}
          </div>
        </div>
        <button
          type="submit"
          disabled={save.isPending}
          className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-label-lg text-label-lg text-on-primary shadow-sm transition-all active:scale-95 disabled:opacity-75"
        >
          <span>{messages.saveAppointment}</span>
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            check
          </span>
        </button>
      </div>
      <button
        type="button"
        onClick={onDone}
        className="min-h-[44px] border-0 bg-transparent px-space-sm font-label-lg text-label-lg text-primary"
      >
        {messages.cancelForm}
      </button>
    </form>
  );
}
