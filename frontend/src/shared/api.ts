import { getCompanyId } from "./currentCompany";

export class SessionLostError extends Error {
  constructor() {
    super("session lost");
    this.name = "SessionLostError";
  }
}

export class CompanyMismatchError extends Error {
  constructor() {
    super("company mismatch");
    this.name = "CompanyMismatchError";
  }
}

export class CompanySuspendedError extends Error {
  constructor() {
    super("company suspended");
    this.name = "CompanySuspendedError";
  }
}

// The session here belongs to a super admin: the staff app is not theirs to show.
export class PanelSessionError extends Error {
  constructor() {
    super("panel session");
    this.name = "PanelSessionError";
  }
}

export class NetworkError extends Error {
  constructor() {
    super("network unreachable");
    this.name = "NetworkError";
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

export async function apiFetch(
  path: string,
  init: RequestInit = {},
  options: { expectSessionLoss?: boolean; timeoutMs?: number } = {},
): Promise<Response> {
  if (
    !path.startsWith("/api/") ||
    path.includes("\\") ||
    path.split(/[?#]/)[0]!.split("/").includes("..")
  ) {
    throw new TypeError("apiFetch path must be a plain /api/ path");
  }
  const headers = new Headers(init.headers);
  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  // /api/auth/ must work after a mismatch, so it never claims a company.
  const companyId = getCompanyId();
  if (companyId !== null && !path.startsWith("/api/auth/") && !headers.has("X-Company-Id")) {
    headers.set("X-Company-Id", companyId);
  }
  // A request that never answers must not leave the UI spinning forever.
  const timeout = AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      signal,
      headers,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new NetworkError();
  }
  // The API never sends these itself: they come from the gateway when the API cannot be reached.
  if (res.status === 502 || res.status === 503 || res.status === 504) throw new NetworkError();
  if (res.status === 401 && options.expectSessionLoss !== false) throw new SessionLostError();
  if (res.status === 409 || res.status === 403) {
    const body: unknown = await res
      .clone()
      .json()
      .catch(() => null);
    const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
    if (res.status === 409 && code === "COMPANY_MISMATCH") throw new CompanyMismatchError();
    if (res.status === 403 && code === "COMPANY_SUSPENDED") throw new CompanySuspendedError();
  }
  return res;
}
