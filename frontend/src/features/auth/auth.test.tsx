import {
  MutationObserver,
  QueryClientProvider,
  QueryClient,
  dehydrate,
  focusManager,
  hydrate,
} from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { PanelSessionError, apiFetch } from "../../shared/api";
import { messages } from "../../shared/messages";
import { goTo } from "../../shared/navigate";
import { finishSignOut } from "../../shared/pendingSignOut";
import { persister } from "../../shared/persist";
import { SESSION_KEY, createQueryClient } from "../../shared/queryClient";

vi.mock("../../shared/navigate", () => ({ goTo: vi.fn() }));

type Handler = (req: { body: unknown }) => Response | Promise<Response>;
let routes: Record<string, Handler>;
let calls: string[];
let client: QueryClient;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
  });
const err = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const USER = { id: "1", displayName: "Ana" };
const COMPANY = { id: "c1", name: "Lavadero Uno" };
const BODY = { user: USER, company: COMPANY };
const ME = () => json(200, BODY);
const NO_SESSION = () => err(401, "UNAUTHENTICATED");
const offline = () => {
  throw new TypeError("offline");
};
const SLOW = { timeout: 3000 }; // /me retries once after 500 ms
const count = (key: string) => calls.filter((c) => c === key).length;

function gate() {
  let release!: (r: Response) => void;
  const promise = new Promise<Response>((r) => (release = r));
  return { promise, release: (r: Response) => act(async () => release(r)) };
}
const tick = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));

beforeEach(() => {
  localStorage.clear();
  routes = {};
  calls = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    calls.push(key);
    // Home loads today's agenda; an empty day is the default answer for it.
    const handler =
      routes[key] ??
      (path.startsWith("/api/appointments?") ? () => json(200, { appointments: [] }) : undefined);
    if (!handler) return Promise.reject(new Error(`unrouted ${key}`));
    return handler({ body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
  });
  client = createQueryClient();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  focusManager.setFocused(undefined);
});

