import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { saveLastCompanyId } from "../../shared/lastCompany";
import {
  CompanySuspendedError,
  NetworkError,
  PanelSessionError,
  SessionLostError,
  apiFetch,
} from "../../shared/api";
import { goTo } from "../../shared/navigate";
import { persister } from "../../shared/persist";
import { finishSignOut, isSignOutPending, signOut } from "../../shared/pendingSignOut";
import { SignInError, signInRefusal } from "../../shared/signInError";
import { SESSION_KEY, endSession, purgeData, suspendedClients } from "../../shared/queryClient";

export type Staff = {
  id: string;
  displayName: string;
  company: { id: string; name: string };
};

// A super admin's answer carries `admin` instead of a user and a company.
const isAdminAnswer = (body: unknown): boolean =>
  typeof (body as { admin?: { id?: unknown } } | null)?.admin?.id === "string";

function readStaff(body: unknown): Staff {
  const { user, company } = (body ?? {}) as {
    user?: Partial<Staff>;
    company?: Partial<Staff["company"]>;
  };
  if (
    typeof user?.id !== "string" ||
    typeof user.displayName !== "string" ||
    typeof company?.id !== "string" ||
    typeof company.name !== "string"
  ) {
    throw new Error("unexpected response");
  }
  return {
    id: user.id,
    displayName: user.displayName,
    company: { id: company.id, name: company.name },
  };
}

// Data is null when signed out: a 401 is an answer here, not an error.
export function useSession() {
  const client = useQueryClient();
  return useQuery<Staff | null>({
    queryKey: SESSION_KEY,
    // Always revalidate on focus/reconnect: a stale tab must learn about a sign-out elsewhere.
    staleTime: 0,
    refetchOnMount: false, // later observers (Home) must not trigger a second request
    retry: (count, e) =>
      !(e instanceof CompanySuspendedError || e instanceof PanelSessionError) && count < 1,
    retryDelay: 500,
    queryFn: async () => {
      // The server may still hold the session that was signed out here: it must not come back.
      if (isSignOutPending()) {
        purgeData(client);
        return null;
      }
      try {
        const res = await apiFetch("/api/auth/me");
        if (!res.ok) throw new Error(`me ${res.status}`);
        const body: unknown = await res.json().catch(() => null);
        if (isAdminAnswer(body)) {
          // Not staff: nothing of an earlier staff session may stay, here or in the saved copy.
          suspendedClients.delete(client);
          // The copy goes first: a null session shows the sign-in form until the error arrives.
          await persister.removeClient();
          purgeData(client);
          client.setQueryData(SESSION_KEY, null);
          throw new PanelSessionError();
        }
        return readStaff(body);
      } catch (e) {
        if (e instanceof SessionLostError) {
          purgeData(client);
          return null;
        }
        // Only a 200 or a 401 ends the suspension: being offline must not bring the app back.
        // The flag itself is set and cleared in the QueryCache callbacks, which a cancelled fetch skips.
        if (!(e instanceof CompanySuspendedError) && suspendedClients.has(client)) {
          throw new CompanySuspendedError();
        }
        throw e;
      }
    },
  });
}

export function useSignIn() {
  const client = useQueryClient();
  return useMutation<Staff | null, SignInError, { username: string; password: string }>({
    mutationFn: async (credentials) => {
      let res: Response;
      try {
        // First, so its answer cannot clear the cookie this sign-in is about to get.
        if (isSignOutPending()) await finishSignOut();
        res = await apiFetch(
          "/api/auth/sign-in",
          { method: "POST", body: JSON.stringify(credentials) },
          { expectSessionLoss: false },
        );
      } catch (e) {
        throw new SignInError(
          e instanceof CompanySuspendedError
            ? "suspendedText"
            : e instanceof NetworkError
              ? "offline"
              : "genericError",
        );
      }
      if (res.ok) {
        try {
          const body: unknown = await res.json().catch(() => null);
          // null: a super admin, who belongs in the panel.
          return isAdminAnswer(body) ? null : readStaff(body);
        } catch {
          throw new SignInError("genericError");
        }
      }
      throw await signInRefusal(res);
    },
    onSuccess: async (staff) => {
      if (staff === null) {
        await endSession(client);
        goTo("/admin");
        // Pending until the browser has left, so the form shows no error and cannot send again.
        return new Promise<never>(() => {});
      }
      saveLastCompanyId(staff.company.id);
      await client.cancelQueries({ queryKey: SESSION_KEY });
      purgeData(client);
      client.setQueryData(SESSION_KEY, staff);
    },
  });
}

// Whatever the request does, local state is wiped: signing out must never leave data behind.
// When the server did not confirm, the sign-in screen says so and the sync worker keeps trying.
export function useSignOut() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: signOut,
    onSettled: () => endSession(client),
  });
}
