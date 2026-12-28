import { useEffect, useState, useSyncExternalStore } from "react";
import { getCompanyId, subscribeCompany } from "./currentCompany";
import { outbox, subscribeOutbox, type OutboxEntry } from "./outbox";

// The current outbox contents, refreshed on every change. Storage that cannot be read shows as empty.
const NONE: OutboxEntry[] = [];

export function useOutbox(): OutboxEntry[] {
  const companyId = useSyncExternalStore(subscribeCompany, getCompanyId);
  const [loaded, setLoaded] = useState<{ companyId: string | null; entries: OutboxEntry[] }>({
    companyId: null,
    entries: NONE,
  });
  useEffect(() => {
    if (companyId === null) return;
    let alive = true;
    const load = () => {
      outbox.list(companyId).then(
        (entries) => alive && setLoaded({ companyId, entries }),
        () => alive && setLoaded({ companyId, entries: NONE }),
      );
    };
    load();
    const unsubscribe = subscribeOutbox(load);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [companyId]);
  // What was loaded for another company is never shown, not even for one render.
  return companyId !== null && loaded.companyId === companyId ? loaded.entries : NONE;
}