const mount = (strict = false) => {
  const tree: ReactNode = (
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
};

const submit = (user = "ana", pass = "secret-pass") => {
  fireEvent.change(screen.getByLabelText(messages.usernameLabel), { target: { value: user } });
  fireEvent.change(screen.getByLabelText(messages.passwordLabel), { target: { value: pass } });
  fireEvent.click(screen.getByRole("button", { name: messages.signInButton }));
};
const signedOut = async () => {
  routes["GET /api/auth/me"] = NO_SESSION;
  mount();
  await screen.findByLabelText(messages.usernameLabel);
};
const signedIn = async (strict = false) => {
  routes["GET /api/auth/me"] = ME;
  mount(strict);
  await screen.findByText(messages.welcome("Ana"));
};
const refetchMe = () => client.refetchQueries({ queryKey: SESSION_KEY });
const signOutClick = () =>
  fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
const expectSignIn = async () =>
  expect(await screen.findByLabelText(messages.usernameLabel)).toBeInTheDocument();

describe("session guard", () => {
  it("shows a loading status while /me is pending", async () => {
    const g = gate();
    routes["GET /api/auth/me"] = () => g.promise;
    mount();
    await waitFor(() => expect(count("GET /api/auth/me")).toBe(1));
    expect(screen.getByRole("status")).toBeInTheDocument();
    await g.release(NO_SESSION());
    await expectSignIn();
    expect(screen.queryByText(messages.loading)).not.toBeInTheDocument();
  });

  it("shows sign-in on 401 without a session-lost message (AC4)", async () => {
    await signedOut();
    expect(screen.queryByText(messages.sessionExpired)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(client.getQueryData(SESSION_KEY)).toBeNull();
  });

  it("shows the name when already signed in (StrictMode)", async () => {
    await signedIn(true);
    expect(count("GET /api/auth/me")).toBeGreaterThanOrEqual(1);
  });

  it("shows a retry state on first-load network failure, and retry works", async () => {
    routes["GET /api/auth/me"] = offline;
    mount();
    expect(await screen.findByText(messages.offline, undefined, SLOW)).toBeInTheDocument();
    routes["GET /api/auth/me"] = ME;
    fireEvent.click(screen.getByRole("button", { name: messages.retryButton }));
    expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
  });

  it.each([
    ["a 500", () => err(500, "INTERNAL_ERROR")],
    ["a 200 with an empty object", () => json(200, {})],
    ["a 200 without a company", () => json(200, { user: USER })],
    [
      "a 200 with a company missing its name",
      () => json(200, { user: USER, company: { id: "c1" } }),
    ],
    ["a 200 that is not JSON", () => new Response("<html>", { status: 200 })],
  ])("shows a generic error with retry on %s", async (_n, handler) => {
    routes["GET /api/auth/me"] = handler;
    mount();
    expect(await screen.findByText(messages.genericError, undefined, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: messages.retryButton })).toBeInTheDocument();
  });

  it("retries /me once: a dropped request then success shows the app", async () => {
    let n = 0;
    routes["GET /api/auth/me"] = () => (n++ === 0 ? offline() : ME());
    mount();
    expect(await screen.findByText(messages.welcome("Ana"), undefined, SLOW)).toBeInTheDocument();
    expect(n).toBe(2);
  });

  it("does not retry a 401", async () => {
    await signedOut();
    await tick();
    expect(count("GET /api/auth/me")).toBe(1);
  });

  it.each([
    ["a network failure", offline],
    ["a 500", () => err(500, "INTERNAL_ERROR")],
  ])("keeps the app visible when a background refetch fails with %s", async (_n, handler) => {
    await signedIn(true);
    routes["GET /api/auth/me"] = handler;
    await act(async () => void (await refetchMe()));
    await tick();
    expect(client.getQueryState(SESSION_KEY)?.status).toBe("error");
    expect(screen.getByText(messages.welcome("Ana"))).toBeInTheDocument();
    expect(screen.queryByText(messages.retryButton)).not.toBeInTheDocument();
  });

  it("refetches /me on focus (stale tab) and returns to sign-in on 401", async () => {
    await signedIn();
    routes["GET /api/auth/me"] = NO_SESSION;
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await expectSignIn();
    expect(count("GET /api/auth/me")).toBe(2);
  });

  it("purges other cached data when /me answers 401", async () => {
    await signedIn();
    client.setQueryData(["private"], { secret: 1 });
    routes["GET /api/auth/me"] = NO_SESSION;
    await act(async () => void (await refetchMe()));
    await expectSignIn();
    expect(client.getQueryData(["private"])).toBeUndefined();
  });

  it("revalidates the session when a page is restored from the bfcache", async () => {
    await signedIn();
    routes["GET /api/auth/me"] = NO_SESSION;
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    });
    await tick();
    expect(count("GET /api/auth/me")).toBe(1);
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    await expectSignIn();
    expect(count("GET /api/auth/me")).toBe(2);
  });

  it("stops listening to pageshow after unmount", async () => {
    routes["GET /api/auth/me"] = ME;
    const view = mount();
    await screen.findByText(messages.welcome("Ana"));
    view.unmount();
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await tick();
    expect(count("GET /api/auth/me")).toBe(1);
  });

  it("falls back to sign-in when another query hits a 401 mid-session", async () => {
    routes["GET /api/other"] = NO_SESSION;
    await signedIn();
    client.setQueryData(["private"], { secret: 1 });
    await act(async () => {
      await client
        .fetchQuery({ queryKey: ["x"], queryFn: () => apiFetch("/api/other") })
        .catch(() => {});
    });
    await expectSignIn();
    expect(client.getQueryData(["private"])).toBeUndefined();
  });

  it("falls back to sign-in when a mutation hits a 401 mid-session", async () => {
    routes["POST /api/other"] = NO_SESSION;
    await signedIn();
    await act(async () => {
      await new MutationObserver(client, {
        mutationFn: () => apiFetch("/api/other", { method: "POST" }),
      })
        .mutate()
        .catch(() => {});
    });
    await expectSignIn();
  });
});

