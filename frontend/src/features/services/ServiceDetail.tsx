import { useCallback, useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { marginLabel } from "../../shared/margin";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Drawer } from "../../shared/Drawer";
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

const ACTION = "min-h-[44px] px-space-sm font-label-lg text-label-lg text-primary border-0";
const CARD =
  "flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm border-0";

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
      <label>
        {messages.serviceNameLabel}
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <CategoryField value={category} onChange={setCategory} />
      <DurationField value={duration} onChange={setDuration} />
      <label>
        {messages.priceLabel}
        <input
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

  return (
    <section className="flex flex-col gap-space-md py-space-sm">
      <button type="button" className={ACTION} onClick={onBack}>
        {messages.backToServices}
      </button>
      <div className="flex items-start justify-between gap-space-sm">
        <h1
          ref={heading}
          tabIndex={-1}
          className="min-w-0 font-headline-md text-headline-md text-on-surface outline-none"
        >
          {service.name}
          {!service.active && <span> ({messages.inactiveTag})</span>}
        </h1>
        <button type="button" className={ACTION} onClick={() => setEditing(true)}>
          {messages.editService}
        </button>
      </div>
      <dl className={CARD}>
        <div className="flex justify-between gap-space-sm">
          <dt className="font-body-md text-body-md text-on-surface-variant">
            {messages.serviceCategoryLabel}
          </dt>
          <dd className="font-label-lg text-label-lg text-on-surface">
            {categoryLabel(categoryOf(service))}
          </dd>
        </div>
        <div className="flex justify-between gap-space-sm">
          <dt className="font-body-md text-body-md text-on-surface-variant">
            {messages.serviceDurationLabel}
          </dt>
          <dd className="font-label-lg text-label-lg text-on-surface">
            {service.durationMinutes === null
              ? messages.amountUnknown
              : messages.durationMinutes(String(service.durationMinutes))}
          </dd>
        </div>
        <div className="flex justify-between gap-space-sm">
          <dt className="font-body-md text-body-md text-on-surface-variant">
            {messages.priceLabel}
          </dt>
          <dd className="font-label-lg text-label-lg text-on-surface">
            {typeof service.price === "number"
              ? `$${service.price.toLocaleString("es-AR")}`
              : messages.noPrice}
          </dd>
        </div>
        <div className="flex justify-between gap-space-sm">
          <dt className="font-body-md text-body-md text-on-surface-variant">
            {messages.costLabel}
          </dt>
          <dd className="font-label-lg text-label-lg text-on-surface">
            {service.cost === null
              ? messages.amountUnknown
              : `$${service.cost.toLocaleString("es-AR")}`}
          </dd>
        </div>
        <div className="flex justify-between gap-space-sm">
          <dt className="font-body-md text-body-md text-on-surface-variant">
            {messages.marginLabel}
          </dt>
          <dd className="font-label-lg text-label-lg text-on-surface">
            {marginLabel(service.margin)}
          </dd>
        </div>
      </dl>
      <div>
        <button
          type="button"
          className={ACTION}
          onClick={() => toggle.mutate({ id: service.id, active: !service.active })}
        >
          {service.active ? messages.deactivateService : messages.activateService}
        </button>
      </div>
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
