import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCompanyId } from "../../shared/currentCompany";
import { createQueryClient } from "../../shared/queryClient";
import { Home } from "./Home";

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

const { outbox } = await import("../../shared/outbox");
const company = { id: "c1", name: "Lavadero Uno" };
const base = {
  companyId: company.id,
  method: "POST" as const,
  path: "/api/customers",
  label: "Cliente",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const appointment = (id: string, status: "active" | "cancelled", startsInHours = 1) => ({
  id,
  customerName: "Cliente",
  customerPhone: "1155550000",
  plate: "AB123CD",
  model: "Gol",
  serviceId: "s1",
  serviceName: "Lavado",
  employeeId: "e1",
  start: new Date(Date.now() + startsInHours * 3_600_000).toISOString(),
  end: new Date(Date.now() + (startsInHours + 1) * 3_600_000).toISOString(),
  status,
  revision: 1,
});

beforeEach(() => {
  memory.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/auth/me")
        return json({ user: { id: "u1", displayName: "Franco" }, company });
      if (path.startsWith("/api/appointments?")) {
        return json({
          appointments: [
            appointment("a1", "active"),
            appointment("a2", "active"),
            appointment("a3", "cancelled"),
          ],
        });
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  setCompanyId(null);
  vi.unstubAllGlobals();
});

describe("Home", () => {
  it("summarises today's active appointments, leaving out cancelled ones", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Home />
      </QueryClientProvider>,
    );
    const today = await screen.findByText("Citas hoy");
    expect(today.nextElementSibling).toHaveTextContent("2");
    expect(screen.getByText("Por atender").nextElementSibling).toHaveTextContent("2");
  });

  it("shows the logo beside the greeting, on an empty screen and in the settings", async () => {
    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <Home />
      </QueryClientProvider>,
    );
    const logoOf = () => container.querySelector("main img");
    const greeting = await screen.findByRole("heading", { level: 1, name: /Franco/ });
    expect(greeting).toHaveFocus();
    expect(greeting.closest(".brand-card")).toContainElement(logoOf() as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Pendientes" }));
    expect(logoOf()).toHaveAttribute("alt", "");
    fireEvent.click(screen.getByRole("button", { name: "Configuración" }));
    expect(logoOf()).toHaveAttribute("alt", "");
  });

  it("shows the two figures as shapes until the agenda arrives", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Home />
      </QueryClientProvider>,
    );
    expect(screen.getByText("Cargando…")).toBeInTheDocument();
    await screen.findByText("Citas hoy");
    expect(screen.queryByText("Cargando…")).toBeNull();
  });

  it("tints the queue tile while changes wait, and in the error colour when one was refused", async () => {
    const tile = () => screen.getByRole("button", { name: /Pendientes/ });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Home />
      </QueryClientProvider>,
    );
    expect(tile()).not.toHaveClass("queue-waiting", "queue-refused");

    // Another company's change on the same device is never counted.
    await act(async () => {
      await outbox.enqueue({ ...base, companyId: "c2", clientId: "z", body: {} });
    });

    await act(async () => {
      await outbox.enqueue({ ...base, clientId: "a", body: {} });
    });
    await waitFor(() => expect(tile()).toHaveClass("queue-waiting"));

    await act(async () => {
      await outbox.reject("a", "VALIDATION_ERROR", "Nombre inválido.");
    });
    await waitFor(() => expect(tile()).toHaveClass("queue-refused"));
    // The colour alone is not enough: the refusal and its count must also be said in the text.
    expect(tile()).toHaveTextContent("Pendientes: 1 no aceptado");

    await act(async () => {
      await outbox.enqueue({ ...base, clientId: "b", body: {} });
    });
    await waitFor(() => expect(tile()).toHaveTextContent("Pendientes (1): 1 no aceptado"));
  });
});
