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
}));

const { outbox, newClientId } = await import("./outbox");
const { POLL_MS, backoffDelay, flushOutbox, startSyncWorker } = await import("./syncWorker");
const { setCompanyId } = await import("./currentCompany");

function entry(clientId: string, path = "/api/customers") {
  return {
    clientId,
    companyId: "c1",
    method: "POST" as const,
    path,
    body: { clientId, name: "Ana", phone: "1" },
    label: "Cliente",
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  memory.clear();
  setCompanyId("c1");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  setCompanyId(null);
  vi.unstubAllGlobals();
});

describe("outbox", () => {
  it("keeps entries in the order they were queued", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(entry("b"));
    expect((await outbox.list("c1")).map((e) => e.clientId)).toEqual(["a", "b"]);
  });

  it("generates a UUID client id", () => {
    expect(newClientId()).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("flushOutbox", () => {
  it("sends pending entries in order and removes each one the server accepted", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(entry("b"));
    fetchMock.mockResolvedValueOnce(json(201, { id: "1" })).mockResolvedValueOnce(json(200, {}));

    expect(await flushOutbox()).toBe("done");
    expect(fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).clientId)).toEqual(["a", "b"]);
    expect(await outbox.list("c1")).toEqual([]);
  });

  it("keeps a business refusal as rejected and moves on to the next entry", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(entry("b"));
    fetchMock
      .mockResolvedValueOnce(
        json(409, { error: { code: "APPOINTMENT_OVERLAP", message: "Taken" } }),
      )
      .mockResolvedValueOnce(json(201, {}));

    expect(await flushOutbox()).toBe("done");
    const left = await outbox.list("c1");
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({
      clientId: "a",
      status: "rejected",
      rejectionCode: "APPOINTMENT_OVERLAP",
    });
  });

  it("stops on a network failure and leaves every entry queued", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(entry("b"));
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    expect(await flushOutbox()).toBe("offline");
    expect((await outbox.list("c1")).map((e) => e.status)).toEqual(["pending", "pending"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats a 5xx as temporary and keeps the entry", async () => {
    await outbox.enqueue(entry("a"));
    fetchMock.mockResolvedValueOnce(json(500, {}));
    expect(await flushOutbox()).toBe("offline");
    expect(await outbox.list("c1")).toHaveLength(1);
  });

  it("stops and reports session loss on 401, keeping the queue for after sign-in", async () => {
    await outbox.enqueue(entry("a"));
    fetchMock.mockResolvedValueOnce(json(401, {}));
    expect(await flushOutbox()).toBe("session-lost");
    expect(await outbox.list("c1")).toHaveLength(1);
  });

  it("shares one run between overlapping calls, so each entry is sent once", async () => {
    await outbox.enqueue(entry("a"));
    fetchMock.mockResolvedValue(json(201, {}));
    const [first, second] = await Promise.all([flushOutbox(), flushOutbox()]);
    expect(first).toBe("done");
    expect(second).toBe("done");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("company ownership", () => {
  const forB = (clientId: string) => ({ ...entry(clientId), companyId: "c2" });
  const sentIds = () => fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).clientId);
  const headerOf = (call: number) => new Headers(fetchMock.mock.calls[call]![1].headers);

  it("lists, and sends, only the signed-in company's entries, and sends the rest when it returns", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(forB("b"));
    fetchMock.mockResolvedValue(json(201, {}));

    setCompanyId("c2");
    expect((await outbox.list("c2")).map((e) => e.clientId)).toEqual(["b"]);
    expect(await flushOutbox()).toBe("done");
    expect(sentIds()).toEqual(["b"]);
    expect(headerOf(0).get("X-Company-Id")).toBe("c2");

    setCompanyId("c1");
    expect(await flushOutbox()).toBe("done");
    expect(sentIds()).toEqual(["b", "a"]);
    expect(headerOf(1).get("X-Company-Id")).toBe("c1");
    expect(await outbox.list("c1")).toEqual([]);
  });

  it("never lists or sends an entry stored without a company, and keeps it stored", async () => {
    const legacy: Record<string, unknown> = entry("old");
    delete legacy.companyId;
    memory.set("entries", [{ ...legacy, status: "pending", createdAt: 1 }]);
    fetchMock.mockResolvedValue(json(201, {}));

    expect(await outbox.list("c1")).toEqual([]);
    expect(await flushOutbox()).toBe("done");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(memory.get("entries")).toHaveLength(1);
  });

  it("sends nothing and does not report done while no company is known", async () => {
    await outbox.enqueue(entry("a"));
    setCompanyId(null);
    expect(await flushOutbox()).toBe("blocked");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a suspended company",
      "recheck",
      () => json(403, { error: { code: "COMPANY_SUSPENDED", message: "x" } }),
    ],
    [
      "a company mismatch",
      "recheck",
      () => json(409, { error: { code: "COMPANY_MISMATCH", message: "x" } }),
    ],
  ])("leaves entries pending and stops on %s", async (_name, result, answer) => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(entry("b"));
    fetchMock.mockResolvedValue(answer());

    expect(await flushOutbox()).toBe(result);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await outbox.list("c1")).map((e) => [e.clientId, e.status])).toEqual([
      ["a", "pending"],
      ["b", "pending"],
    ]);
  });

  it("still rejects an ordinary 403 and moves on", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(entry("b"));
    fetchMock
      .mockResolvedValueOnce(json(403, { error: { code: "FORBIDDEN", message: "x" } }))
      .mockResolvedValueOnce(json(201, {}));

    expect(await flushOutbox()).toBe("done");
    expect(await outbox.list("c1")).toMatchObject([{ clientId: "a", status: "rejected" }]);
  });

  it("stops before the next entry when the company changes in the middle of a run", async () => {
    await outbox.enqueue(entry("a1"));
    await outbox.enqueue(entry("a2"));
    fetchMock.mockImplementationOnce(async () => {
      setCompanyId("c2");
      return json(201, {});
    });

    expect(await flushOutbox()).toBe("blocked");
    expect(sentIds()).toEqual(["a1"]);
    expect((await outbox.list("c1")).map((e) => e.clientId)).toEqual(["a2"]);
  });

  it("does not let a run of one company swallow the trigger of another", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(forB("b"));
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    fetchMock.mockImplementationOnce(async () => {
      await held;
      return json(201, {});
    });
    fetchMock.mockResolvedValue(json(201, {}));

    const first = flushOutbox();
    try {
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      setCompanyId("c2");
      expect(await flushOutbox()).toBe("done");
      expect(sentIds()).toEqual(["a", "b"]);
    } finally {
      release();
      await first;
    }
    expect(await outbox.list("c1")).toEqual([]);
  });
});

