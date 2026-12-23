import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const memory = new Map<string, unknown>();

vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: async (key: string) => memory.get(key),
  set: async (key: string, value: unknown) => {
    memory.set(key, value);
  },
}));

const { outbox, newClientId } = await import("./outbox");
const { backoffDelay, flushOutbox, startSyncWorker } = await import("./syncWorker");

function entry(clientId: string, path = "/api/customers") {
  return {
    clientId,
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
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("outbox", () => {
  it("keeps entries in the order they were queued", async () => {
    await outbox.enqueue(entry("a"));
    await outbox.enqueue(entry("b"));
    expect((await outbox.list()).map((e) => e.clientId)).toEqual(["a", "b"]);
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
    expect(await outbox.list()).toEqual([]);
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
    const left = await outbox.list();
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
    expect((await outbox.list()).map((e) => e.status)).toEqual(["pending", "pending"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats a 5xx as temporary and keeps the entry", async () => {
    await outbox.enqueue(entry("a"));
    fetchMock.mockResolvedValueOnce(json(500, {}));
    expect(await flushOutbox()).toBe("offline");
    expect(await outbox.list()).toHaveLength(1);
  });

  it("stops and reports session loss on 401, keeping the queue for after sign-in", async () => {
    await outbox.enqueue(entry("a"));
    fetchMock.mockResolvedValueOnce(json(401, {}));
    expect(await flushOutbox()).toBe("session-lost");
    expect(await outbox.list()).toHaveLength(1);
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
    const onSynced = vi.fn();
    stop = startSyncWorker(onSynced);
    await vi.advanceTimersByTimeAsync(0);
    expect(sent()).toEqual(["POST /api/auth/sign-out"]);
    expect(localStorage.getItem("waxline-sign-out-pending")).toBeNull();
    expect(await outbox.list()).toHaveLength(1);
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
    expect((await outbox.list()).map((e) => e.clientId)).toEqual(["b"]);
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
