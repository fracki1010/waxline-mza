import { dehydrate, focusManager, onlineManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../shared/messages";
import { goTo } from "../../shared/navigate";
import { SIGN_OUT_KEY } from "../../shared/pendingSignOut";
import { CACHE_BUSTER, persister } from "../../shared/persist";
import { SESSION_KEY, createQueryClient } from "../../shared/queryClient";
import { start } from "../../start";
import { panelMessages } from "./messages";

vi.mock("../../shared/navigate", () => ({ goTo: vi.fn() }));

type Handler = (req: { body: unknown; headers: Headers }) => Response | Promise<Response>;
let routes: Record<string, Handler>;
let calls: string[];
let container: HTMLElement;
let root: Root | undefined;
const openDb = vi.fn();

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const err = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const ADMIN = { user: { id: "a1", displayName: "Dueña" } };
const ME = "GET /api/admin/auth/me";
const SIGN_OUT = "POST /api/admin/auth/sign-out";
const signedIn = () => json(200, ADMIN);
const signedOut = () => err(401, "UNAUTHENTICATED");
const down = () => {
  throw new TypeError("offline");
};
const SLOW = { timeout: 3000 }; // /me retries once after 500 ms
const count = (key: string) => calls.filter((c) => c === key).length;

const open = (path: string) => act(async () => void (root = start(path, container)));
// The panel has no form: without a session it hands over to the one sign-in at "/".
const toSignIn = () => waitFor(() => expect(goTo).toHaveBeenCalledWith("/"), SLOW);
const panelHome = () => screen.findByRole("heading", { name: panelMessages.companiesTitle }, SLOW);
const expectAccessible = async () => {
  expect(document.querySelectorAll("main")).toHaveLength(1);
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  // jsdom computes no colours, so contrast needs a real browser.
  const rules = { "color-contrast": { enabled: false } };
  expect((await axe.run(container, { rules })).violations.map((v) => v.id)).toEqual([]);
};

beforeEach(() => {
  localStorage.clear();
  document.title = "";
  routes = { "GET /api/admin/companies": () => json(200, { companies: [] }) };
  calls = [];
  vi.mocked(goTo).mockClear();
  root = undefined;
  container = document.body.appendChild(document.createElement("div"));
  openDb.mockReset().mockImplementation(() => {
    throw new Error("no IndexedDB here");
  });
  vi.stubGlobal("indexedDB", { open: openDb });
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push(key);
    const handler = routes[key];
    if (!handler) throw new TypeError(`unrouted ${key}`);
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    return handler({ body, headers: new Headers(init?.headers) });
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  cleanup();
  container.remove();
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("which app an address opens", () => {
  it.each(["/", "/index.html", "/administrar", "/x/admin"])("%s is the staff app", async (path) => {
    routes["GET /api/auth/me"] = signedOut;
    await open(path);
    await screen.findByRole("heading", { name: messages.signInTitle }, SLOW);
    expect(screen.queryByText(panelMessages.area)).toBeNull();
    expect(calls.filter((c) => c.includes("/api/admin"))).toEqual([]);
  });

  it("opens the panel even when the saved copy says signed out", async () => {
    const saved = createQueryClient();
    saved.setQueryData(SESSION_KEY, null);
    vi.spyOn(persister, "restoreClient").mockResolvedValue({
      timestamp: Date.now(),
      buster: CACHE_BUSTER,
      clientState: dehydrate(saved),
    });
    routes["GET /api/auth/me"] = () => json(200, { admin: ADMIN.user });
    await open("/");
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/admin"), SLOW);
  });

  it.each(["/admin", "/admin/", "/admin/empresas"])("%s is the panel", async (path) => {
    // The staff app would send this pending sign-out as soon as it starts.
    localStorage.setItem(SIGN_OUT_KEY, "1");
    routes[ME] = signedOut;
    await open(path);
    await toSignIn();
    expect(document.title).toBe(panelMessages.documentTitle);
    // Loading while the browser leaves, never a form of its own.
    expect(screen.getByRole("status").textContent).toBe(messages.loading);
    expect(screen.queryByLabelText(messages.usernameLabel)).toBeNull();
    expect(vi.mocked(goTo).mock.calls.every(([path]) => path === "/")).toBe(true);
    // Neither the staff session nor the offline queue of this device is touched.
    expect(calls).toEqual([ME]);
  });

  it("says so when the panel itself cannot be downloaded", async () => {
    vi.doMock("./PanelApp", () => {
      throw new Error("chunk gone");
    });
    vi.resetModules();
    try {
      const { start: fresh } = await import("../../start");
      act(() => void (root = fresh("/admin", container)));
      // Something is on screen while the panel downloads.
      expect(screen.getByRole("status").textContent).toBe(messages.loading);
      expect((await screen.findByRole("alert", {}, SLOW)).textContent).toBe(messages.offline);
      expect(screen.getByRole("button", { name: messages.retryButton })).toBeTruthy();
      await expectAccessible();
    } finally {
      vi.doUnmock("./PanelApp");
      vi.resetModules();
    }
  });
});

it("keeps nothing on the device from opening to sign-out, and leaves for the one sign-in", async () => {
  const store = vi.spyOn(Storage.prototype, "setItem");
  routes[ME] = signedIn;
  routes[SIGN_OUT] = () => json(204);
  await open("/admin");
  await panelHome();
  expect(goTo).not.toHaveBeenCalled();
  await expectAccessible();
  fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
  await toSignIn();
  expect(openDb).not.toHaveBeenCalled();
  expect(store).not.toHaveBeenCalled();
});

describe("without connection", () => {
  it("says so when opening, and loads on retry", async () => {
    onlineManager.setOnline(false);
    routes[ME] = down;
    await open("/admin");
    expect((await screen.findByRole("alert", {}, SLOW)).textContent).toBe(panelMessages.offline);
    expect(goTo).not.toHaveBeenCalled();
    await expectAccessible();
    routes[ME] = signedIn;
    fireEvent.click(screen.getByRole("button", { name: messages.retryButton }));
    await panelHome();
  });

  it("does not call a server failure a connection problem", async () => {
    routes[ME] = () => json(500);
    await open("/admin");
    expect((await screen.findByRole("alert", {}, SLOW)).textContent).toBe(messages.genericError);
    expect(goTo).not.toHaveBeenCalled();
  });

  it.each([
    ["there is no connection", down],
    ["the server fails", () => err(500, "INTERNAL_ERROR")],
  ])("does not pretend to have signed out when %s", async (_case, answer) => {
    routes[ME] = signedIn;
    routes[SIGN_OUT] = answer;
    await open("/admin");
    await panelHome();
    fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
    expect((await screen.findByRole("alert")).textContent).toContain(panelMessages.signOutFailed);
    await expectAccessible();
    expect(goTo).not.toHaveBeenCalled();
    routes[SIGN_OUT] = () => json(204);
    fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
    await toSignIn();
    expect(count(SIGN_OUT)).toBe(2);
  });
});

describe("a session that ended elsewhere", () => {
  beforeEach(async () => {
    routes[ME] = signedIn;
    await open("/admin");
    await panelHome();
    routes[ME] = signedOut;
  });

  it("closes the panel when the tab is used again", async () => {
    act(() => focusManager.setFocused(true));
    await toSignIn();
  });

  it("closes the panel when a request finds the session ended", async () => {
    routes["GET /api/admin/activity"] = signedOut;
    fireEvent.click(screen.getByRole("button", { name: panelMessages.activityTitle }));
    await toSignIn();
  });

  it("closes a panel brought back by the browser's Back button", async () => {
    const event = Object.assign(new Event("pageshow"), { persisted: true });
    act(() => void window.dispatchEvent(event));
    await waitFor(() => expect(count(ME)).toBe(2));
    await toSignIn();
  });
});
