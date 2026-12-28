import { createStore, get, update } from "idb-keyval";

// A write made while offline (or not yet sent). clientId is the idempotency key the API already honours.
export interface OutboxEntry {
  clientId: string;
  // The company that made the change; it is only ever shown and sent under that company.
  companyId: string;
  method: "POST" | "PATCH";
  path: string;
  body: Record<string, unknown>;
  label: string;
  createdAt: number;
  status: "pending" | "rejected";
  rejectionCode?: string;
  rejectionMessage?: string;
}

export type NewEntry = Omit<OutboxEntry, "status" | "createdAt">;

const store = createStore("waxline-outbox", "outbox");
const KEY = "entries";

// Listeners run after each stored change so screens can show pending and rejected entries live.
const listeners = new Set<() => void>();
export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function changed(): void {
  listeners.forEach((listener) => listener());
}

// Read and written in one transaction: another tab shares this list and could write in between.
async function change(updater: (entries: OutboxEntry[]) => OutboxEntry[]): Promise<void> {
  await update<OutboxEntry[]>(KEY, (stored) => updater(stored ?? []), store);
  changed();
}

export function newClientId(): string {
  return crypto.randomUUID();
}

// Errors reach the caller: a write that could not be stored must not look queued.
export const outbox = {
  // Entries stored before companies existed have no companyId and are never returned.
  list: async (companyId: string) =>
    ((await get<OutboxEntry[]>(KEY, store)) ?? []).filter((e) => e.companyId === companyId),

  enqueue: (entry: NewEntry) =>
    change((entries) => [...entries, { ...entry, status: "pending", createdAt: Date.now() }]),

  remove: (clientId: string) => change((entries) => entries.filter((e) => e.clientId !== clientId)),

  reject: (clientId: string, code: string, message: string) =>
    change((entries) =>
      entries.map((e) =>
        e.clientId === clientId
          ? { ...e, status: "rejected" as const, rejectionCode: code, rejectionMessage: message }
          : e,
      ),
    ),
};
