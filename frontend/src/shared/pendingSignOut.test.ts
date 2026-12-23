import { afterEach, expect, it, vi } from "vitest";
import { finishSignOut, isSignOutPending, signOut } from "./pendingSignOut";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("still remembers the sign-out while the app is open when storage is blocked", async () => {
  const blocked = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("offline")));
  await expect(signOut()).rejects.toThrow();
  expect(isSignOutPending()).toBe(true);
  vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
  await finishSignOut();
  expect(isSignOutPending()).toBe(false);
});

it("remembers the sign-out before the request is answered", async () => {
  let answer!: (r: Response) => void;
  vi.stubGlobal("fetch", () => new Promise<Response>((r) => (answer = r)));
  const done = signOut();
  expect(localStorage.length).toBe(1);
  expect(isSignOutPending()).toBe(true);
  answer(new Response(null, { status: 204 }));
  await done;
  expect(isSignOutPending()).toBe(false);
});
