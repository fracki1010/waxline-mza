import { useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import {
  useSaveService,
  useServices,
  useSetServiceActive,
  type Service,
  type ServiceCategory,
  type ServiceInput,
} from "./services";

const CATEGORIES: ServiceCategory[] = ["lavados", "detailing"];

// Services recorded before categories existed are listed under Lavados.
const categoryOf = (service: Service): ServiceCategory => service.category ?? "lavados";

const categoryLabel = (category: ServiceCategory) =>
  category === "lavados" ? messages.categoryLavados : messages.categoryDetailing;

// Builds the request from what the form holds; an empty duration is left out, not sent as zero.
function toInput(name: string, category: ServiceCategory, duration: string): ServiceInput {
  const minutes = duration.trim() === "" ? undefined : Number(duration);
  return { name, category, ...(minutes === undefined ? {} : { durationMinutes: minutes }) };
}

function CategoryField({
  value,
  onChange,
}: {
  value: ServiceCategory;
  onChange: (category: ServiceCategory) => void;
}) {
  return (
    <label>
      {messages.serviceCategoryLabel}
      <select value={value} onChange={(e) => onChange(e.target.value as ServiceCategory)}>
        {CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {categoryLabel(category)}
          </option>
        ))}
      </select>
    </label>
  );
}

function DurationField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label>
      {messages.serviceDurationLabel}
      <input
        type="number"
        min={1}
        max={1440}
        step={1}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function ServiceRow({ service }: { service: Service }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(service.name);
  const [category, setCategory] = useState<ServiceCategory>(categoryOf(service));
  const [duration, setDuration] = useState(service.durationMinutes?.toString() ?? "");
  const save = useSaveService(service.id);
  const toggle = useSetServiceActive();

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(toInput(name, category, duration), { onSuccess: () => setEditing(false) });
  }

  return (
    <li className={service.active ? "record" : "record record-cancelled"}>
      {editing ? (
        <form onSubmit={submit}>
          <label>
            {messages.serviceNameLabel}
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <CategoryField value={category} onChange={setCategory} />
          <DurationField value={duration} onChange={setDuration} />
          <button type="submit">{messages.saveService}</button>
          <button type="button" onClick={() => setEditing(false)}>
            {messages.cancelForm}
          </button>
        </form>
      ) : (
        <div className="service-row">
          <div className="service-info">
            <span className="record-title">
              {service.name}
              {!service.active && <span> ({messages.inactiveTag})</span>}
            </span>
            {service.durationMinutes !== null && (
              <span className="record-detail">
                {messages.durationMinutes(String(service.durationMinutes))}
              </span>
            )}
            {typeof service.price === "number" && (
              <span className="record-price">${service.price.toLocaleString("es-AR")}</span>
            )}
            <div className="record-actions">
              <button
                type="button"
                aria-label={`${messages.editService}: ${service.name}`}
                onClick={() => setEditing(true)}
              >
                {messages.editService}
              </button>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={service.active}
            aria-label={messages.serviceAvailability(service.name)}
            className="service-toggle"
            onClick={() => toggle.mutate({ id: service.id, active: !service.active })}
          >
            <span className="switch-track" aria-hidden="true">
              <span className="switch-thumb" />
            </span>
          </button>
        </div>
      )}
    </li>
  );
}

export function ServiceList() {
  const heading = useScreenFocus();
  const services = useServices();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ServiceCategory>("lavados");
  const [duration, setDuration] = useState("");
  const [tab, setTab] = useState<ServiceCategory>("lavados");
  const [query, setQuery] = useState("");
  const add = useSaveService();

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate(toInput(name, category, duration), {
      onSuccess: () => {
        setName("");
        setDuration("");
      },
    });
  }

  const all = services.data ?? [];
  const search = query.trim().toLowerCase();
  // Searching looks across every category, the way the Stitch screen does.
  const visible = all.filter((service) =>
    search ? service.name.toLowerCase().includes(search) : categoryOf(service) === tab,
  );
  const activeCount = visible.filter((service) => service.active).length;

  return (
    <section>
      <h1 ref={heading} tabIndex={-1}>
        {messages.servicesTitle}
      </h1>
      <label className="service-search">
        {messages.serviceSearchLabel}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={messages.serviceSearchLabel}
        />
      </label>
      <div className="service-tabs" role="group" aria-label={messages.serviceCategoryLabel}>
        {CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            aria-pressed={tab === category}
            onClick={() => setTab(category)}
          >
            {categoryLabel(category)}
          </button>
        ))}
      </div>
      {all.length > 0 && (
        <p className="service-count">{messages.activeServicesCount(String(activeCount))}</p>
      )}
      {services.isPending && <p role="status">{messages.loading}</p>}
      {services.isError && <p role="alert">{messages.genericError}</p>}
      {all.length === 0 && services.isSuccess && <p>{messages.noServices}</p>}
      {all.length > 0 && visible.length === 0 && (
        <p>{search ? messages.noServiceMatches : messages.noServicesInCategory}</p>
      )}
      <ul className="record-list">
        {visible.map((service) => (
          <ServiceRow key={service.id} service={service} />
        ))}
      </ul>
      <form onSubmit={submit}>
        <label>
          {messages.serviceNameLabel}
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <CategoryField value={category} onChange={setCategory} />
        <DurationField value={duration} onChange={setDuration} />
        <button type="submit" disabled={add.isPending}>
          {messages.addService}
        </button>
      </form>
    </section>
  );
}
