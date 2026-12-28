import { QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore } from "@tanstack/query-persist-client-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const memory = new Map<string, unknown>();

vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: async (key: string) => memory.get(key),
  set: async (key: string, value: unknown) => {
    memory.set(key, value);
  },
  del: async (key: string) => {
    memory.delete(key);
  },
}));

const { CACHE_BUSTER, persister } = await import("./persist");
const { saveCompanyCode } = await import("./companyCode");

describe("persister", () => {
  beforeEach(() => memory.clear());

  it("restores what was persisted and forgets it on removeClient", async () => {
    const client = { timestamp: 1, buster: "1", clientState: { queries: [], mutations: [] } };
    await persister.persistClient(client as never);
    expect(await persister.restoreClient()).toEqual(client);
    await persister.removeClient();
    expect(await persister.restoreClient()).toBeUndefined();
  });

  it("swallows storage failures so the app keeps working online", async () => {
    const failing = vi.spyOn(memory, "set").mockImplementation(() => {
      throw new Error("quota");
    });
    await expect(persister.persistClient({} as never)).resolves.toBeUndefined();
    failing.mockRestore();
  });
});

const state = (data: unknown) => ({
  data,
  dataUpdateCount: 1,
  dataUpdatedAt: 1,
  error: null,
  errorUpdateCount: 0,
  errorUpdatedAt: 0,
  fetchFailureCount: 0,
  fetchFailureReason: null,
  fetchMeta: null,
  isInvalidated: false,
  status: "success",
  fetchStatus: "idle",
});
// A dump as the persister stores it; a code means it holds a session of that company.
const dump = (code?: string, buster = CACHE_BUSTER) => ({
  timestamp: Date.now(),
  buster,
  clientState: {
    mutations: [],
    queries: [
      { queryKey: ["customers"], queryHash: '["customers"]', state: state([1]) },
      ...(code === undefined
        ? []
        : [
            {
              queryKey: ["session"],
              queryHash: '["session"]',
              state: state({ company: { id: "c1", code } }),
            },
          ]),
    ],
  },
});

describe("persister and the company of this device", () => {
  beforeEach(() => {
    memory.clear();
    localStorage.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  const restored = async (stored: PersistedDump) => {
    await persister.persistClient(stored as never);
    return persister.restoreClient();
  };
  type PersistedDump = ReturnType<typeof dump>;

  it("does not restore a dump whose session is of another company than the last one signed in", async () => {
    saveCompanyCode("beta");
    expect(await restored(dump("alpha"))).toBeUndefined();
  });

  it("restores a dump of the same company", async () => {
    saveCompanyCode("alpha");
    expect(await restored(dump("alpha"))).toBeDefined();
  });

  it("restores as before when no code is stored or storage is blocked", async () => {
    expect(await restored(dump("alpha"))).toBeDefined();
    saveCompanyCode("beta");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(await restored(dump("alpha"))).toBeDefined();
  });

  it("restores as before a dump without a session", async () => {
    saveCompanyCode("beta");
    expect(await restored(dump())).toBeDefined();
  });
});

describe("cache version", () => {
  it("discards a dump written under an older CACHE_BUSTER and keeps one under the current", async () => {
    expect(CACHE_BUSTER).not.toBe("1");
    const old = new QueryClient();
    await persister.persistClient(dump(undefined, "1") as never);
    await persistQueryClientRestore({ queryClient: old, persister, buster: CACHE_BUSTER });
    expect(old.getQueryData(["customers"])).toBeUndefined();

    const current = new QueryClient();
    await persister.persistClient(dump() as never);
    await persistQueryClientRestore({ queryClient: current, persister, buster: CACHE_BUSTER });
    expect(current.getQueryData(["customers"])).toEqual([1]);
  });
});
