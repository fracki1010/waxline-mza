import { focusManager, onlineManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../shared/messages";
import { SIGN_OUT_KEY } from "../../shared/pendingSignOut";
import { start } from "../../start";
import { panelMessages } from "./messages";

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
const SIGN_IN = "POST /api/admin/auth/sign-in";
const SIGN_OUT = "POST /api/admin/auth/sign-out";
const signedIn = () => json(200, ADMIN);
const signedOut = () => err(401, "UNAUTHENTICATED");
const down = () => {
  throw new TypeError("offline");
};
const SLOW = { timeout: 3000 }; // /me retries once after 500 ms
const count = (key: string) => calls.filter((c) => c === key).length;

const open = (path: string) => act(async () => void (root = start(path, container)));
const panelForm = () => screen.findByRole("heading", { name: panelMessages.signInTitle }, SLOW);
const panelHome = () => screen.findByRole("heading", { name: panelMessages.companiesTitle }, SLOW);
const username = () => screen.getByLabelText<HTMLInputElement>(messages.usernameLabel);
const password = () => screen.getByLabelText<HTMLInputElement>(messages.passwordLabel);
const submit = () => fireEvent.submit(username().form!);
const fill = () => {
  fireEvent.change(username(), { target: { value: "duena" } });
  fireEvent.change(password(), { target: { value: "a good password" } });
};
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

  it.each(["/admin", "/admin/", "/admin/empresas"])("%s is the panel", async (path) => {
    // The staff app would send this pending sign-out as soon as it starts.
    localStorage.setItem(SIGN_OUT_KEY, "1");
    routes[ME] = signedOut;
    await open(path);
    await panelForm();
    expect(document.title).toBe(panelMessages.documentTitle);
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

it("keeps nothing on the device from sign-in to sign-out", async () => {
  const store = vi.spyOn(Storage.prototype, "setItem");
  routes[ME] = signedOut;
  routes[SIGN_IN] = signedIn;
  routes[SIGN_OUT] = () => json(204);
  await open("/admin");
  await panelForm();
  fill();
  submit();
  await panelHome();
  fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
  await panelForm();
  expect(password().value).toBe("");
  expect(openDb).not.toHaveBeenCalled();
  expect(store).not.toHaveBeenCalled();
});

describe("signing in", () => {
  beforeEach(async () => {
    routes[ME] = signedOut;
    await open("/admin");
    await panelForm();
  });

  it("sends only the username and password, once for a double tap", async () => {
    const seen: unknown[] = [];
    routes[SIGN_IN] = ({ body, headers }) => {
      seen.push(body, headers.get("X-Company-Id"));
      return signedIn();
    };
    expect(screen.queryByLabelText(messages.companyCodeLabel)).toBeNull();
    fill();
    submit();
    submit();
    const home = await panelHome();
    expect(document.activeElement).toBe(home);
    expect(seen).toEqual([{ username: "duena", password: "a good password" }, null]);
    await expectAccessible();
  });

  it.each([
    ["wrong", () => err(401, "INVALID_CREDENTIALS"), panelMessages.wrongCredentials, ""],
    ["locked", () => err(429, "LOCKED"), messages.locked, ""],
    ["busy", () => err(429, "TOO_MANY_REQUESTS"), messages.serverBusy, "a good password"],
    ["missing", () => err(400, "VALIDATION_ERROR"), panelMessages.validationRequired, null],
    ["offline", down, panelMessages.offline, "a good password"],
    ["failure", () => json(500), messages.genericError, "a good password"],
    ["odd answer", () => json(200, {}), messages.genericError, "a good password"],
  ])("explains %s", async (name, handler, text, kept) => {
    routes[SIGN_IN] = handler;
    fill();
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(text);
    expect(username().value).toBe("duena");
    if (kept !== null) expect(password().value).toBe(kept);
    // Wrong credentials lead back to the password, anything else to the message.
    expect(document.activeElement).toBe(name === "wrong" ? password() : alert);
    // One attempt is one request: a silent retry would use up the attempts before the lockout.
    expect(count(SIGN_IN)).toBe(1);
    await expectAccessible();
    // The form still works.
    routes[SIGN_IN] = signedIn;
    fill();
    submit();
    await panelHome();
  });

  it.each([
    ["username", { target: { value: " " } }, { target: { value: "a good password" } }, username],
    ["password", { target: { value: "duena" } }, { target: { value: "" } }, password],
  ])("points at the empty %s", async (_name, user, pass, empty) => {
    routes[SIGN_IN] = () => err(400, "VALIDATION_ERROR");
    fireEvent.change(username(), user);
    fireEvent.change(password(), pass);
    submit();
    const alert = await screen.findByRole("alert");
    expect(document.activeElement).toBe(empty());
    const marked = [username(), password()].filter((i) => i.getAttribute("aria-invalid"));
    expect(marked).toEqual([empty()]);
    expect(empty().getAttribute("aria-describedby")).toBe(alert.id);
  });

  it("shows and hides the password", () => {
    fireEvent.click(screen.getByRole("button", { name: messages.showPassword }));
    expect(password().type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: messages.hidePassword }));
    expect(password().type).toBe("password");
  });
});

describe("without connection", () => {
  it("says so when opening, and loads on retry", async () => {
    onlineManager.setOnline(false);
    routes[ME] = down;
    await open("/admin");
    expect((await screen.findByRole("alert", {}, SLOW)).textContent).toBe(panelMessages.offline);
    await expectAccessible();
    routes[ME] = signedIn;
    fireEvent.click(screen.getByRole("button", { name: messages.retryButton }));
    await panelHome();
  });

  it("does not call a server failure a connection problem", async () => {
    routes[ME] = () => json(500);
    await open("/admin");
    expect((await screen.findByRole("alert", {}, SLOW)).textContent).toBe(messages.genericError);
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
    routes[SIGN_OUT] = () => json(204);
    fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
    await panelForm();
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
    await panelForm();
  });

  it("closes a panel brought back by the browser's Back button", async () => {
    const event = Object.assign(new Event("pageshow"), { persisted: true });
    act(() => void window.dispatchEvent(event));
    await waitFor(() => expect(count(ME)).toBe(2));
    await panelForm();
  });
});
