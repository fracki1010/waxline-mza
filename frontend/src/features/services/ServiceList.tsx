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
        <>
          <span className="record-title">
            {service.name}
            {!service.active && <span> ({messages.inactiveTag})</span>}
          </span>
          {typeof service.price === "number" && (
            <span className="record-price">${service.price.toLocaleString("es-AR")}</span>
          )}
          <span className="record-detail">
            {messages.marginLabel}: <span>{marginLabel(service.margin)}</span>
          </span>
          <div className="record-actions">
            <button
              type="button"
              aria-label={`${messages.renameService}: ${service.name}`}
              onClick={() => setRenaming(true)}
            >
              {messages.renameService}
            </button>
            <button
              type="button"
              aria-expanded={editingRecipe}
              aria-label={`${messages.recipeButton}: ${service.name}`}
              onClick={() => setEditingRecipe((open) => !open)}
            >
              {messages.recipeButton}
            </button>
            <button
              type="button"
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
    <section>
      <h1 ref={heading} tabIndex={-1}>
        {messages.servicesTitle}
      </h1>
      <Fab label={messages.newService} onClick={() => setCreating(true)} />
      <Drawer open={creating} title={messages.newService} onClose={closeCreating}>
        <NewServiceForm onDone={closeCreating} />
      </Drawer>
      {services.isPending && <p role="status">{messages.loading}</p>}
      {services.isError && <p role="alert">{messages.genericError}</p>}
      {services.data?.length === 0 && <p>{messages.noServices}</p>}
      <ul className="record-list">
        {services.data?.map((service) => (
          <ServiceRow key={service.id} service={service} />
        ))}
      </ul>
    </section>
  );
}
