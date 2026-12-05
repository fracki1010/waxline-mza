import { useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useSaveService, useServices, useSetServiceActive, type Service } from "./services";

function ServiceRow({ service }: { service: Service }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(service.name);
  const rename = useSaveService(service.id);
  const toggle = useSetServiceActive();

  function save(event: FormEvent) {
    event.preventDefault();
    rename.mutate(name, { onSuccess: () => setRenaming(false) });
  }

  return (
    <li className={service.active ? "record" : "record record-cancelled"}>
      {renaming ? (
        <form onSubmit={save}>
          <label>
            {messages.serviceNameLabel}
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <button type="submit">{messages.saveName}</button>
          <button type="button" onClick={() => setRenaming(false)}>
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
            {typeof service.price === "number" && (
              <span className="record-price">${service.price.toLocaleString("es-AR")}</span>
            )}
            <div className="record-actions">
              <button
                type="button"
                aria-label={`${messages.renameService}: ${service.name}`}
                onClick={() => setRenaming(true)}
              >
                {messages.renameService}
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
  const [query, setQuery] = useState("");
  const add = useSaveService();

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate(name, { onSuccess: () => setName("") });
  }

  const search = query.trim().toLowerCase();
  const visible = services.data?.filter((service) => service.name.toLowerCase().includes(search));
  const activeCount = services.data?.filter((service) => service.active).length ?? 0;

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
      {services.data && services.data.length > 0 && (
        <p className="service-count">{messages.activeServicesCount(String(activeCount))}</p>
      )}
      {services.isPending && <p role="status">{messages.loading}</p>}
      {services.isError && <p role="alert">{messages.genericError}</p>}
      {services.data?.length === 0 && <p>{messages.noServices}</p>}
      {visible?.length === 0 && services.data && services.data.length > 0 && (
        <p>{messages.noServiceMatches}</p>
      )}
      <ul className="record-list">
        {visible?.map((service) => (
          <ServiceRow key={service.id} service={service} />
        ))}
      </ul>
      <form onSubmit={submit}>
        <label>
          {messages.serviceNameLabel}
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>{" "}
        <button type="submit" disabled={add.isPending}>
          {messages.addService}
        </button>
      </form>
    </section>
  );
}
