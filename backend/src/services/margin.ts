export interface Margin {
  pesos: number; // price minus cost, whole pesos
  percent: number | null; // margin ÷ price × 100, rounded half-up; null when the price is 0
}

// Margin shown only when the cost is known; an unknown cost shows no margin, never zero.
export function marginOf(price: number, cost: number | null): Margin | null {
  if (cost === null) return null;
  const pesos = price - cost;
  if (price === 0) return { pesos, percent: null };
  // Integer half-up: floor((2·num + den) / (2·den)) keeps the rounding exact for negative margins too.
  const numerator = pesos * 100;
  const percent = Math.floor((2 * numerator + price) / (2 * price));
  return { pesos, percent };
}