describe("races with an in-flight /me", () => {
  it("(a) a late /me 200 after sign-out stays signed out", async () => {
    await signedIn();
    const g = gate();
    routes["GET /api/auth/me"] = () => g.promise;
    routes["POST /api/auth/sign-out"] = () => json(204);
    void act(() => void refetchMe());
    signOutClick();
    await expectSignIn();
    await g.release(ME());
    await tick();
    expect(screen.queryByText(messages.welcome("Ana"))).not.toBeInTheDocument();
    expect(client.getQueryData(SESSION_KEY)).toBeNull();
  });

  it("(b) a late /me 401 after sign-in stays signed in", async () => {
    const g = gate();
    routes["GET /api/auth/me"] = () => g.promise;
    mount();
    await waitFor(() => expect(count("GET /api/auth/me")).toBe(1));
    routes["POST /api/auth/sign-in"] = () => json(200, BODY);
    await g.release(NO_SESSION());
    await expectSignIn();
    const g2 = gate();
    routes["GET /api/auth/me"] = () => g2.promise;
    void act(() => void refetchMe());
    await waitFor(() => expect(count("GET /api/auth/me")).toBe(2));
    submit();
    expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
    await g2.release(NO_SESSION());
    await tick();
    expect(screen.getByText(messages.welcome("Ana"))).toBeInTheDocument();
  });

  it("(c) a late /me 200 after a mid-session 401 elsewhere stays signed out", async () => {
    routes["GET /api/other"] = NO_SESSION;
    await signedIn();
    const g = gate();
    routes["GET /api/auth/me"] = () => g.promise;
    void act(() => void refetchMe());
    await act(async () => {
      await client
        .fetchQuery({ queryKey: ["x"], queryFn: () => apiFetch("/api/other") })
        .catch(() => {});
    });
    await expectSignIn();
    await g.release(ME());
    await tick();
    expect(screen.queryByText(messages.welcome("Ana"))).not.toBeInTheDocument();
  });
});

describe("sign-in", () => {
  it("renders an accessible form", async () => {
    await signedOut();
    expect(screen.queryByLabelText(/c[oó]digo/i)).toBeNull();
    const user = screen.getByLabelText(messages.usernameLabel);
    const pass = screen.getByLabelText(messages.passwordLabel);
    expect(user).toHaveAttribute("name", "username");
    expect(user).toHaveAttribute("autocomplete", "username");
    expect(user).toHaveAttribute("autocapitalize", "none");
    expect(user).toHaveAttribute("autocorrect", "off");
    expect(user).toHaveAttribute("spellcheck", "false");
    expect(pass).toHaveAttribute("name", "password");
    expect(pass).toHaveAttribute("autocomplete", "current-password");
    expect(pass).toHaveAttribute("type", "password");
  });

  it("signs in and shows the name (AC1), posting the body once (StrictMode)", async () => {
    routes["GET /api/auth/me"] = NO_SESSION;
    mount(true);
    await screen.findByLabelText(messages.usernameLabel);
    let body: unknown;
    routes["POST /api/auth/sign-in"] = (req) => {
      body = req.body;
      return json(200, BODY);
    };
    submit();
    expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
    expect(body).toEqual({ username: "ana", password: "secret-pass" });
    expect(count("POST /api/auth/sign-in")).toBe(1);
    expect(client.getQueryData(SESSION_KEY)).toEqual({ ...USER, company: COMPANY });
    expect(client.getMutationCache().getAll()).toHaveLength(0);
    expect(screen.queryByText(messages.sessionExpired)).not.toBeInTheDocument();
  });

  it("purges other cached data on sign-in", async () => {
    await signedOut();
    client.setQueryData(["private"], { secret: 1 });
    routes["POST /api/auth/sign-in"] = () => json(200, BODY);
    submit();
    await screen.findByText(messages.welcome("Ana"));
    expect(client.getQueryData(["private"])).toBeUndefined();
  });

  it("wrong password shows wrongCredentials, not session-lost, and clears the password (AC2)", async () => {
    await signedOut();
    routes["POST /api/auth/sign-in"] = () => err(401, "INVALID_CREDENTIALS");
    submit("ana", "bad-pass");
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.wrongCredentials);
    expect(screen.queryByText(messages.sessionExpired)).not.toBeInTheDocument();
    expect(screen.getByLabelText(messages.passwordLabel)).toHaveValue("");
    expect(screen.getByLabelText(messages.usernameLabel)).toHaveValue("ana");
  });

  it.each([
    ["locked", () => err(429, "LOCKED"), messages.locked, true],
    ["busy", () => err(429, "TOO_MANY_REQUESTS"), messages.serverBusy, false],
    ["validation", () => err(400, "VALIDATION_ERROR"), messages.validationRequired, false],
    ["server error", () => err(500, "INTERNAL_ERROR"), messages.genericError, false],
    ["forbidden origin", () => err(403, "FORBIDDEN_ORIGIN"), messages.genericError, false],
    ["unknown 429", () => err(429, "OTHER"), messages.genericError, false],
    ["garbage body", () => new Response("<html>", { status: 500 }), messages.genericError, false],
    ["gateway 502", () => new Response("<html>", { status: 502 }), messages.offline, false],
    ["network failure", offline, messages.offline, false],
    ["200 without a user", () => json(200, { nope: true }), messages.genericError, false],
    ["200 without a company", () => json(200, { user: USER }), messages.genericError, false],
  ])("maps %s to its message", async (_n, handler, text, cleared) => {
    await signedOut();
    routes["POST /api/auth/sign-in"] = handler;
    submit("ana", "keep-me");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByLabelText(messages.passwordLabel)).toHaveValue(cleared ? "" : "keep-me");
  });

  it("disables submit while pending and sends one request on same-tick double submit", async () => {
    await signedOut();
    const g = gate();
    routes["POST /api/auth/sign-in"] = () => g.promise;
    fireEvent.change(screen.getByLabelText(messages.usernameLabel), { target: { value: "ana" } });
    fireEvent.change(screen.getByLabelText(messages.passwordLabel), { target: { value: "pw" } });
    const form = screen.getByRole("button", { name: messages.signInButton }).closest("form")!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: messages.signingIn })).toHaveAttribute(
        "aria-disabled",
        "true",
      ),
    );
    fireEvent.submit(form);
    await tick();
    expect(count("POST /api/auth/sign-in")).toBe(1);
    await g.release(json(200, BODY));
    expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
  });

  it("allows a new attempt after a failure", async () => {
    await signedOut();
    routes["POST /api/auth/sign-in"] = () => err(429, "TOO_MANY_REQUESTS");
    submit();
    await screen.findByRole("alert");
    routes["POST /api/auth/sign-in"] = () => json(200, BODY);
    fireEvent.click(screen.getByRole("button", { name: messages.signInButton }));
    expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
  });

  it("survives an unmount while the request is pending", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    routes["GET /api/auth/me"] = NO_SESSION;
    const view = mount();
    await screen.findByLabelText(messages.usernameLabel);
    const g = gate();
    routes["POST /api/auth/sign-in"] = () => g.promise;
    submit();
    await waitFor(() => expect(count("POST /api/auth/sign-in")).toBe(1));
    view.unmount();
    await g.release(json(200, BODY));
    await tick();
    expect(errors).not.toHaveBeenCalled();
  });

  it("never logs the credentials", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    await signedOut();
    routes["POST /api/auth/sign-in"] = () => err(401, "INVALID_CREDENTIALS");
    submit("ana", "hunter2-secret");
    await screen.findByRole("alert");
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain("hunter2-secret");
  });
});

