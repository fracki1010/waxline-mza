import { useState, type FormEvent } from "react";
import { ApiRefusal } from "../../shared/apiRefusal";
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
    <div className="recipe-editor">
      {saved.length === 0 ? (
        <p className="record-detail">{messages.noRecipe}</p>
      ) : (
        <ul aria-label={messages.recipeTitle} className="record-list">
          {saved.map((line) => (
            <li key={line.productId} className="record-detail">
              {productName(line.productId)} · <span>{line.amount ?? messages.amountUnknown}</span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} aria-label={`${messages.recipeTitle}: ${service.name}`}>
        {lines.map((line) => (
          <fieldset key={line.key} className="recipe-line">
            <label>
              {messages.lineItemLabel}
              <select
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
            <label>
              {messages.lineModeLabel}
              <select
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
              <label>
                {messages.amountPerJobLabel}
                <input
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
                <label key={type.id}>
                  {type.name}
                  <input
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
            <button
              type="button"
              onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
            >
              {messages.removeLine}
            </button>
          </fieldset>
        ))}
        {error !== null && <p role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" onClick={() => setLines((current) => [...current, blankLine()])}>
            {messages.addRecipeLine}
          </button>
          <button type="submit" disabled={save.isPending}>
            {messages.saveRecipe}
          </button>
        </div>
      </form>
    </div>
  );
}
