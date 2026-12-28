const KEY = "waxline-company-code";

// Storage can be blocked or full: the code is a convenience, never a reason to fail.
export function readCompanyCode(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveCompanyCode(code: string): void {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* the next sign-in just starts with an empty field */
  }
}