describe("startSyncWorker on a suspension", () => {
  it("asks for a recheck once and does not retry, even past every backoff step", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    let stop: (() => void) | undefined;
    try {
      await outbox.enqueue(entry("a"));
      fetchMock.mockResolvedValue(
        json(403, { error: { code: "COMPANY_SUSPENDED", message: "x" } }),
      );
      const onSynced = vi.fn();
      const onRecheck = vi.fn();
      stop = startSyncWorker(onSynced, onRecheck);
      // Just short of the next poll: a backoff (2 s, then 4 s, 8 s ...) would have retried by now.
      await vi.advanceTimersByTimeAsync(POLL_MS - 1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(onRecheck).toHaveBeenCalledTimes(1);
      expect(onSynced).not.toHaveBeenCalled();
      expect(await outbox.list("c1")).toMatchObject([{ clientId: "a", status: "pending" }]);
    } finally {
      stop?.();
      vi.useRealTimers();
    }
  });
});

describe("a sign-out the server has not confirmed", () => {
  const sent = () => fetchMock.mock.calls.map((c) => `${c[1].method} ${c[0]}`);
  let stop = () => {};
  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.setItem("waxline-sign-out-pending", "1");
    await outbox.enqueue(entry("a"));
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("is finished at start-up, and the queue is not sent with the old session", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    setCompanyId(null); // no session has been read yet when the app opens
    const onSynced = vi.fn();
    stop = startSyncWorker(onSynced);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent()).toEqual(["POST /api/auth/sign-out"]);
    expect(localStorage.getItem("waxline-sign-out-pending")).toBeNull();
    expect(await outbox.list("c1")).toHaveLength(1);
    expect(onSynced).not.toHaveBeenCalled();
  });

  it("counts as finished when the server says the session is already gone", async () => {
    fetchMock.mockImplementation(async () => json(401, {}));
    stop = startSyncWorker();
    await vi.advanceTimersByTimeAsync(0);
    expect(localStorage.getItem("waxline-sign-out-pending")).toBeNull();
  });

  it("stops a queue already being sent, and a retry pressed by hand", async () => {
    localStorage.clear();
    await outbox.enqueue(entry("b"));
    let answer!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (answer = r)));
    const flushing = flushOutbox();
    await vi.advanceTimersByTimeAsync(0);
    localStorage.setItem("waxline-sign-out-pending", "1");
    answer(json(201, { id: "1" }));
    expect(await flushing).toBe("session-lost");
    expect(await flushOutbox()).toBe("session-lost");
    expect(sent()).toEqual(["POST /api/customers"]);
    expect((await outbox.list("c1")).map((e) => e.clientId)).toEqual(["b"]);
  });

  it("is retried when the person comes back to the app", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    stop = startSyncWorker();
    await vi.advanceTimersByTimeAsync(0);
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(localStorage.getItem("waxline-sign-out-pending")).toBeNull();
  });

  it("is retried with backoff and as soon as the link returns", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    stop = startSyncWorker();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent()).toEqual(["POST /api/auth/sign-out"]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sent()).toHaveLength(2);
    expect(localStorage.getItem("waxline-sign-out-pending")).toBe("1");

    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent()).toEqual(Array(3).fill("POST /api/auth/sign-out"));
    expect(localStorage.getItem("waxline-sign-out-pending")).toBeNull();
  });
});

describe("backoffDelay", () => {
  it("doubles from 2 s and stops at 60 s", () => {
    expect([0, 1, 2, 3, 4, 5].map(backoffDelay)).toEqual([2000, 4000, 8000, 16000, 32000, 60000]);
  });
});
