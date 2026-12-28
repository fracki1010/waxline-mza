import {
  apiFetch,
  CompanyMismatchError,
  CompanySuspendedError,
  NetworkError,
  SessionLostError,
} from "./api";
import { getCompanyId, subscribeCompany } from "./currentCompany";
import { refusalOf } from "./apiRefusal";
import { outbox, type OutboxEntry } from "./outbox";
import { finishSignOut, isSignOutPending } from "./pendingSignOut";
import { markSynced } from "./syncStatus";

// "blocked": nothing more can be sent now and retrying will not help (no company, company changed).
// "recheck": the same, and the session must be read again (company mismatch or suspension).
export type FlushResult = "done" | "offline" | "session-lost" | "blocked" | "recheck";
type EntryResult = Exclude<FlushResult, "done"> | "sent" | "refused";

export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_CAP_MS = 60_000;
export const POLL_MS = 60_000;

// 2 s, 4 s, 8 s ... capped at 60 s.
export function backoffDelay(attempt: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** attempt, BACKOFF_CAP_MS);
}

const running = new Map<string, Promise<FlushResult>>();

// Whoever signed out must not have work sent with their old session: the queue waits for a sign-in.
async function endOldSession(): Promise<FlushResult> {
  try {
    await finishSignOut();
    return "session-lost";
  } catch {
    return "offline";
  }
}

// Overlapping triggers (online event, focus, timer) share one run per company, so each entry is sent once.
export function flushOutbox(): Promise<FlushResult> {
  const companyId = getCompanyId();
  if (companyId === null) return Promise.resolve("blocked");
  let current = running.get(companyId);
  if (!current) {
    current = run(companyId).finally(() => running.delete(companyId));
    running.set(companyId, current);
  }
  return current;
}

async function run(companyId: string): Promise<FlushResult> {
  for (const entry of await outbox.list(companyId)) {
    if (entry.status !== "pending") continue;
    if (isSignOutPending()) return "session-lost";
    // Whoever signed in meanwhile must not trigger sending for the previous company.
    if (getCompanyId() !== companyId) return "blocked";
    const result = await sendOne(entry);
    if (result !== "sent" && result !== "refused") return result;
  }
  return "done";
}

async function sendOne(entry: OutboxEntry): Promise<EntryResult> {
  let res: Response;
  try {
    res = await apiFetch(entry.path, {
      method: entry.method,
      body: JSON.stringify(entry.body),
      headers: { "X-Company-Id": entry.companyId },
    });
  } catch (error) {
    if (error instanceof CompanyMismatchError || error instanceof CompanySuspendedError) {
      return "recheck";
    }
    if (error instanceof SessionLostError) return "session-lost";
    if (error instanceof NetworkError) return "offline";
    throw error;
  }
  if (res.ok) {
    await outbox.remove(entry.clientId);
    return "sent";
  }
  if (res.status >= 500) return "offline";
  // A business refusal (for example a 409) is kept for the person to resolve, never retried blindly.
  const refusal = await refusalOf(res);
  await outbox.reject(entry.clientId, refusal.code, refusal.message);
  return "refused";
}

// Retries with backoff while the network is down, and resyncs on reconnect, focus and a slow timer.
// Returns the cleanup function.
export function startSyncWorker(
  onSynced: () => void = () => {},
  onRecheck: () => void = () => {},
): () => void {
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const sync = async (): Promise<void> => {
    clearTimeout(timer);
    const result = await (isSignOutPending() ? endOldSession() : flushOutbox());
    if (result === "done") {
      attempt = 0;
      markSynced();
      onSynced();
      return;
    }
    if (result === "recheck") {
      onRecheck();
      return;
    }
    if (result === "offline") {
      timer = setTimeout(sync, backoffDelay(attempt));
      attempt += 1;
    }
  };
  const onReconnect = () => {
    attempt = 0;
    void sync();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") void sync();
  };

  const unsubscribeCompany = subscribeCompany(onReconnect);
  window.addEventListener("online", onReconnect);
  document.addEventListener("visibilitychange", onVisible);
  const poll = setInterval(() => void sync(), POLL_MS);
  void sync();

  return () => {
    clearTimeout(timer);
    clearInterval(poll);
    unsubscribeCompany();
    window.removeEventListener("online", onReconnect);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
