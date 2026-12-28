import { MutationObserver, QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor, fireEvent } from "@testing-library/react";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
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

const { App } = await import("../App");
const { apiFetch } = await import("./api");
const { getCompanyId, setCompanyId, subscribeCompany } = await import("./currentCompany");
const { messages } = await import("./messages");
const { outbox } = await import("./outbox");
const { SESSION_KEY, createQueryClient } = await import("./queryClient");
const { CACHE_BUSTER, CACHE_MAX_AGE, persister } = await import("./persist");
const { backoffDelay, startSyncWorker } = await import("./syncWorker");
const { useOutbox } = await import("./useOutbox");

const staff = (companyId: string, displayName = "Ana") => ({
  id: "u1",
  displayName,
  company: { id: companyId, name: `Empresa ${companyId}`, code: `code-${companyId}` },
});
const meBody = (companyId: string, displayName: string) => ({
  user: { id: "u1", displayName },
  company: staff(companyId).company,
});
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const refusal = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const queued = (clientId: string, companyId: string) => ({
  clientId,
  companyId,
  method: "POST" as const,
  path: "/api/customers",
  body: { clientId },
  label: "Cliente",
});
const appointments = (active: number) => ({
  appointments: Array.from({ length: active }, (_, i) => ({
    id: `a${i}`,
    customerName: "Cliente",
    customerPhone: "1155550000",
    plate: "AB123CD",
    model: "Gol",
    serviceId: "s1",
    serviceName: "Lavado",
    employeeId: "e1",
    start: new Date(Date.now() + 3_600_000).toISOString(),
    end: new Date(Date.now() + 7_200_000).toISOString(),
    status: "active",
    revision: 1,
  })),
});

let client: QueryClient;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  memory.clear();
  setCompanyId(null);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  client = createQueryClient();
});
afterEach(() => {
  setCompanyId(null);
  vi.unstubAllGlobals();
});

describe("current company follows the session", () => {
  it("is the session's company, and none once the session is null", () => {
    client.setQueryData(SESSION_KEY, staff("c1"));
    expect(getCompanyId()).toBe("c1");
    client.setQueryData(SESSION_KEY, null);
    expect(getCompanyId()).toBeNull();
  });

  it("notifies only on a real change", () => {
    const listener = vi.fn();
    const off = subscribeCompany(listener);
    setCompanyId("c1");
    setCompanyId("c1");
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    setCompanyId("c2");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps cached data when the session arrives after the data (start-up hydration)", () => {
    client.setQueryData(["customers"], [{ id: "k1" }]);
    client.setQueryData(SESSION_KEY, staff("c1"));
    expect(client.getQueryData(["customers"])).toEqual([{ id: "k1" }]);
  });

  it("drops cached data, but not the session, when another company takes over", () => {
    client.setQueryData(SESSION_KEY, staff("c1"));
    client.setQueryData(["customers"], [{ id: "k1" }]);
    client.setQueryData(SESSION_KEY, staff("c2"));
    expect(client.getQueryData(["customers"])).toBeUndefined();
    expect(client.getQueryData(SESSION_KEY)).toEqual(staff("c2"));
  });

  it("keeps cached data when the same company's session is refreshed", () => {
    client.setQueryData(SESSION_KEY, staff("c1"));
    client.setQueryData(["customers"], [{ id: "k1" }]);
    client.setQueryData(SESSION_KEY, staff("c1", "Ana B."));
    expect(client.getQueryData(["customers"])).toEqual([{ id: "k1" }]);
  });
});

describe("a mismatch", () => {
  it("drops the cached data and marks the session for a re-read, even before the session says otherwise", async () => {
    client.setQueryData(SESSION_KEY, staff("c1"));
    client.setQueryData(["customers"], [{ id: "k1" }]);
    fetchMock.mockResolvedValue(refusal(409, "COMPANY_MISMATCH"));
    await client
      .fetchQuery({ queryKey: ["probe"], queryFn: () => apiFetch("/api/customers") })
      .catch(() => undefined);
    expect(client.getQueryData(["customers"])).toBeUndefined();
    expect(client.getQueryState(SESSION_KEY)?.isInvalidated).toBe(true);
  });
});

describe("useOutbox", () => {
  it("shows only the current company's entries, and never the previous company's even for one render", async () => {
    await outbox.enqueue(queued("a", "c1"));
    await outbox.enqueue(queued("b", "c2"));
    setCompanyId("c1");
    const seen: string[][] = [];
    const { result } = renderHook(() => {
      const entries = useOutbox();
      seen.push(entries.map((e) => e.clientId));
      return entries;
    });
    await waitFor(() => expect(result.current.map((e) => e.clientId)).toEqual(["a"]));

    seen.length = 0;
    act(() => setCompanyId("c2"));
    await waitFor(() => expect(result.current.map((e) => e.clientId)).toEqual(["b"]));
    expect(seen.flat()).not.toContain("a");

    act(() => setCompanyId(null));
    expect(result.current).toEqual([]);
  });
});

