import { useSyncExternalStore } from "react";
import { apiFetch } from "./api";

// The session cookie is HttpOnly: only the server can end it. A sign-out it has not confirmed is
// remembered here, across restarts, so the old session is never read or used again on this device.
export const SIGN_OUT_KEY = "waxline-sign-out-pending";
let unstored = false; // stands in when storage is blocked or full
const listeners = new Set<() => void>();

export function isSignOutPending(): boolean {
  try {
    return unstored || localStorage.getItem(SIGN_OUT_KEY) !== null;
  } catch {
    return unstored;
  }
}

function setPending(value: boolean): void {
  unstored = false;
  try {
    if (value) localStorage.setItem(SIGN_OUT_KEY, "1");
    else localStorage.removeItem(SIGN_OUT_KEY);
  } catch {
    unstored = value;
  }
  listeners.forEach((l) => l());
}

let running: Promise<void> | null = null;

// Shared by every caller: a late answer to a second request would clear the cookie of a new sign-in.
// A 401 means the session is already gone.
export function finishSignOut(): Promise<void> {
  running ??= (async () => {
    const res = await apiFetch(
      "/api/auth/sign-out",
      { method: "POST" },
      { expectSessionLoss: false },
    );
    if (!res.ok && res.status !== 401) throw new Error(`sign-out ${res.status}`);
    setPending(false);
  })().finally(() => {
    running = null;
  });
  return running;
}

// Remembered before the request, so closing the app halfway does not undo it.
export function signOut(): Promise<void> {
  setPending(true);
  return finishSignOut();
}

export function useSignOutPending(): boolean {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    isSignOutPending,
  );
}
