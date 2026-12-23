import { useState, type FormEvent } from "react";
import { FIELD, INPUT } from "../../shared/formClasses";
import { ApiRefusal } from "../../shared/apiRefusal";
import { formatQuantity } from "../../shared/formatQuantity";
import { messages } from "../../shared/messages";
import { useProducts } from "../products/products";
import { useVehicleTypes } from "../vehicleTypes/vehicleTypes";
import { useSaveRecipe, type RecipeInputLine, type RecipeLineView, type Service } from "./services";

interface DraftLine {
  key: number;
  mode: "direct" | "vehicles";
  productId: string;
  amount: string;
  counts: Record<string, string>;
}

const REFUSALS: Record<string, string> = {
  VALIDATION_ERROR: messages.validationError,
  OFFLINE_BLOCKED: messages.offlineBlocked,
};

const CARD =
  "flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm";
const SECONDARY_BUTTON = "h-10 rounded-lg px-space-md font-label-lg text-label-lg text-primary";
const PRIMARY_BUTTON =
  "h-12 rounded-xl bg-primary px-space-md font-label-lg text-label-lg text-on-primary disabled:opacity-60";

function refusalMessage(err: unknown): string {
  return (err instanceof ApiRefusal && REFUSALS[err.code]) || messages.genericError;
}

let nextKey = 0;
const blankLine = (): DraftLine => ({
  key: nextKey++,
  mode: "direct",
  productId: "",
  amount: "",
  counts: {},
});

export function RecipeEditor({ service }: { service: Service }) {
  const products = useProducts();
  const types = useVehicleTypes();
  const save = useSaveRecipe(service.id);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [saved, setSaved] = useState<RecipeLineView[]>(service.recipe);
  const [error, setError] = useState<string | null>(null);
  const productName = (id: string) => products.data?.find((p) => p.id === id)?.name ?? id;
  const activeTypes = types.data?.filter((t) => t.active) ?? [];

  function update(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const payload: RecipeInputLine[] = [];
    for (const line of lines) {
      if (!line.productId) {
        setError(messages.validationError);
        return;
      }
      if (line.mode === "direct") {
        const amount = Number(line.amount);
        if (line.amount === "" || !Number.isFinite(amount) || amount < 0) {
          setError(messages.validationError);
          return;
        }
        payload.push({ productId: line.productId, mode: "direct", amount });
      } else {
        const counts: Record<string, number> = {};
        for (const [typeId, value] of Object.entries(line.counts)) {
          if (value === "") continue;
          const count = Number(value);
          if (!Number.isInteger(count) || count < 0) {
            setError(messages.validationError);
            return;
          }
          if (count > 0) counts[typeId] = count;
        }
        payload.push({ productId: line.productId, mode: "vehicles", counts });
      }
    }
    save.mutate(payload, {
      onSuccess: (updated) => {
        setSaved(updated.recipe);
        setError(null);
      },
      onError: (err) => setError(refusalMessage(err)),
    });
  }

  return (
    <div className="flex flex-col gap-space-md">
      {saved.length === 0 ? (
        <p className="font-body-md text-body-md text-on-surface-variant">{messages.noRecipe}</p>
      ) : (
        <ul aria-label={messages.recipeTitle} className="flex flex-col gap-space-sm">
          {saved.map((line) => (
            <li
              key={line.productId}
              className="rounded-lg bg-surface-container-low px-space-md py-space-sm font-body-sm text-body-sm text-on-surface-variant"
            >
              {productName(line.productId)} ·{" "}
              <span>
                {line.amount === null ? messages.amountUnknown : formatQuantity(line.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={submit}
        aria-label={`${messages.recipeTitle}: ${service.name}`}
        className="flex flex-col gap-space-md"
      >
        {lines.map((line) => (
          <fieldset key={line.key} className={CARD}>
            <label className={FIELD}>
              {messages.lineItemLabel}
              <select
                className={INPUT}
                value={line.productId}
                onChange={(e) => update(line.key, { productId: e.target.value })}
              >
                <option value="">—</option>
                {products.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={FIELD}>
              {messages.lineModeLabel}
              <select
                className={INPUT}
                value={line.mode}
                onChange={(e) =>
                  update(line.key, { mode: e.target.value as "direct" | "vehicles" })
                }
              >
                <option value="direct">{messages.lineModeDirect}</option>
                <option value="vehicles">{messages.lineModeVehicles}</option>
              </select>
            </label>
            {line.mode === "direct" ? (
              <label className={FIELD}>
                {messages.amountPerJobLabel}
                <input
                  className={INPUT}
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  min="0"
                  value={line.amount}
                  onChange={(e) => update(line.key, { amount: e.target.value })}
                />
              </label>
            ) : (
              activeTypes.map((type) => (
                <label key={type.id} className={FIELD}>
                  {type.name}
                  <input
                    className={INPUT}
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min="0"
                    value={line.counts[type.id] ?? ""}
                    onChange={(e) =>
                      update(line.key, { counts: { ...line.counts, [type.id]: e.target.value } })
                    }
                  />
                </label>
              ))
            )}
            <div className="flex">
              <button
                type="button"
                className={SECONDARY_BUTTON}
                onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
              >
                {messages.removeLine}
              </button>
            </div>
          </fieldset>
        ))}
        {error !== null && (
          <p role="alert" className="font-body-sm text-body-sm text-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-space-sm">
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => setLines((current) => [...current, blankLine()])}
          >
            {messages.addRecipeLine}
          </button>
          <button type="submit" disabled={save.isPending} className={PRIMARY_BUTTON}>
            {messages.saveRecipe}
          </button>
        </div>
      </form>
    </div>
  );
}
