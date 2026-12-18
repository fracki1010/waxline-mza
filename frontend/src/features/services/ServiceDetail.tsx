import { useCallback, useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { marginLabel } from "../../shared/margin";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Drawer } from "../../shared/Drawer";
import { FIELD, INPUT } from "../../shared/formClasses";
import {
  useSetServiceActive,
  useUpdateService,
  type Service,
  type ServiceCategory,
} from "./services";
import { RecipeEditor } from "./RecipeEditor";
import {
  CategoryField,
  DurationField,
  buildServiceInput,
  categoryLabel,
  categoryOf,
} from "./ServiceFields";

function ServiceEditForm({ service, onDone }: { service: Service; onDone: () => void }) {
  const [name, setName] = useState(service.name);
  const [category, setCategory] = useState<ServiceCategory>(categoryOf(service));
  const [duration, setDuration] = useState(service.durationMinutes?.toString() ?? "");
  const [price, setPrice] = useState(service.price === null ? "" : String(service.price));
  const update = useUpdateService(service.id);

  function submit(event: FormEvent) {
    event.preventDefault();
    update.mutate(buildServiceInput({ name, category, duration, price }), { onSuccess: onDone });
  }

  return (
    <form className="form" onSubmit={submit}>
      <label className={FIELD}>
        {messages.serviceNameLabel}
        <input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <CategoryField value={category} onChange={setCategory} />
      <DurationField value={duration} onChange={setDuration} />
      <label className={FIELD}>
        {messages.priceLabel}
        <input
          className={INPUT}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
        />
      </label>
      {update.isError && <p role="alert">{messages.genericError}</p>}
      <div className="form-actions">
        <button type="submit" disabled={update.isPending}>
          {messages.saveService}
        </button>
      </div>
    </form>
  );
}

// Full view of one service: its numbers, its recipe, and the edit drawer.
export function ServiceDetail({ service, onBack }: { service: Service; onBack: () => void }) {
  const heading = useScreenFocus();
  const toggle = useSetServiceActive();
  const [editing, setEditing] = useState(false);
  const closeEditing = useCallback(() => setEditing(false), []);

  const rows: { label: string; value: string }[] = [
    { label: messages.serviceCategoryLabel, value: categoryLabel(categoryOf(service)) },
    {
      label: messages.serviceDurationLabel,
      value:
        service.durationMinutes === null
          ? messages.amountUnknown
          : messages.durationMinutes(String(service.durationMinutes)),
    },
    {
      label: messages.priceLabel,
      value:
        typeof service.price === "number"
          ? `$${service.price.toLocaleString("es-AR")}`
          : messages.noPrice,
    },
    {
      label: messages.costLabel,
      value:
        service.cost === null ? messages.amountUnknown : `$${service.cost.toLocaleString("es-AR")}`,
    },
    {
      label: messages.marginLabel,
      // A null margin means no price or no known cost; the price tells them apart.
      value:
        service.margin == null && typeof service.price !== "number"
          ? messages.noMarginWithoutPrice
          : marginLabel(service.margin),
    },
  ];

  return (
    <section className="flex flex-col gap-space-lg py-space-sm">
      <button
        type="button"
        onClick={onBack}
        className="-ml-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg pr-3 font-label-lg text-label-lg text-primary hover:bg-surface-container active:scale-95 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
          arrow_back
        </span>
        {messages.backToServices}
      </button>

      <div className="flex items-start justify-between gap-space-sm">
        <h1
          ref={heading}
          tabIndex={-1}
          className="flex min-w-0 flex-col items-start gap-space-xs font-headline-md text-headline-md font-bold text-on-surface outline-none"
        >
          {service.name}
          {!service.active && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-high px-2.5 py-1 font-label-sm text-label-sm font-semibold text-on-surface-variant">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-outline" />
              {messages.inactiveTag}
            </span>
          )}
        </h1>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 font-label-lg text-label-lg text-on-surface hover:bg-surface-container active:scale-95 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            edit
          </span>
          {messages.editService}
        </button>
      </div>

      <dl className="rounded-xl border border-outline-variant bg-surface-container-lowest p-space-md shadow-sm">
        {rows.map((row, index) => (
          <div
            key={row.label}
            className={`flex items-center justify-between gap-space-md py-3 ${
              index === 0 ? "pt-0" : ""
            } ${index === rows.length - 1 ? "pb-0" : ""} ${
              index > 0 ? "border-t border-outline-variant/60" : ""
            }`}
          >
            <dt className="font-body-md text-body-md text-on-surface-variant">{row.label}</dt>
            <dd className="font-title-md text-title-md text-on-surface">{row.value}</dd>
          </div>
        ))}
      </dl>

      <button
        type="button"
        onClick={() => toggle.mutate({ id: service.id, active: !service.active })}
        className={`flex min-h-[44px] w-full items-center justify-center rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-2.5 font-label-lg text-label-lg hover:bg-surface-container active:scale-95 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
          service.active ? "text-error" : "text-primary"
        }`}
      >
        {service.active ? messages.deactivateService : messages.activateService}
      </button>

      <section className="flex flex-col gap-space-sm">
        <h2 className="font-title-md text-title-md text-on-surface">{messages.recipeTitle}</h2>
        <RecipeEditor service={service} />
      </section>

      <Drawer open={editing} title={messages.editService} onClose={closeEditing}>
        <ServiceEditForm service={service} onDone={closeEditing} />
      </Drawer>
    </section>
  );
}
