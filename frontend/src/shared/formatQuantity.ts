// A quantity as written on screen: es-AR decimal comma, up to 3 decimals, no trailing zeros.
// No thousands separator: the old screen wrote five as "5.000", so a dot would be misread.
const quantity = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3, useGrouping: false });

export function formatQuantity(value: string | number): string {
  const number = Number(value);
  return Number.isFinite(number) ? quantity.format(number) : String(value);
}