describe("sync worker follows the company", () => {
  // Every worker started here is stopped, even when an assertion fails.
  const stops: (() => void)[] = [];
  const start = (...args: Parameters<typeof startSyncWorker>) => {
    const stop = startSyncWorker(...args);
    stops.push(stop);
    return stop;
  };
  afterEach(() => stops.splice(0).forEach((stop) => stop()));

  it("sends the signed-in company's entries as soon as the sign-in makes the company known", async () => {
    await outbox.enqueue(queued("a", "c1"));
    fetchMock.mockResolvedValue(json(201, {}));
    start();
    await act(async () => {
      client.setQueryData(SESSION_KEY, staff("c1"));
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get("X-Company-Id")).toBe("c1");
  });

  it("syncs again when another company takes over, and stops listening on cleanup", async () => {
    await outbox.enqueue(queued("a", "c1"));
    await outbox.enqueue(queued("b", "c2"));
    await outbox.enqueue(queued("c", "c3"));
    fetchMock.mockResolvedValue(json(201, {}));
    const stop = start();
    await act(async () => setCompanyId("c1"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => setCompanyId("c2"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    stop();
    await act(async () => setCompanyId("c3"));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends nothing and does not mark a sync while the company is unknown", async () => {
    await outbox.enqueue(queued("a", "c1"));
    const onSynced = vi.fn();
    start(onSynced);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSynced).not.toHaveBeenCalled();
  });

  it("tells its caller about a mismatch, without marking a sync or retrying", async () => {
    await outbox.enqueue(queued("a", "c1"));
    fetchMock.mockResolvedValue(refusal(409, "COMPANY_MISMATCH"));
    const onSynced = vi.fn();
    const onMismatch = vi.fn();
    const timers = vi.spyOn(globalThis, "setTimeout");
    try {
      start(onSynced, onMismatch);
      await act(async () => setCompanyId("c1"));
      await waitFor(() => expect(onMismatch).toHaveBeenCalled());
      // No backoff timer: retrying the same entry would meet the same answer.
      expect(timers.mock.calls.map((c) => c[1])).not.toContain(backoffDelay(0));
    } finally {
      timers.mockRestore();
    }
    const calls = fetchMock.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(onSynced).not.toHaveBeenCalled();
    expect(await outbox.list("c1")).toMatchObject([{ clientId: "a", status: "pending" }]);
  });
});

// The real app, with the agenda summary ("Citas hoy") as the company-specific data on screen.
describe("a session of another company", () => {
  let me: () => Response | Promise<Response>;
  let agendaCalls: number;
  let agenda: Record<string, () => Response | Promise<Response>>;
  let meCalls: number;

  beforeEach(() => {
    meCalls = 0;
    agendaCalls = 0;
    me = () => json(200, meBody("c1", "Ana"));
    agenda = { c1: () => json(200, appointments(2)), c2: () => json(200, appointments(7)) };
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/auth/me") {
        meCalls += 1;
        return me();
      }
      if (path.startsWith("/api/appointments?")) {
        agendaCalls += 1;
        const company = new Headers(init?.headers).get("X-Company-Id") ?? "none";
        return (agenda[company] ?? (() => refusal(409, "COMPANY_MISMATCH")))();
      }
      return refusal(404, "NOT_FOUND");
    });
  });

  const mount = () =>
    render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>,
    );
  const summary = () => screen.queryByText("Citas hoy")?.nextElementSibling?.textContent;
  const refetchMe = () => client.refetchQueries({ queryKey: SESSION_KEY });

  it("empties the cache before anything of the previous company renders", async () => {
    mount();
    await waitFor(() => expect(summary()).toBe("2"));

    const rendered: (string | null | undefined)[] = [];
    const watcher = new window.MutationObserver(() => rendered.push(summary()));
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
    me = () => json(200, meBody("c2", "Beto"));
    await act(refetchMe);
    await screen.findByText(messages.welcome("Beto"));
    await waitFor(() => expect(summary()).toBe("7"));
    watcher.disconnect();

    expect(rendered).not.toContain("2");
    expect(rendered).toContain("7");
  });

  it("remounts the app, so an open screen of the previous company does not survive", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: messages.agendaButton }));
    expect(screen.queryByText("Citas hoy")).not.toBeInTheDocument();

    me = () => json(200, meBody("c2", "Beto"));
    await act(refetchMe);
    expect(await screen.findByText(messages.welcome("Beto"))).toBeInTheDocument();
  });

  it("re-reads the session and moves to the new company when a query meets a mismatch", async () => {
    mount();
    await waitFor(() => expect(summary()).toBe("2"));
    me = () => json(200, meBody("c2", "Beto"));
    // The device still claims company 9, so the server answers with a mismatch.
    await act(async () => {
      await client
        .fetchQuery({
          queryKey: ["probe"],
          queryFn: async () =>
            apiFetch("/api/appointments?probe", { headers: { "X-Company-Id": "c9" } }),
        })
        .catch(() => undefined);
    });
    expect(await screen.findByText(messages.welcome("Beto"))).toBeInTheDocument();
    await waitFor(() => expect(summary()).toBe("7"));
    expect(getCompanyId()).toBe("c2");
    expect(meCalls).toBe(2);
  });

  const staleRequest = () =>
    client
      .fetchQuery({
        queryKey: ["probe", Math.random()],
        queryFn: () => apiFetch("/api/appointments?probe", { headers: { "X-Company-Id": "c9" } }),
      })
      .catch(() => undefined);
  const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

  it("does not restart a slow /me on every mismatch, and moves to the new company when it answers", async () => {
    mount();
    await waitFor(() => expect(summary()).toBe("2"));
    let release!: (r: Response) => void;
    const held = new Promise<Response>((resolve) => (release = resolve));
    me = () => held;
    agenda.c1 = () => refusal(409, "COMPANY_MISMATCH");
    try {
      await act(async () => {
        await client.invalidateQueries({ queryKey: ["appointments"] });
      });
      await act(staleRequest);
      client.setQueryData(["after-first-purge"], 1);
      await act(staleRequest);
      await pause(300);
      expect(client.getQueryData(["after-first-purge"])).toBe(1);
      expect(meCalls).toBe(2);
      expect(agendaCalls).toBeLessThan(8);
    } finally {
      release(json(200, meBody("c2", "Beto")));
    }
    await waitFor(() => expect(summary()).toBe("7"));
    expect(screen.getByText(messages.welcome("Beto"))).toBeInTheDocument();
  });

  it("stops asking when /me keeps failing, and a later mismatch reads the session again", async () => {
    mount();
    await waitFor(() => expect(summary()).toBe("2"));
    me = () => json(500, { error: { code: "INTERNAL_ERROR", message: "x" } });
    agenda.c1 = () => refusal(409, "COMPANY_MISMATCH");
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["appointments"] });
    });
    await pause(1200);
    const settled = { me: meCalls, agenda: agendaCalls };
    await pause(800);
    expect({ me: meCalls, agenda: agendaCalls }).toEqual(settled);

    await act(staleRequest);
    await waitFor(() => expect(meCalls).toBeGreaterThan(settled.me));
  });

  const mountPersisted = () =>
    render(
      <PersistQueryClientProvider
        client={client}
        persistOptions={{ persister, maxAge: CACHE_MAX_AGE, buster: CACHE_BUSTER }}
      >
        <App />
      </PersistQueryClientProvider>,
    );
  // Company 1 signs in and uses the app until its data has been written to the device; then the page closes.
  const closeAfterUse = async () => {
    const view = mountPersisted();
    await waitFor(() => expect(summary()).toBe("2"));
    await waitFor(
      () => expect(JSON.stringify(memory.get("client") ?? "")).toContain("appointments"),
      {
        timeout: 4000,
      },
    );
    view.unmount();
    client = createQueryClient();
    setCompanyId(null);
  };

  it("still shows the restored data of its company while offline", async () => {
    await closeAfterUse();
    me = () => {
      throw new TypeError("offline");
    };
    agenda.c1 = () => {
      throw new TypeError("offline");
    };
    mountPersisted();
    await waitFor(() => expect(summary()).toBe("2"));
    await pause(700);
    expect(summary()).toBe("2");
    expect(getCompanyId()).toBe("c1");
  });

  it("never shows restored data of one company after /me answers with another", async () => {
    await closeAfterUse();
    let release: ((r: Response) => void) | undefined;
    me = () => new Promise<Response>((resolve) => (release = resolve));
    mountPersisted();
    await waitFor(() => expect(summary()).toBe("2"));
    const rendered: (string | null | undefined)[] = [];
    const watcher = new window.MutationObserver(() => rendered.push(summary()));
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
    // A restored session is not read again on mount; the next focus or reconnect does.
    void client.refetchQueries({ queryKey: SESSION_KEY });
    await waitFor(() => expect(release).toBeDefined());
    release!(json(200, meBody("c2", "Beto")));
    await screen.findByText(messages.welcome("Beto"));
    await waitFor(() => expect(summary()).toBe("7"));
    watcher.disconnect();
    expect(rendered).not.toContain("2");
  });

  it("does the same when a mutation meets a mismatch", async () => {
    mount();
    await waitFor(() => expect(summary()).toBe("2"));
    me = () => json(200, meBody("c2", "Beto"));
    await act(async () => {
      await new MutationObserver(client, {
        mutationFn: async () =>
          apiFetch("/api/appointments?m", { headers: { "X-Company-Id": "c9" } }),
      })
        .mutate()
        .catch(() => undefined);
    });
    expect(await screen.findByText(messages.welcome("Beto"))).toBeInTheDocument();
    await waitFor(() => expect(summary()).toBe("7"));
    expect(meCalls).toBe(2);
  });
});
