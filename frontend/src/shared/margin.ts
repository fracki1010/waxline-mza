import { messages } from "./messages";

export interface MarginView {
  pesos: number;
  percent: number | null; // null when the price is 0
}

// "$3.900 · 98 %", or "sin costo" when the cost is unknown; a zero price shows "—" instead of a percent.
export function marginLabel(margin: MarginView | null | undefined): string {
  if (margin == null) return messages.noCost;
  const percent = margin.percent === null ? "—" : `${margin.percent} %`;
  return `$${margin.pesos.toLocaleString("es-AR")} · ${percent}`;
}
