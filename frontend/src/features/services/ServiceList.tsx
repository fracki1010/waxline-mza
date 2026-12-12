import { useCallback, useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { marginLabel } from "../../shared/margin";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Drawer } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import { useAddService, useServices, type Service } from "./services";
import { ServiceDetail } from "./ServiceDetail";

const CARD =
  "flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm border-0 w-full text-left";

function NewServiceForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const add = useAddService();

  function submit(event: FormEvent) {
    event.preventDefault();
    const pesos = price.trim() === "" ? undefined : Number(price);
    add.mutate({ name, price: pesos }, { onSuccess: onDone });
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>
        {messages.serviceNameLabel}
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label>
        {messages.priceLabel}
        <input
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </label>
      {add.isError && <p role="alert">{messages.genericError}</p>}
      <div className="form-actions">
        <button type="submit" disabled={add.isPending}>
          {messages.addService}
        </button>
      </div>
    </form>
  );
}

// The whole card opens the service's detail screen.
function ServiceCard({ service, onOpen }: { service: Service; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        className={`${CARD} ${service.active ? "" : "opacity-60"}`}
        onClick={onOpen}
      >
        <span className="flex items-start justify-between gap-space-sm">
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-title-md text-title-md text-on-surface">
              {service.name}
              {!service.active && <span> ({messages.inactiveTag})</span>}
            </span>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              {messages.marginLabel}: <span>{marginLabel(service.margin)}</span>
            </span>
          </span>
          {typeof service.price === "number" && (
            <span className="shrink-0 font-label-lg text-label-lg text-primary">
              ${service.price.toLocaleString("es-AR")}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

export function ServiceList() {
  const heading = useScreenFocus();
  const services = useServices();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const closeCreating = useCallback(() => setCreating(false), []);

  const opened = services.data?.find((service) => service.id === openId);
  if (opened) {
    return <ServiceDetail service={opened} onBack={() => setOpenId(null)} />;
  }

  return (
    <section className="flex flex-col gap-space-md py-space-sm">
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-headline-md text-headline-md text-on-surface outline-none"
      >
        {messages.servicesTitle}
      </h1>
      <Fab label={messages.newService} onClick={() => setCreating(true)} />
      <Drawer open={creating} title={messages.newService} onClose={closeCreating}>
        <NewServiceForm onDone={closeCreating} />
      </Drawer>
      {services.isPending && <p role="status">{messages.loading}</p>}
      {services.isError && <p role="alert">{messages.genericError}</p>}
      {services.data?.length === 0 && (
        <p className="font-body-md text-body-md text-on-surface-variant">{messages.noServices}</p>
      )}
      <ul className="flex flex-col gap-space-sm">
        {services.data?.map((service) => (
          <ServiceCard key={service.id} service={service} onOpen={() => setOpenId(service.id)} />
        ))}
      </ul>
    </section>
  );
}