// One sign-in for everybody: a super admin who signs in or opens the app here is sent to the panel.
describe("a super admin session", () => {
  const ADMIN = () => json(200, { admin: { id: "a1", displayName: "Dueña" } });
  const SIGN_IN = "POST /api/auth/sign-in";

  beforeEach(() => vi.mocked(goTo).mockClear());

  it("opens the panel from /me, rendering nothing of the staff app and asking once", async () => {
    routes["GET /api/auth/me"] = ADMIN;
    mount(true);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/admin"));
    expect(screen.getByRole("status")).toHaveTextContent(messages.loading);
    expect(screen.queryByLabelText(messages.usernameLabel)).toBeNull();
    expect(screen.queryByText(messages.welcome("Ana"))).toBeNull();
    expect(vi.mocked(goTo).mock.calls.every(([path]) => path === "/admin")).toBe(true);
    await tick();
    expect(count("GET /api/auth/me")).toBe(1);
    expect(client.getQueryState(SESSION_KEY)?.error).toBeInstanceOf(PanelSessionError);
  });

  it("drops the staff data and the saved copy that were there", async () => {
    await signedIn();
    client.setQueryData(["private"], { secret: 1 });
    const removed = vi.spyOn(persister, "removeClient");
    routes["GET /api/auth/me"] = ADMIN;
    await act(async () => void (await refetchMe()));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/admin"));
    expect(client.getQueryData(SESSION_KEY)).toBeNull();
    expect(client.getQueryData(["private"])).toBeUndefined();
    expect(removed).toHaveBeenCalled();
    expect(screen.queryByText(messages.welcome("Ana"))).toBeNull();
  });

  it("never shows the sign-in form while the saved copy is being removed", async () => {
    let removed = () => {};
    vi.spyOn(persister, "removeClient").mockReturnValue(new Promise((r) => (removed = r)));
    routes["GET /api/auth/me"] = ADMIN;
    mount();
    await waitFor(() => expect(persister.removeClient).toHaveBeenCalled());
    await tick();
    expect(screen.queryByLabelText(messages.usernameLabel)).toBeNull();
    removed();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/admin"));
  });

  it("shows the sign-in form again if the session ended before the panel was reached", async () => {
    routes["GET /api/auth/me"] = ADMIN;
    mount();
    await waitFor(() => expect(goTo).toHaveBeenCalled());
    routes["GET /api/auth/me"] = NO_SESSION;
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await expectSignIn();
  });

  it("goes to the panel after signing in, keeping no staff state and no error", async () => {
    await signedOut();
    localStorage.clear();
    client.setQueryData(["private"], { secret: 1 });
    routes[SIGN_IN] = ADMIN;
    const removed = vi.spyOn(persister, "removeClient");
    submit("duena", "a good password");
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/admin"));
    expect(removed).toHaveBeenCalled();
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
    expect(client.getQueryData(SESSION_KEY)).toBeNull();
    expect(client.getQueryData(["private"])).toBeUndefined();
    // Leaving the page: no error, and the form cannot send the password again.
    expect(screen.queryByRole("alert")).toBeNull();
    const button = screen.getByRole("button", { name: messages.signingIn });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    await tick();
    expect(count(SIGN_IN)).toBe(1);
  });
});

