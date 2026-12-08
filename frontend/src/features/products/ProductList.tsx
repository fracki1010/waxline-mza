import { useRef, useState, type FormEvent } from "react";
import { ApiRefusal } from "../../shared/apiRefusal";
import { Fab } from "../../shared/Fab";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Projection } from "./Projection";
import {
  useAddProduct,
  useAdjustStock,
  useProducts,
  useSetProductActive,
  type Product,
} from "./products";

const REFUSALS: Record<string, string> = {
  INSUFFICIENT_STOCK: messages.insufficientStockError,
  VALIDATION_ERROR: messages.validationError,
  OFFLINE_BLOCKED: messages.offlineBlocked,
};

function refusalMessage(err: unknown): string {
  return (err instanceof ApiRefusal && REFUSALS[err.code]) || messages.genericError;
}

const money = (pesos: number) => `$${pesos.toLocaleString("es-AR")}`;

const CARD =
  "rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-4 shadow-sm transition-all";
const CARD_INACTIVE =
  "rounded-xl border border-outline-variant/60 bg-surface-container-lowest/80 p-4 opacity-80 shadow-sm transition-all";

function ProductRow({ product, onAdjust }: { product: Product; onAdjust: (p: Product) => void }) {
  const setActive = useSetProductActive();
  return (
    <li className={product.active ? CARD : CARD_INACTIVE}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-fixed/60 text-primary">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              inventory_2
            </span>
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-title-md text-title-md text-on-surface">{product.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="font-body-sm text-body-sm text-on-surface-variant">
                {product.quantity} {product.unit}
              </span>
              <span className="text-outline-variant">•</span>
              <span className="font-label-lg text-label-lg text-primary">
                {money(product.price)}
              </span>
            </div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              {typeof product.unitCost === "number"
                ? `${messages.unitCostShort} ${money(product.unitCost)}`
                : messages.noCost}
            </span>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-label-sm text-label-sm ${
            product.active
              ? "bg-tertiary-fixed/50 text-on-tertiary-fixed-variant"
              : "bg-surface-container text-on-surface-variant"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${product.active ? "bg-tertiary" : "bg-outline"}`}
          />
          {product.active ? messages.activeProduct : messages.inactiveProduct}
        </span>
      </div>
      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-surface-container pt-3">
        <button
          type="button"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-surface-container-low px-3.5 font-label-md text-label-md text-on-surface transition-all hover:bg-surface-container active:scale-95"
          onClick={() => onAdjust(product)}
        >
          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
            tune
          </span>
          {messages.adjustStockTitle}
        </button>
        <label className="inline-flex min-h-[44px] cursor-pointer select-none items-center gap-2 pl-2">
          <span className="font-label-sm text-label-sm text-on-surface-variant">
            {product.active ? messages.activeProduct : messages.inactiveProduct}
          </span>
          <input
            type="checkbox"
            className="peer sr-only"
            checked={product.active}
            onChange={(e) => setActive.mutate({ id: product.id, active: e.target.checked })}
          />
          <div className="relative h-6 w-11 rounded-full bg-surface-container-highest transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-surface-container-lowest after:shadow-sm after:transition-transform after:content-[''] peer-checked:bg-primary peer-checked:after:translate-x-5" />
        </label>
      </div>
    </li>
  );
}

function StockSheet({ product, onClose }: { product: Product; onClose: () => void }) {
  const adjust = useAdjustStock();
  const [value, setValue] = useState(Number(product.quantity));
  const [error, setError] = useState<string | null>(null);

  function save() {
    const delta = value - Number(product.quantity);
    if (delta === 0) {
      onClose();
      return;
    }
    adjust.mutate(
      { id: product.id, delta },
      { onSuccess: onClose, onError: (err) => setError(refusalMessage(err)) },
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-on-surface/40 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${messages.adjustStockTitle}: ${product.name}`}
        className="w-full max-w-[375px] space-y-4 rounded-t-2xl bg-surface-container-lowest p-5 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="font-label-sm text-label-sm uppercase tracking-wider text-primary">
              {messages.adjustStockTitle}
            </p>
            <h3 className="mt-0.5 font-headline-sm text-headline-sm text-on-surface">
              {product.name}
            </h3>
          </div>
          <button
            type="button"
            aria-label={messages.closeLabel}
            className="flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container"
            onClick={onClose}
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-surface-container-low p-3">
          <button
            type="button"
            aria-label={messages.decreaseStock}
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface transition-all active:scale-95"
            onClick={() => setValue((v) => Math.max(0, v - 1))}
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              remove
            </span>
          </button>
          <div className="text-center">
            <span className="font-headline-md text-headline-md text-on-surface">{value}</span>
            <span className="ml-1 font-body-sm text-body-sm text-on-surface-variant">
              {product.unit}
            </span>
          </div>
          <button
            type="button"
            aria-label={messages.increaseStock}
            className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-on-primary transition-all active:scale-95"
            onClick={() => setValue((v) => v + 1)}
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              add
            </span>
          </button>
        </div>
        {error !== null && <p role="alert">{error}</p>}
        <button
          type="button"
          disabled={adjust.isPending}
          className="h-12 w-full rounded-xl bg-primary font-label-lg text-label-lg text-on-primary transition-all hover:bg-primary-container active:scale-95"
          onClick={save}
        >
          {messages.saveStockChanges}
        </button>
      </div>
    </div>
  );
}

