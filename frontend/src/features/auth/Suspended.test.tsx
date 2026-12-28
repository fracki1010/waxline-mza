import {
  MutationObserver,
  QueryClientProvider,
  focusManager,
  type QueryClient,
} from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const memory = new Map<string, unknown>();

vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: async (key: string) => memory.get(key),
  set: async (key: string, value: unknown) => {
    memory.set(key, value);
  },
  update: async (key: string, updater: (old: unknown) => unknown) => {
    memory.set(key, updater(memory.get(key)));
  },
  del: async (key: string) => {
    memory.delete(key);
  },
}));

const { App } = await import("../../App");
const { apiFetch } = await import("../../shared/api");
const { setCompanyId } = await import("../../shared/currentCompany");
const { messages } = await import("../../shared/messages");
const { outbox } = await import("../../shared/outbox");
const { SESSION_KEY, createQueryClient, recheckSession } = await import("../../shared/queryClient");
const { backoffDelay, startSyncWorker } = await import("../../shared/syncWorker");

type Handler = () => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const refusal = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const suspended = () => refusal(403, "COMPANY_SUSPENDED");
const COMPANY = { id: "c1", name: "Lavadero Uno", code: "lav-01" };
const ME = () => json(200, { user: { id: "1", displayName: "Ana" }, company: COMPANY });
const NO_SESSION = () => refusal(401, "UNAUTHENTICATED");
const offline = () => {
  throw new TypeError("offline");
};

let client: QueryClient;
let routes: Record<string, Handler>;
let calls: Record<string, number>;
let total: () => number;
let container: HTMLElement;
let releases: (() => void)[];
let stops: (() => void)[];
let timers: { mock: { calls: unknown[][] }; mockRestore: () => void };