describe("last company", () => {
  const STORAGE_KEY = "waxline-last-company";
  const signInAs = async () => {
    routes["POST /api/auth/sign-in"] = () => json(200, BODY);
    submit();
    await screen.findByText(messages.welcome("Ana"));
  };

  it("asks for no code and prefills nothing", async () => {
    await signedOut();
    expect(screen.queryByLabelText(/c[oó]digo/i)).toBeNull();
    expect(screen.getByLabelText(messages.usernameLabel)).toHaveValue("");
  });

  it("remembers the id of the company that was entered, after sign-out", async () => {
    await signedOut();
    await signInAs();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("c1");
    routes["POST /api/auth/sign-out"] = () => json(204);
    signOutClick();
    await expectSignIn();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("c1");
  });

  it.each([
    ["wrong credentials", () => err(401, "INVALID_CREDENTIALS")],
    ["a server error", () => err(500, "INTERNAL_ERROR")],
    ["a response without a company", () => json(200, { user: USER })],
    ["a network failure", offline],
  ])("is not changed by %s, and what was typed stays", async (_n, handler) => {
    localStorage.setItem(STORAGE_KEY, "c0");
    await signedOut();
    routes["POST /api/auth/sign-in"] = handler;
    submit("ana", "secret-pass");
    await screen.findByRole("alert");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("c0");
    expect(screen.getByLabelText(messages.usernameLabel)).toHaveValue("ana");
  });

  it("never stores the username or the password", async () => {
    await signedOut();
    await signInAs();
    const stored = JSON.stringify({ ...localStorage });
    expect(stored).not.toContain("secret-pass");
    expect(stored).not.toContain("ana");
  });

  it("does not break the screen or the sign-in when storage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    await signedOut();
    await signInAs();
    expect(client.getQueryData(SESSION_KEY)).toEqual({ ...USER, company: COMPANY });
  });
});

