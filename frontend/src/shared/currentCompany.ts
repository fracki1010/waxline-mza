// The company of the signed-in session, readable outside React (api, outbox, sync worker).
// queryClient keeps it in step with the session; null means no session.
let current: string | null = null;
const listeners = new Set<() => void>();

export function getCompanyId(): string | null {
  return current;
}

export function setCompanyId(id: string | null): void {
  if (id === current) return;
  current = id;
  listeners.forEach((listener) => listener());
}

export function subscribeCompany(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
