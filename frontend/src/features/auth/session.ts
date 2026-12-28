import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { saveCompanyCode } from "../../shared/companyCode";
import { CompanySuspendedError, NetworkError, SessionLostError, apiFetch } from "../../shared/api";
import { finishSignOut, isSignOutPending, signOut } from "../../shared/pendingSignOut";
import { SignInError, signInRefusal } from "../../shared/signInError";
import { SESSION_KEY, endSession, purgeData, suspendedClients } from "../../shared/queryClient";

export type Staff = {
  id: string;
  displayName: string;
  company: { id: string; name: string; code: string };
};

async function readStaff(res: Response): Promise<Staff> {
  const body: unknown = await res.json().catch(() => null);
  const { user, company } = (body ?? {}) as {
    user?: Partial<Staff>;
    company?: Partial<Staff["company"]>;
  };
  if (
    typeof user?.id !== "string" ||
    typeof user.displayName !== "string" ||
    typeof company?.id !== "string" ||
    typeof company.name !== "string" ||
    typeof company.code !== "string"
  ) {
    throw new Error("unexpected response");
  }
  return {
    id: user.id,
    displayName: user.displayName,
    company: { id: company.id, name: company.name, code: company.code },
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
    retry: (count, e) => !(e instanceof CompanySuspendedError) && count < 1,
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
        return await readStaff(res);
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
  return useMutation<
    Staff,
    SignInError,
    { companyCode: string; username: string; password: string }
  >({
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
          return await readStaff(res);
        } catch {
          throw new SignInError("genericError");
        }
      }
      throw await signInRefusal(res);
    },
    onSuccess: async (staff) => {
      saveCompanyCode(staff.company.code);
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
