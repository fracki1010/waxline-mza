// Up to two letters from the first two words of a name, used as an avatar mark.
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase("es-AR"))
    .join("");
}
