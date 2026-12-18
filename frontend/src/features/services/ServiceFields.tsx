import { FIELD, INPUT } from "../../shared/formClasses";
import { messages } from "../../shared/messages";
import type { Service, ServiceCategory, ServiceInput } from "./services";

export const CATEGORIES: ServiceCategory[] = ["lavados", "detailing"];

// Services recorded before categories existed are listed under Lavados.
export const categoryOf = (service: Pick<Service, "category">): ServiceCategory =>
  service.category ?? "lavados";

export const categoryLabel = (category: ServiceCategory) =>
  category === "lavados" ? messages.categoryLavados : messages.categoryDetailing;

// Builds the request from what the form holds; an empty duration or price is left out, not sent as zero.
export function buildServiceInput(form: {
  name: string;
  category: ServiceCategory;
  duration: string;
  price: string;
}): ServiceInput {
  const minutes = form.duration.trim() === "" ? undefined : Number(form.duration);
  const pesos = form.price.trim() === "" ? undefined : Number(form.price);
  return {
    name: form.name,
    category: form.category,
    ...(minutes === undefined ? {} : { durationMinutes: minutes }),
    ...(pesos === undefined ? {} : { price: pesos }),
  };
}

export function CategoryField({
  value,
  onChange,
}: {
  value: ServiceCategory;
  onChange: (category: ServiceCategory) => void;
}) {
  return (
    <label className={FIELD}>
      {messages.serviceCategoryLabel}
      <select
        className={INPUT}
        value={value}
        onChange={(e) => onChange(e.target.value as ServiceCategory)}
      >
        {CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {categoryLabel(category)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DurationField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className={FIELD}>
      {messages.serviceDurationLabel}
      <input
        className={INPUT}
        type="number"
        min={1}
        max={1440}
        step={1}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
