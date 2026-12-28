import { beforeEach, expect, it, vi } from "vitest";

const memory = new Map<string, unknown>();
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

// Like IndexedDB: a separate read and write leave a gap between them, an update does not.
vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: async (key: string) => {
    const value = memory.get(key);
    await tick();
    return value;
  },
  set: async (key: string, value: unknown) => {
    await tick();
    memory.set(key, value);
  },
  update: async (key: string, updater: (old: unknown) => unknown) => {
    await tick();
    memory.set(key, updater(memory.get(key)));
  },
}));

const entry = (clientId: string) => ({
  clientId,
  companyId: "c1",
  method: "POST" as const,
  path: "/api/sales",
  body: {},
  label: "Venta",
});

// Each tab runs its own copy of the module over the same storage.
async function openTab() {
  vi.resetModules();
  return (await import("./outbox")).outbox;
}

beforeEach(() => memory.clear());

it("keeps the changes that two tabs make at once", async () => {
  const one = await openTab();
  const two = await openTab();
  await one.enqueue(entry("sent"));
  await one.enqueue(entry("refused"));
  await Promise.all([
    one.remove("sent"),
    two.enqueue(entry("new")),
    one.reject("refused", "OVERLAP", "Taken"),
  ]);
  const left = (await two.list("c1")).map((e) => [e.clientId, e.status]);
  expect(left).toEqual([
    ["refused", "rejected"],
    ["new", "pending"],
  ]);
});
