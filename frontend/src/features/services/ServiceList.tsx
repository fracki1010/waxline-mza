import { useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Drawer, DrawerFoot } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import {
  useAddService,
  useServices,
  useSetServiceActive,
  type Service,
  type ServiceCategory,
} from "./services";
import { ServiceDetail } from "./ServiceDetail";
import {
  CATEGORIES,
  CategoryField,
  DurationField,
  buildServiceInput,
  categoryLabel,
  categoryOf,
} from "./ServiceFields";

const CARD =
  "flex items-center justify-between gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm transition-all duration-200";
// Each category has its own tile colour and icon; the data holds no icon of its own.
const TILE: Record<ServiceCategory, string> = {
  lavados: "bg-primary-fixed text-on-primary-fixed",
  detailing: "bg-secondary-fixed text-on-secondary-fixed",
};
const ICON: Record<ServiceCategory, string> = {
  lavados: "local_car_wash",
  detailing: "auto_awesome",
};

function NewServiceForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ServiceCategory>("lavados");
  const [duration, setDuration] = useState("");
  const [price, setPrice] = useState("");
  const add = useAddService();

  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate(buildServiceInput({ name, category, duration, price }), { onSuccess: onDone });
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="sheet-fields">
        <label>
          <span>{messages.serviceNameLabel}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <CategoryField value={category} onChange={setCategory} />
        <DurationField value={duration} onChange={setDuration} />
        <label>
          <span>{messages.priceLabel}</span>
          <input
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
      </div>
      <DrawerFoot error={add.isError ? messages.genericError : null}>
        <button type="submit" disabled={add.isPending}>
          {messages.addService}
        </button>
      </DrawerFoot>
    </form>
  );
}

// The shape of a service card, built from the same classes as the real one.
function ServicesSkeleton() {
  return (
    <Skeleton>
      {times(3, () => (
        <div className={CARD}>
          <div className="flex min-w-0 flex-1 items-center gap-space-sm">
            <Bar className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="flex min-w-0 flex-1 flex-col">
              <Bar text="text-title-md" className="w-3/5" />
              <div className="mt-0.5 flex items-center gap-space-sm">
                <Bar text="text-body-sm" className="w-12" />
                <Bar text="text-label-lg" className="w-14" />
              </div>
            </div>
          </div>
          <div className="flex h-11 w-12 shrink-0 items-center justify-end">
            <Bar className="h-7 w-12 rounded-full" />
          </div>
        </div>
      ))}
    </Skeleton>
  );
}

// The card body opens the detail; the switch changes availability without opening it.
function ServiceCard({ service, onOpen }: { service: Service; onOpen: () => void }) {
  const toggle = useSetServiceActive();
  const category = categoryOf(service);

  return (
    <li className={`${CARD} ${service.active ? "" : "opacity-60"}`}>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-space-sm border-0 bg-transparent p-0 text-left"
      >
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${TILE[category]}`}
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            {ICON[category]}
          </span>
        </div>
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-title-md text-title-md text-on-surface">
            {service.name}
            {!service.active && <span> ({messages.inactiveTag})</span>}
          </span>
          <div className="mt-0.5 flex items-center gap-space-sm">
            {service.durationMinutes !== null && (
              <span className="inline-flex items-center gap-1 font-body-sm text-body-sm text-on-surface-variant">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  schedule
                </span>
                {messages.durationMinutes(String(service.durationMinutes))}
              </span>
            )}
            {typeof service.price === "number" && (
              <span className="font-label-lg text-label-lg text-primary">
                ${service.price.toLocaleString("es-AR")}
              </span>
            )}
          </div>
        </div>
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={service.active}
        aria-label={messages.serviceAvailability(service.name)}
        className="flex h-11 min-h-[44px] w-12 min-w-[48px] shrink-0 items-center justify-end border-0 bg-transparent p-0 focus:outline-none"
        onClick={() => toggle.mutate({ id: service.id, active: !service.active })}
      >
        <span
          className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors duration-200 ${service.active ? "bg-primary" : "bg-surface-container-highest"}`}
          aria-hidden="true"
        >
          <span
            className={`h-5 w-5 transform rounded-full shadow-sm transition-transform duration-200 ${service.active ? "translate-x-5 bg-on-primary" : "translate-x-0 bg-surface-container-lowest"}`}
          />
        </span>
      </button>
    </li>
  );
}

