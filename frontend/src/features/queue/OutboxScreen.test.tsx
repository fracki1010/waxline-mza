import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const { messages } = await import("../../shared/messages");
const { outbox } = await import("../../shared/outbox");
const { setCompanyId } = await import("../../shared/currentCompany");
const { OutboxScreen } = await import("./OutboxScreen");

const base = {
  companyId: "c1",
  method: "POST" as const,
  path: "/api/customers",
  body: {},
  label: "Cliente",
};

beforeEach(() => {
  memory.clear();
  setCompanyId("c1");
});
afterEach(() => {
  setCompanyId(null);
  vi.restoreAllMocks();
});

describe("OutboxScreen", () => {
  it("says so when nothing is waiting", async () => {
    render(<OutboxScreen />);
    expect(await screen.findByText("No hay cambios pendientes.")).toBeInTheDocument();
  });

  it("lists pending and refused changes, with the Spanish reason for a refusal", async () => {
    await act(async () => {
      await outbox.enqueue({ ...base, clientId: "a", body: { name: "Ana" } });
      await outbox.enqueue({ ...base, clientId: "b", body: { name: "Marta" } });
      await outbox.reject("b", "VALIDATION_ERROR", "Invalid request.");
    });
    render(<OutboxScreen />);
    expect(await screen.findByText("Cliente: Ana")).toBeInTheDocument();
    expect(screen.getByText("Pendiente de envío")).toBeInTheDocument();
    expect(screen.getByText(`No aceptado: ${messages.validationError}`)).toBeInTheDocument();
    expect(screen.queryByText(/Invalid request/)).not.toBeInTheDocument();
  });

  it("lists only the signed-in company's changes", async () => {
    await act(async () => {
      await outbox.enqueue({ ...base, clientId: "a", body: { name: "Ana" } });
      await outbox.enqueue({ ...base, companyId: "c2", clientId: "z", body: { name: "Zoe" } });
    });
    render(<OutboxScreen />);
    expect(await screen.findByText("Cliente: Ana")).toBeInTheDocument();
    expect(screen.queryByText("Cliente: Zoe")).not.toBeInTheDocument();
  });

  it("shows the generic reason for a refusal code it does not know", async () => {
    await act(async () => {
      await outbox.enqueue({ ...base, clientId: "a", body: { name: "Ana" } });
      await outbox.reject("a", "SOMETHING_NEW", "Server says this in English.");
    });
    render(<OutboxScreen />);
    expect(
      await screen.findByText(`No aceptado: ${messages.queueRejectedFallback}`),
    ).toBeInTheDocument();
  });

  it("discards a change only after confirmation", async () => {
    await act(async () => {
      await outbox.enqueue({ ...base, clientId: "a", body: { name: "Ana" } });
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<OutboxScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Descartar" }));
    expect(confirm).toHaveBeenCalled();
    expect(await outbox.list("c1")).toHaveLength(1);

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    await waitFor(async () => expect(await outbox.list("c1")).toHaveLength(0));
  });
});