beforeEach(() => {
  memory.clear();
  localStorage.clear();
  setCompanyId(null);
  releases = [];
  stops = [];
  calls = {};
  routes = { "GET /api/auth/me": ME, "POST /api/auth/sign-out": () => json(200, {}) };
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path.split("?")[0]}`;
    calls[key] = (calls[key] ?? 0) + 1;
    return (routes[key] ?? (() => json(200, { appointments: [] })))();
  });
  total = () => fetchMock.mock.calls.length;
  vi.stubGlobal("fetch", fetchMock);
  timers = vi.spyOn(globalThis, "setTimeout");
  client = createQueryClient();
});
afterEach(() => {
  releases.forEach((release) => release());
  stops.forEach((stop) => stop());
  focusManager.setFocused(undefined);
  timers.mockRestore();
  vi.unstubAllGlobals();
  setCompanyId(null);
});

const mount = () => {
  ({ container } = render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  ));
};
const signedIn = async () => {
  mount();
  await screen.findByText(messages.welcome("Ana"));
};
const screenShown = () => screen.findByRole("heading", { level: 1, name: messages.suspendedTitle });
const noApp = () => {
  expect(screen.queryByText(messages.welcome("Ana"))).not.toBeInTheDocument();
  expect(screen.queryByText(messages.statToday)).not.toBeInTheDocument();
};
const queue = (id = "q") => outbox.enqueue(queued(id));
const expectQueued = async (id = "q") =>
  expect(await outbox.list("c1")).toMatchObject([{ clientId: id, status: "pending" }]);
// Neither the session's retry (500 ms) nor the worker's first backoff (2 s) may be scheduled: a wait
// shorter than those would prove nothing.
const expectNoRetryTimer = () => {
  const delays = timers.mock.calls.map((c) => c[1]);
  expect(delays).not.toContain(500);
  expect(delays).not.toContain(backoffDelay(0));
};
const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const refetchMe = () => act(() => client.refetchQueries({ queryKey: SESSION_KEY }));
const queued = (clientId: string) => ({
  clientId,
  companyId: "c1",
  method: "POST" as const,
  path: "/api/customers",
  body: { clientId },
  label: "Cliente",
});
const startWorker = () => {
  // Wired as main.tsx does.
  stops.push(
    startSyncWorker(
      () => void client.invalidateQueries(),
      () => recheckSession(client),
    ),
  );
};
const fillAndSubmit = (password = "pw") => {
  fireEvent.change(screen.getByLabelText(messages.companyCodeLabel), {
    target: { value: "lav-01" },
  });
  fireEvent.change(screen.getByLabelText(messages.usernameLabel), { target: { value: "ana" } });
  fireEvent.change(screen.getByLabelText(messages.passwordLabel), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: messages.signInButton }));
};
const expectNoViolations = async () => {
  expect(document.querySelectorAll("main")).toHaveLength(1);
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
};

describe("suspended company at sign-in", () => {
  beforeEach(() => {
    routes["GET /api/auth/me"] = NO_SESSION;
    routes["POST /api/auth/sign-in"] = suspended;
  });

  it("shows the screen, and its button returns to the form without a request", async () => {
    await queue();
    mount();
    await screen.findByLabelText(messages.usernameLabel);
    fillAndSubmit();
    await screenShown();
    await expectQueued();
    expect(screen.getByText(messages.suspendedText)).toBeInTheDocument();
    expect(screen.queryByLabelText(messages.passwordLabel)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();

    const before = total();
    fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
    expect(await screen.findByLabelText(messages.usernameLabel)).toHaveValue("ana");
    expect(screen.getByLabelText(messages.companyCodeLabel)).toHaveValue("lav-01");
    expect(screen.getByLabelText(messages.passwordLabel)).toHaveValue("");
    expect(screen.queryByText(messages.suspendedText)).not.toBeInTheDocument();
    expect(total()).toBe(before);
    expect(calls["POST /api/auth/sign-out"]).toBeUndefined();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    await expectQueued();
  });

  it("is axe clean", async () => {
    mount();
    await screen.findByLabelText(messages.usernameLabel);
    fillAndSubmit();
    await screenShown();
    await expectNoViolations();
  });

  it("does not treat another 403 as a suspension", async () => {
    routes["POST /api/auth/sign-in"] = () => refusal(403, "FORBIDDEN_ORIGIN");
    mount();
    await screen.findByLabelText(messages.usernameLabel);
    fillAndSubmit();
    expect(await screen.findByText(messages.genericError)).toBeInTheDocument();
    expect(screen.queryByText(messages.suspendedTitle)).not.toBeInTheDocument();
  });
});

describe("suspended company mid-session", () => {
  const seed = () => client.setQueryData(["customers"], [{ id: "k1" }]);
  const expectWiped = () => {
    noApp();
    expect(client.getQueryData(["customers"])).toBeUndefined();
    expect(client.getQueryData(["appointments"])).toBeUndefined();
  };

  it("after an ordinary query", async () => {
    await signedIn();
    seed();
    await queue();
    routes["GET /api/auth/me"] = suspended;
    routes["GET /api/appointments"] = suspended;
    await act(() => client.invalidateQueries({ queryKey: ["appointments"] }));
    await screenShown();
    expectWiped();
    await expectQueued();
  });

  it("after a mutation", async () => {
    await signedIn();
    seed();
    await queue();
    routes["GET /api/auth/me"] = suspended;
    routes["POST /api/customers"] = suspended;
    await act(async () => {
      await new MutationObserver(client, {
        mutationFn: () => apiFetch("/api/customers", { method: "POST" }),
      })
        .mutate()
        .catch(() => undefined);
    });
    await screenShown();
    expectWiped();
    await expectQueued();
  });

  it("after /me on focus", async () => {
    await signedIn();
    seed();
    await queue();
    routes["GET /api/auth/me"] = suspended;
    focusManager.setFocused(false);
    act(() => focusManager.setFocused(true));
    await screenShown();
    expectWiped();
    await expectQueued();
  });

  it("after a queued change sent by the worker, keeping it pending", async () => {
    await signedIn();
    seed();
    await queue();
    routes["GET /api/auth/me"] = suspended;
    routes["POST /api/customers"] = suspended;
    startWorker();
    await screenShown();
    expectWiped();
    await expectQueued();

    // The worker neither retries nor loops (no backoff timer, one request per entry).
    const settled = total();
    await pause(100);
    expect(total()).toBe(settled);
    expect(calls["POST /api/customers"]).toBe(1);
    expectNoRetryTimer();

    fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
    await screen.findByLabelText(messages.usernameLabel);
    await expectQueued();
  });

  it("stops asking once the screen is shown", async () => {
    await signedIn();
    await queue();
    startWorker();
    routes["GET /api/auth/me"] = suspended;
    routes["GET /api/appointments"] = suspended;
    routes["POST /api/customers"] = suspended;
    await act(() => client.invalidateQueries({ queryKey: ["appointments"] }));
    await screenShown();
    await pause(100);
    const settled = total();
    await pause(300);
    expect(total()).toBe(settled);
    expectNoRetryTimer();
  });

  it("keeps the screen when going offline or on a 500, and a later 200 brings the app back", async () => {
    await signedIn();
    routes["GET /api/auth/me"] = suspended;
    await refetchMe();
    await screenShown();

    routes["GET /api/auth/me"] = offline;
    await refetchMe();
    await screenShown();
    noApp();

    routes["GET /api/auth/me"] = () => refusal(500, "INTERNAL_ERROR");
    await refetchMe();
    await screenShown();
    noApp();

    routes["GET /api/auth/me"] = ME;
    await refetchMe();
    expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
    expect(screen.queryByText(messages.suspendedTitle)).not.toBeInTheDocument();
  });

  it("ignores a /me that answers after sign-out, so the next healthy session is not suspended", async () => {
    await signedIn();
    routes["GET /api/auth/me"] = suspended;
    await refetchMe();
    await screenShown();
    let release!: (r: Response) => void;
    const held = new Promise<Response>((resolve) => (release = resolve));
    routes["GET /api/auth/me"] = () => held;
    try {
      focusManager.setFocused(false);
      act(() => focusManager.setFocused(true));
      await waitFor(() => expect(calls["GET /api/auth/me"]).toBe(3));
      fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
      await screen.findByLabelText(messages.usernameLabel);
    } finally {
      await act(async () => release(suspended()));
    }
    await pause(50);
    routes["GET /api/auth/me"] = NO_SESSION;
    routes["POST /api/auth/sign-in"] = () =>
      json(200, { user: { id: "1", displayName: "Ana" }, company: COMPANY });
    fillAndSubmit();
    await screen.findByText(messages.welcome("Ana"));
    routes["GET /api/auth/me"] = offline;
    await refetchMe();
    expect(screen.getByText(messages.welcome("Ana"))).toBeInTheDocument();
    expect(screen.queryByText(messages.suspendedTitle)).not.toBeInTheDocument();
  });

  it("goes to sign-in on a 401", async () => {
    await signedIn();
    routes["GET /api/auth/me"] = suspended;
    await refetchMe();
    await screenShown();
    routes["GET /api/auth/me"] = NO_SESSION;
    await refetchMe();
    expect(await screen.findByLabelText(messages.usernameLabel)).toBeInTheDocument();
  });

  it("forgets the suspension once /me answers 200", async () => {
    await signedIn();
    routes["GET /api/auth/me"] = suspended;
    await refetchMe();
    await screenShown();
    routes["GET /api/auth/me"] = ME;
    await refetchMe();
    await screen.findByText(messages.welcome("Ana"));
    routes["GET /api/auth/me"] = offline;
    await refetchMe();
    expect(screen.getByText(messages.welcome("Ana"))).toBeInTheDocument();
    expect(screen.queryByText(messages.suspendedTitle)).not.toBeInTheDocument();
  });

  it.each([
    [
      "a 401 from /me",
      async () => {
        routes["GET /api/auth/me"] = NO_SESSION;
        await refetchMe();
      },
    ],
    [
      "signing out",
      async () => {
        fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
      },
    ],
  ])("forgets the suspension after %s, so the next session is not suspended", async (_n, leave) => {
    await signedIn();
    routes["GET /api/auth/me"] = suspended;
    await refetchMe();
    await screenShown();
    await leave();
    await screen.findByLabelText(messages.usernameLabel);
    routes["POST /api/auth/sign-in"] = () =>
      json(200, { user: { id: "1", displayName: "Ana" }, company: COMPANY });
    fillAndSubmit();
    await screen.findByText(messages.welcome("Ana"));
    routes["GET /api/auth/me"] = offline;
    await refetchMe();
    expect(screen.getByText(messages.welcome("Ana"))).toBeInTheDocument();
    expect(screen.queryByText(messages.suspendedTitle)).not.toBeInTheDocument();
  });

  it("does not show it for another 403", async () => {
    await signedIn();
    routes["GET /api/appointments"] = () => refusal(403, "FORBIDDEN");
    await act(() => client.invalidateQueries({ queryKey: ["appointments"] }));
    await pause(300);
    expect(screen.queryByText(messages.suspendedTitle)).not.toBeInTheDocument();
    expect(screen.getByText(messages.welcome("Ana"))).toBeInTheDocument();
  });

  it("signs out through the server, once, and lands on sign-in", async () => {
    await signedIn();
    await queue();
    routes["GET /api/auth/me"] = suspended;
    await refetchMe();
    await screenShown();
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    releases.push(release);
    routes["POST /api/auth/sign-out"] = async () => {
      await held;
      return json(200, {});
    };
    const button = screen.getByRole("button", { name: messages.signOutButton });
    expect(button.className).toContain("min-h-[48px]");
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(calls["POST /api/auth/sign-out"]).toBe(1));
    release();
    expect(await screen.findByLabelText(messages.usernameLabel)).toBeInTheDocument();
    expect(calls["POST /api/auth/sign-out"]).toBe(1);
    expect(screen.queryByText(messages.signOutNotConfirmed)).not.toBeInTheDocument();
    await expectQueued();
  });

  it("is axe clean and focuses its heading", async () => {
    await signedIn();
    routes["GET /api/auth/me"] = suspended;
    await refetchMe();
    const heading = await screenShown();
    expect(screen.getByText(messages.suspendedText)).toBeInTheDocument();
    expect(heading).toHaveFocus();
    await expectNoViolations();
  });
});

describe("suspended company on a cold start", () => {
  beforeEach(() => {
    routes["GET /api/auth/me"] = suspended;
  });

  it("shows the screen with nothing of the app, and no cached data", async () => {
    client.setQueryData(["customers"], [{ id: "k1" }]);
    await queue();
    mount();
    await screenShown();
    noApp();
    await expectQueued();
    expect(client.getQueryData(["customers"])).toBeUndefined();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(calls["GET /api/auth/me"]).toBe(1);
    await pause(100);
    expect(calls["GET /api/auth/me"]).toBe(1);
    expectNoRetryTimer();
  });

  it("keeps the screen while /me is being read again", async () => {
    mount();
    await screenShown();
    let release!: (r: Response) => void;
    const held = new Promise<Response>((resolve) => (release = resolve));
    routes["GET /api/auth/me"] = () => held;
    try {
      void client.refetchQueries({ queryKey: SESSION_KEY });
      await waitFor(() => expect(calls["GET /api/auth/me"]).toBe(2));
      expect(
        screen.getByRole("heading", { level: 1, name: messages.suspendedTitle }),
      ).toBeVisible();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    } finally {
      await act(async () => release(suspended()));
    }
  });

  it("keeps the screen offline or on a 500, and a 200 brings the app back", async () => {
    mount();
    await screenShown();
    for (const handler of [offline, () => refusal(500, "INTERNAL_ERROR")]) {
      routes["GET /api/auth/me"] = handler;
      await refetchMe();
      await screenShown();
    }
    routes["GET /api/auth/me"] = ME;
    await refetchMe();
    expect(await screen.findByText(messages.welcome("Ana"))).toBeInTheDocument();
  });

  it("signs out through the server", async () => {
    await queue();
    mount();
    await screenShown();
    fireEvent.click(screen.getByRole("button", { name: messages.signOutButton }));
    await waitFor(() => expect(calls["POST /api/auth/sign-out"]).toBe(1));
    expect(await screen.findByLabelText(messages.usernameLabel)).toBeInTheDocument();
    await expectQueued();
  });

  it("is axe clean", async () => {
    mount();
    await screenShown();
    await expectNoViolations();
  });
});
