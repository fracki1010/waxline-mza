import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { CustomerList } from "./CustomerList";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const customers = [
  {
    id: "c1",
    name: "Ana Pérez",
    phone: "1155550000",
    vehicles: [{ id: "v1", plate: "AB123CD", model: "Gol" }],
  },
  { id: "c2", name: "Luis Gómez", phone: "1166660000", vehicles: [] },
];

const calls: { path: string; method: string; body?: string }[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
      if (path.startsWith("/api/customers?") || path === "/api/customers") {
        if (method === "GET") return json({ customers });
        return json({ id: "c3" }, 201);
      }
      if (path === "/api/customers/c1" && method === "GET") {
        return json({
          customer: customers[0],
          stats: { salesCount: 3, spent: 9000, lastVisit: "2026-03-02T12:00:00.000Z" },
          sales: [],
          appointments: [],
        });
      }
      if (path === "/api/customers/c1/vehicles" && method === "POST") {
        return json({ id: "v2" }, 201);
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderList() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <CustomerList />
    </QueryClientProvider>,
  );
}

describe("CustomerList", () => {
  it("lists customers with their vehicles, or a note when they have none", async () => {
    renderList();
    const withCar = (await screen.findByText("Ana Pérez")).closest("li") as HTMLElement;
    expect(withCar).toHaveTextContent("AB123CD");
    expect(withCar).toHaveTextContent("Gol");
    const noCar = screen.getByText("Luis Gómez").closest("li") as HTMLElement;
    expect(noCar).toHaveTextContent("Sin vehículos cargados.");
  });

  it("shows the name of each vehicle next to its plate, and the model once", async () => {
    customers.push({
      id: "c4",
      name: "Eva Nova",
      phone: "1155550003",
      vehicles: [
        { id: "v3", plate: "NV456XY", name: "Fiat Cronos", model: "2022" },
        { id: "v4", plate: "OLD111", model: "Hilux" },
      ] as never,
    });
    renderList();
    const row = (await screen.findByText("Eva Nova")).closest("li") as HTMLElement;
    const named = within(row).getByText("NV456XY").closest("li") as HTMLElement;
    expect(named).toHaveTextContent("NV456XY");
    expect(named).toHaveTextContent("Fiat Cronos");
    expect(named).toHaveTextContent("2022");
    const old = within(row).getByText("OLD111").closest("li") as HTMLElement;
    expect(within(old).getAllByText("Hilux")).toHaveLength(1);
    customers.pop();
  });

  it("searches by the typed term", async () => {
    renderList();
    await screen.findByText("Ana Pérez");
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), {
      target: { value: "ana" },
    });
    await waitFor(() =>
      expect(calls).toContainEqual(expect.objectContaining({ path: "/api/customers?q=ana" })),
    );
  });

  it("adds a customer with name and phone", async () => {
    renderList();
    await screen.findByText("Ana Pérez");
    fireEvent.click(screen.getByRole("button", { name: "Nuevo cliente" }));
    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "Marta" } });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "1177770000" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar cliente" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/customers",
          method: "POST",
          body: expect.objectContaining({ name: "Marta", phone: "1177770000" }),
        }),
      ),
    );
  });

  it("opens the customer and adds a vehicle from the drawer", async () => {
    renderList();
    await screen.findByText("Ana Pérez");
    fireEvent.click(screen.getByRole("button", { name: "Ver cliente: Ana Pérez" }));
    fireEvent.click(await screen.findByRole("button", { name: "Agregar vehículo" }));
    const form = await screen.findByRole("form", { name: "Agregar vehículo" });
    fireEvent.change(within(form).getByLabelText("Patente"), { target: { value: "AD456EF" } });
    fireEvent.change(within(form).getByLabelText("Auto"), { target: { value: "Renault Clio" } });
    fireEvent.change(within(form).getByLabelText("Modelo (opcional)"), {
      target: { value: "2019" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Agregar vehículo" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/customers/c1/vehicles",
          method: "POST",
          body: expect.objectContaining({ plate: "AD456EF", name: "Renault Clio", model: "2019" }),
        }),
      ),
    );
  });
});
