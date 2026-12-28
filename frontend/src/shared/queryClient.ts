import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { CompanyMismatchError, CompanySuspendedError, SessionLostError } from "./api";
import { getCompanyId, setCompanyId } from "./currentCompany";
import { SIGN_OUT_KEY, isSignOutPending } from "./pendingSignOut";
import { persister } from "./persist";

export const SESSION_KEY = ["session"] as const;

// A query without data loses its error when it refetches, so the suspension is remembered here to
// survive a later /me that fails for another reason (offline, 5xx).
export const suspendedClients = new WeakSet<QueryClient>();

// Drops every cached entry except the session itself, so no staff data survives a session change.
export function purgeData(client: QueryClient): void {
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
}

// Signed-out state: session is null and all other cached data is gone, including the copy kept in
// IndexedDB. The session entry stays (as null) so mounted observers keep working. In-flight /me
// requests are cancelled first so a late answer cannot resurrect the old session.
export async function endSession(client: QueryClient): Promise<void> {
  await client.cancelQueries({ queryKey: SESSION_KEY });
  suspendedClients.delete(client);
  client.setQueryData(SESSION_KEY, null);
  purgeData(client);
  await persister.removeClient();
}

// The server says this device claims another company than its session: cached data must not be shown
// and the session is read again to learn which company is real. A purged query is rebuilt and may meet
// the same 409, so only the first mismatch purges, and a /me already running is never restarted.
export function recheckSession(client: QueryClient): void {
  const session = client.getQueryState(SESSION_KEY);
  if (!session?.isInvalidated) {
    purgeData(client);
  } else if (session.fetchStatus !== "idle") {
    return;
  }
  void client.invalidateQueries({ queryKey: SESSION_KEY });
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    // A 401 from any /api/ call mid-session means the session is gone.
    // A suspension is shown by the session query's own error. The session query meeting it only drops
    // the data: it must not read the session again, that would loop.
    queryCache: new QueryCache({
      // A fetch cancelled by sign-out skips both callbacks, so a late answer cannot change the flag.
      // This covers a 200 and the null of a 401.
      onSuccess: (_data, query) => {
        if (query.queryKey[0] === SESSION_KEY[0]) suspendedClients.delete(client);
      },
      onError: (e, query) => {
        if (e instanceof SessionLostError) void endSession(client);
        if (e instanceof CompanyMismatchError) recheckSession(client);
        if (e instanceof CompanySuspendedError) {
          if (query.queryKey[0] === SESSION_KEY[0]) {
            suspendedClients.add(client);
            purgeData(client);
          } else recheckSession(client);
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (e) => {
        if (e instanceof SessionLostError) void endSession(client);
        if (e instanceof CompanyMismatchError || e instanceof CompanySuspendedError) {
          recheckSession(client);
        }
      },
    }),
    // gcTime 0 drops mutation variables (the password) as soon as nothing observes them.
    // networkMode "always": the default would pause a mutation while the browser reports offline,
    // so sign-in would spin forever and sign-out would never wipe local state. Failures surface
    // as NetworkError instead.
    defaultOptions: {
      queries: { retry: false },
      mutations: { gcTime: 0, retry: false, networkMode: "always" },
    },
  });
  // While signed out, a mounted observer can re-register its query during the render that follows
  // sign-out. Such a stray is removed as soon as it appears, so it is never cached or persisted.
  client.getQueryCache().subscribe((event) => {
    // Runs synchronously inside the update, so it is done before any observer renders. Going from no
    // company to one never purges: at start-up the persisted data may arrive before the session.
    if (event.query.queryKey[0] === SESSION_KEY[0]) {
      const next =
        (event.query.state.data as { company?: { id: string } } | null | undefined)?.company?.id ??
        null;
      const previous = getCompanyId();
      if (previous !== null && next !== null && next !== previous) purgeData(client);
      setCompanyId(next);
    }
    if (event.type !== "added" || event.query.queryKey[0] === SESSION_KEY[0]) return;
    if (client.getQueryData(SESSION_KEY) === null) client.getQueryCache().remove(event.query);
  });
  // The app was closed before the sign-out was confirmed: the saved copy must not bring it back.
  if (isSignOutPending()) void endSession(client);
  // Fires only when another tab changed it: that tab's sign-out ends this one too.
  window.addEventListener("storage", (e) => {
    if (e.key === SIGN_OUT_KEY && e.newValue !== null) void endSession(client);
  });
  return client;
}