describe("sign-out", () => {
  const expectClean = () => {
    const entries = client.getQueryCache().getAll();
    expect(entries.every((q) => q.queryKey[0] === "session" && q.state.data === null)).toBe(true);
    expect(client.getQueryData(["private"])).toBeUndefined();
  };
  const signOutWith = async (handler: Handler) => {
    await signedIn();
    client.setQueryData(["private"], { secret: 1 });
    routes["POST /api/auth/sign-out"] = handler;
    signOutClick();
    await expectSignIn();
  };

  it("returns to sign-in, clears cached data and shows no notice (AC6)", async () => {
    await signOutWith(() => json(204));
    expectClean();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("accepts a 200 with a body as confirmed", async () => {
    await signOutWith(() => json(200, { ok: true }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["a network failure", offline],
    ["a server error", () => err(500, "INTERNAL_ERROR")],
  ])("clears the cache and warns that sign-out is unconfirmed after %s", async (_n, handler) => {
    await signOutWith(handler);
    expectClean();
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.signOutNotConfirmed);
  });

  it("clears the unconfirmed notice on the next sign-in attempt", async () => {
    await signOutWith(offline);
    await screen.findByRole("alert");
    const g = gate();
    routes["POST /api/auth/sign-out"] = () => json(204);
    routes["POST /api/auth/sign-in"] = () => g.promise;
    submit();
    await waitFor(() => expect(count("POST /api/auth/sign-in")).toBe(1));
    expect(screen.queryByText(messages.signOutNotConfirmed)).not.toBeInTheDocument();
    await g.release(err(401, "INVALID_CREDENTIALS"));
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.wrongCredentials);
    expect(screen.queryByText(messages.signOutNotConfirmed)).not.toBeInTheDocument();
  });

  it("ends the session in the other open tabs too", async () => {
    await signedIn();
    client.setQueryData(["private"], { secret: 1 });
    // The browser tells a tab about a storage change only when another tab made it.
    const key = "waxline-sign-out-pending";
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key, newValue: "1" })));
    await expectSignIn();
    expectClean();
  });

  describe("while the server has not confirmed it", () => {
    it("stays signed out when the link returns and the old session is still valid", async () => {
      await signOutWith(offline);
      const before = count("GET /api/auth/me");
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await act(() => refetchMe());
      await tick();
      await expectSignIn();
      expect(client.getQueryData(SESSION_KEY)).toBeNull();
      expect(count("GET /api/auth/me")).toBe(before);
    });

    it("stays signed out after the app is closed, even if the old session was saved", async () => {
      await signOutWith(offline);
      cleanup();
      client = createQueryClient();
      const saved = new QueryClient();
      const updatedAt = Date.now() - 1000;
      saved.setQueryData(SESSION_KEY, { ...USER, company: COMPANY }, { updatedAt });
      saved.setQueryData(["private"], { secret: 1 }, { updatedAt });
      hydrate(client, dehydrate(saved));
      mount();
      await expectSignIn();
      await tick();
      expectClean();
      expect(screen.getByRole("alert")).toHaveTextContent(messages.signOutNotConfirmed);
    });

    it("ends the old session before signing in, and the new one stays", async () => {
      await signOutWith(offline);
      calls = [];
      routes["POST /api/auth/sign-out"] = () => json(204);
      routes["POST /api/auth/sign-in"] = () =>
        json(200, { user: { id: "2", displayName: "Eva" }, company: COMPANY });
      routes["GET /api/auth/me"] = () =>
        json(200, { user: { id: "2", displayName: "Eva" }, company: COMPANY });
      submit("eva");
      expect(await screen.findByText(messages.welcome("Eva"))).toBeInTheDocument();
      expect(calls.slice(0, 2)).toEqual(["POST /api/auth/sign-out", "POST /api/auth/sign-in"]);
      await act(() => refetchMe());
      expect(screen.getByText(messages.welcome("Eva"))).toBeInTheDocument();
      expect(count("POST /api/auth/sign-out")).toBe(1);
    });

    it("shares a sign-out already on its way, so its answer cannot end the new session", async () => {
      await signOutWith(offline);
      calls = [];
      const g = gate();
      routes["POST /api/auth/sign-out"] = () => g.promise;
      routes["POST /api/auth/sign-in"] = ME;
      const retry = finishSignOut();
      submit();
      await tick();
      expect(calls).toEqual(["POST /api/auth/sign-out"]);
      await g.release(json(204));
      await retry;
      expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
      expect(count("POST /api/auth/sign-out")).toBe(1);
    });

    it.each([
      ["there is no link", offline, messages.offline],
      ["the server fails", () => err(500, "INTERNAL_ERROR"), messages.genericError],
    ])("does not sign in over the old session when %s", async (_n, handler, text) => {
      await signOutWith(handler);
      routes["POST /api/auth/sign-in"] = ME;
      submit();
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(count("POST /api/auth/sign-in")).toBe(0);
    });
  });
});
