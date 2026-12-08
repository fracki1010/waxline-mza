import { useState, type FormEvent } from "react";
import { ApiRefusal } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useAddProduct } from "./products";

const REFUSALS: Record<string, string> = {
  VALIDATION_ERROR: messages.validationError,
  OFFLINE_BLOCKED: messages.offlineBlocked,
};

function refusalMessage(err: unknown): string {
  return (err instanceof ApiRefusal && REFUSALS[err.code]) || messages.genericError;
}

// Creation screen for a product. Returns to the list once the product is saved.
export function NewProduct({ onBack }: { onBack: () => void }) {
  const heading = useScreenFocus();
  const add = useAddProduct();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("0");
  const [unitCost, setUnitCost] = useState("");
  const [yieldAutos, setYieldAutos] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const priceValue = Number(price);
    const quantityValue = Number(quantity);
    const costValue = unitCost === "" ? undefined : Number(unitCost);
    const yieldValue = yieldAutos === "" ? undefined : Number(yieldAutos);
    if (
      !name ||
      !unit ||
      !Number.isInteger(priceValue) ||
      priceValue < 0 ||
      !Number.isInteger(quantityValue) ||
      quantityValue < 0 ||
      (costValue !== undefined && (!Number.isInteger(costValue) || costValue < 0)) ||
      (yieldValue !== undefined && (!Number.isFinite(yieldValue) || yieldValue <= 0))
    ) {
      setError(messages.validationError);
      return;
    }
    add.mutate(
      {
        name,
        unit,
        price: priceValue,
        quantity: quantityValue,
        ...(costValue === undefined ? {} : { unitCost: costValue }),
        ...(yieldValue === undefined ? {} : { yieldAutos: yieldValue }),
      },
      {
        onSuccess: onBack,
        onError: (err) => setError(refusalMessage(err)),
      },
    );
  }

  return (
    <section className="flex flex-col gap-space-md py-space-sm">
      <button type="button" onClick={onBack}>
        {messages.backToProducts}
      </button>
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-headline-md text-headline-md text-on-surface outline-none"
      >
        {messages.newProductButton}
      </h1>
      <form className="form" onSubmit={submit} aria-label={messages.addProduct}>
        <label>
          {messages.productNameLabel}
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          {messages.unitLabel}
          <input value={unit} onChange={(e) => setUnit(e.target.value)} required />
        </label>
        <label>
          {messages.priceLabel}
          <input
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </label>
        <label>
          {messages.quantityLabel}
          <input
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </label>
        <label>
          {messages.unitCostLabel}
          <input
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
          />
        </label>
        <label>
          {messages.yieldLabel}
          <input
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0"
            value={yieldAutos}
            onChange={(e) => setYieldAutos(e.target.value)}
          />
        </label>
        {error !== null && <p role="alert">{error}</p>}
        <div className="form-actions">
          <button type="submit" disabled={add.isPending}>
            {messages.addProduct}
          </button>
        </div>
      </form>
    </section>
  );
}