export function ServiceList() {
  const heading = useScreenFocus();
  const services = useServices();
  const [tab, setTab] = useState<ServiceCategory>("lavados");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = services.data ?? [];
  const search = query.trim().toLowerCase();
  // Searching looks across every category, the way the Stitch screen does.
  const visible = all.filter((service) =>
    search ? service.name.toLowerCase().includes(search) : categoryOf(service) === tab,
  );
  const activeCount = visible.filter((service) => service.active).length;

  const opened = all.find((service) => service.id === openId);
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
      <div className="flex h-12 items-center gap-space-sm rounded-xl bg-surface-container-lowest px-space-md shadow-sm">
        <span
          className="material-symbols-outlined shrink-0 text-[20px] text-on-surface-variant"
          aria-hidden="true"
        >
          search
        </span>
        <input
          type="search"
          aria-label={messages.serviceSearchLabel}
          placeholder={messages.serviceSearchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 w-full bg-transparent font-body-lg text-body-lg text-on-surface placeholder:text-outline focus:outline-none"
        />
        {query !== "" && (
          <button
            type="button"
            aria-label={messages.clearSearch}
            onClick={() => setQuery("")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 text-on-surface-variant hover:bg-surface-container-low"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        )}
      </div>
      <div className="flex items-center justify-between gap-space-sm">
        <div
          className="flex items-center gap-space-xs rounded-full bg-surface-container-low p-1"
          role="group"
          aria-label={messages.serviceCategoryLabel}
        >
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={tab === category}
              onClick={() => setTab(category)}
              className={`min-h-[36px] rounded-full border-0 px-space-md font-label-md text-label-md transition-all ${tab === category ? "bg-primary text-on-primary shadow-sm" : "bg-transparent text-on-surface-variant hover:text-on-surface"}`}
            >
              {categoryLabel(category)}
            </button>
          ))}
        </div>
        {all.length > 0 && (
          <span className="shrink-0 rounded-full bg-surface-container-low px-2 py-1 font-label-sm text-label-sm text-on-surface-variant">
            {messages.activeServicesCount(String(activeCount))}
          </span>
        )}
      </div>
      {services.isPending && <ServicesSkeleton />}
      {services.isError && <p role="alert">{messages.genericError}</p>}
      {all.length === 0 && services.isSuccess && (
        <p className="font-body-md text-body-md text-on-surface-variant">{messages.noServices}</p>
      )}
      {all.length > 0 && visible.length === 0 && search !== "" && (
        <div className="flex flex-col items-center justify-center gap-space-sm rounded-xl bg-surface-container-low p-space-xl text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-lowest text-on-surface-variant shadow-sm">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              search_off
            </span>
          </div>
          <p className="font-title-md text-title-md text-on-surface">{messages.noResults}</p>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {messages.noServiceMatches}
          </p>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="mt-1 min-h-[44px] rounded-xl bg-primary px-space-md font-label-md text-label-md text-on-primary shadow-sm"
          >
            {messages.clearSearch}
          </button>
        </div>
      )}
      {all.length > 0 && visible.length === 0 && search === "" && (
        <p className="font-body-md text-body-md text-on-surface-variant">
          {messages.noServicesInCategory}
        </p>
      )}
      <ul className="flex flex-col gap-space-sm">
        {visible.map((service) => (
          <ServiceCard key={service.id} service={service} onOpen={() => setOpenId(service.id)} />
        ))}
      </ul>
      <Fab label={messages.newService} onClick={() => setCreating(true)} />
      <Drawer open={creating} title={messages.newService} onClose={() => setCreating(false)}>
        <NewServiceForm onDone={() => setCreating(false)} />
      </Drawer>
    </section>
  );
}
