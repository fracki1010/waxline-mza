import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NetworkError, SessionLostError, apiFetch } from "../../shared/api";
import { SignInError, signInRefusal } from "../../shared/signInError";

export type Admin = { id: string; displayName: string };

export const PANEL_SESSION = ["panel-session"] as const;

async function readAdmin(res: Response): Promise<Admin> {
  const body: unknown = await res.json().catch(() => null);
  const user = (body as { user?: Partial<Admin> } | null)?.user;
  if (typeof user?.id !== "string" || typeof user.displayName !== "string") {
    throw new Error("unexpected response");
  }
  return { id: user.id, displayName: user.displayName };
}

// Data is null when signed out: a 401 is an answer here, not an error.
export function usePanelSession() {
  return useQuery<Admin | null>({
    queryKey: PANEL_SESSION,
    retry: 1,
    retryDelay: 500,
    queryFn: async () => {
      try {
        const res = await apiFetch("/api/admin/auth/me");
        if (!res.ok) throw new Error(`me ${res.status}`);
        return await readAdmin(res);
      } catch (e) {
        if (e instanceof SessionLostError) return null;
        throw e;
      }
    },
  });
}

export function usePanelSignIn() {
  const client = useQueryClient();
  return useMutation<Admin, SignInError, { username: string; password: string }>({
    mutationFn: async (credentials) => {
      try {
        const res = await apiFetch(
          "/api/admin/auth/sign-in",
          { method: "POST", body: JSON.stringify(credentials) },
          { expectSessionLoss: false },
        );
        if (!res.ok) throw await signInRefusal(res);
        return await readAdmin(res);
      } catch (e) {
        if (e instanceof SignInError) throw e;
        throw new SignInError(e instanceof NetworkError ? "offline" : "genericError");
      }
    },
    onSuccess: async (admin) => {
      await client.cancelQueries({ queryKey: PANEL_SESSION });
      client.setQueryData(PANEL_SESSION, admin);
    },
  });
}

// Unlike the staff app, the panel stays open until the server confirms: this session controls every
// company, and the device has nowhere to remember a sign-out that is still to be sent.
export function usePanelSignOut() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await apiFetch("/api/admin/auth/sign-out", { method: "POST" });
      if (!res.ok) throw new Error(`sign-out ${res.status}`);
    },
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: PANEL_SESSION });
      client.setQueryData(PANEL_SESSION, null);
    },
  });
}