export function ProductList() {
  const heading = useScreenFocus();
  const products = useProducts();
  const add = useAddProduct();
  const [term, setTerm] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("0");
  const [unitCost, setUnitCost] = useState("");
  const [yieldAutos, setYieldAutos] = useState("");
  const [showProjection, setShowProjection] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const visible = (products.data ?? []).filter(
    (p) => p.name.toLowerCase().includes(term.trim().toLowerCase()) && (!onlyActive || p.active),
  );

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
        onSuccess: () => {
          setName("");
          setUnit("");
          setPrice("");
          setQuantity("0");
          setUnitCost("");
          setYieldAutos("");
          setError(null);
        },
        onError: (err) => setError(refusalMessage(err)),
      },
    );
  }

  const chipClass = (selected: boolean) =>
    `min-h-[36px] whitespace-nowrap rounded-full px-4 font-label-md text-label-md transition-all active:scale-95 ${
      selected
        ? "bg-primary text-on-primary shadow-sm"
        : "border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container"
    }`;

  return (
    <section className="flex flex-col gap-space-md py-space-sm">
      <div className="flex items-center justify-between gap-space-sm">
        <div className="min-w-0">
          <h1
            ref={heading}
            tabIndex={-1}
            className="font-headline-lg text-headline-lg text-on-surface outline-none"
          >
            {messages.productsTitle}
          </h1>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {messages.productsSubtitle}
          </p>
        </div>
        {products.data && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface-container px-2.5 py-1 font-label-sm text-label-sm text-on-surface-variant">
            <span className="h-1.5 w-1.5 rounded-full bg-tertiary" />
            {messages.productsCount(String(products.data.length))}
          </span>
        )}
      </div>
      <div className="relative">
        <span
          className="material-symbols-outlined pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[20px] text-on-surface-variant"
          aria-hidden="true"
        >
          search
        </span>
        <input
          type="search"
          aria-label={messages.searchProducts}
          placeholder={messages.searchProducts}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className="h-12 w-full rounded-lg border border-outline-variant bg-surface-container-lowest pl-11 pr-4 font-body-md text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
        />
      </div>
      <div className="flex items-center gap-2 overflow-x-auto py-0.5">
        <button
          type="button"
          aria-pressed={!onlyActive}
          className={chipClass(!onlyActive)}
          onClick={() => setOnlyActive(false)}
        >
          {messages.filterAll}
        </button>
        <button
          type="button"
          aria-pressed={onlyActive}
          className={chipClass(onlyActive)}
          onClick={() => setOnlyActive(true)}
        >
          {messages.filterActive}
        </button>
      </div>
      <button
        type="button"
        aria-expanded={showProjection}
        className="min-h-[44px] self-start font-label-lg text-label-lg text-primary"
        onClick={() => setShowProjection((open) => !open)}
      >
        {messages.projectionButton}
      </button>
      {showProjection && <Projection />}
      {products.isPending && <p role="status">{messages.loading}</p>}
      {products.isError && <p role="alert">{messages.genericError}</p>}
      {products.data?.length === 0 && (
        <p className="font-body-md text-body-md text-on-surface-variant">
          {messages.productsEmpty}
        </p>
      )}
      {products.data && products.data.length > 0 && visible.length === 0 && (
        <div className="py-10 text-center">
          <p className="font-title-md text-title-md text-on-surface">
            {messages.noMatchingProducts}
          </p>
          <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
            {messages.noMatchingProductsHint}
          </p>
        </div>
      )}
      <ul className="flex flex-col gap-space-sm">
        {visible.map((product) => (
          <ProductRow key={product.id} product={product} onAdjust={setAdjusting} />
        ))}
      </ul>
      {adjusting !== null && (
        <StockSheet key={adjusting.id} product={adjusting} onClose={() => setAdjusting(null)} />
      )}
      <Fab
        label={messages.newProductButton}
        onClick={() => {
          nameRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          nameRef.current?.focus();
        }}
      />
      <form className="form" onSubmit={submit} aria-label={messages.addProduct}>
        <label>
          {messages.productNameLabel}
          <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} required />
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
