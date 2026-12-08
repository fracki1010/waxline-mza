import { useCallback, useState, type FormEvent } from "react";
import { messages } from "../../shared/messages";
import { marginLabel } from "../../shared/margin";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Drawer } from "../../shared/Drawer";
import { Fab } from "../../shared/Fab";
import {
  useAddService,
  useSaveService,
  useServices,
  useSetServiceActive,
  type Service,
} from "./services";
import { RecipeEditor } from "./RecipeEditor";

const CARD =
  "flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm border-0";
const ACTION = "min-h-[44px] px-space-sm font-label-lg text-label-lg text-primary border-0";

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

function ServiceRow({ service }: { service: Service }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(service.name);
  const rename = useSaveService(service.id);
  const toggle = useSetServiceActive();
  const [editingRecipe, setEditingRecipe] = useState(false);

  function save(event: FormEvent) {
    event.preventDefault();
    rename.mutate(name, { onSuccess: () => setRenaming(false) });
  }

  return (
    <li className={`${CARD} ${service.active ? "" : "opacity-60"}`}>
      {renaming ? (
        <form onSubmit={save} className="flex flex-col gap-space-sm">
          <label className="flex flex-col gap-space-xs font-label-md text-label-md text-on-surface-variant">
            {messages.serviceNameLabel}
            <input
              className="rounded-lg border border-outline-variant bg-surface px-space-sm py-space-xs font-body-md text-body-md text-on-surface"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <div className="flex flex-wrap gap-space-xs">
            <button type="submit" className={ACTION}>
              {messages.saveName}
            </button>
            <button type="button" className={ACTION} onClick={() => setRenaming(false)}>
              {messages.cancelForm}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start justify-between gap-space-sm">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-title-md text-title-md text-on-surface">
                {service.name}
                {!service.active && <span> ({messages.inactiveTag})</span>}
              </span>
              <span className="font-body-sm text-body-sm text-on-surface-variant">
                {messages.marginLabel}: <span>{marginLabel(service.margin)}</span>
              </span>
            </div>
            {typeof service.price === "number" && (
              <span className="shrink-0 font-label-lg text-label-lg text-primary">
                ${service.price.toLocaleString("es-AR")}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-space-xs">
            <button
              type="button"
              className={ACTION}
              aria-label={`${messages.renameService}: ${service.name}`}
              onClick={() => setRenaming(true)}
            >
              {messages.renameService}
            </button>
            <button
              type="button"
              className={ACTION}
              aria-expanded={editingRecipe}
              aria-label={`${messages.recipeButton}: ${service.name}`}
              onClick={() => setEditingRecipe((open) => !open)}
            >
              {messages.recipeButton}
            </button>
            <button
              type="button"
              className={ACTION}
              aria-label={`${service.active ? messages.deactivateService : messages.activateService}: ${service.name}`}
              onClick={() => toggle.mutate({ id: service.id, active: !service.active })}
            >
              {service.active ? messages.deactivateService : messages.activateService}
            </button>
          </div>
          {editingRecipe && <RecipeEditor service={service} />}
        </>
      )}
    </li>
  );
}

export function ServiceList() {
  const heading = useScreenFocus();
  const services = useServices();
  const [creating, setCreating] = useState(false);
  const closeCreating = useCallback(() => setCreating(false), []);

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
          <ServiceRow key={service.id} service={service} />
        ))}
      </ul>
    </section>
  );
}
