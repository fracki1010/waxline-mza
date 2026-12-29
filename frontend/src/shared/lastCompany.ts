const KEY = "waxline-last-company";

// Storage can be blocked or full: it only lets a tab discard a cache that is not its company's.
export function readLastCompanyId(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveLastCompanyId(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* without it a cache saved by another tab is simply not recognised */
  }
}
