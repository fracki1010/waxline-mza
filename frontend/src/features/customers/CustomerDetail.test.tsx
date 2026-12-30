import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { CustomerDetail } from "./CustomerDetail";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const detail = {
  customer: {
    id: "c1",
    name: "Ana Pérez",
    phone: "1155550000",
    vehicles: [{ id: "v1", plate: "AB123CD", model: "Gol", vehicleTypeId: null }],
  },
  stats: { salesCount: 3, spent: 9000, lastVisit: "2026-03-02T12:00:00.000Z" },
  sales: [
    {
      id: "s1",
      createdAt: "2026-03-02T12:00:00.000Z",
      status: "active",
      total: 9000,
      vehiclePlate: "AB123CD",
      lines: [{ kind: "service", name: "Lavado completo", quantity: 3, lineTotal: 9000 }],
    },
    {
      id: "s2",
      createdAt: "2026-02-20T10:00:00.000Z",
      status: "cancelled",
      total: 500,
      vehiclePlate: null,
      lines: [{ kind: "product", name: "Cera", quantity: 1.5, lineTotal: 500 }],
    },
  ],
  appointments: [
    {
      id: "a1",
      start: "2026-03-10T10:00:00.000Z",
      end: "2026-03-10T11:00:00.000Z",
      status: "active",
      plate: "AB123CD",
      model: "Gol",
      serviceName: "Lavado básico",
    },
  ],
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/customers/c1") return json(detail);
      if (path === "/api/customers/c2") {
        return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
      }
      if (path === "/api/vehicle-types") return json({ vehicleTypes: [] });
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderDetail(customerId: string) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <CustomerDetail customerId={customerId} onBack={() => {}} />
    </QueryClientProvider>,
  );
}

describe("CustomerDetail", () => {
  it("shows the customer's stats, sales and appointments", async () => {
    renderDetail("c1");
    expect(await screen.findByRole("heading", { level: 1, name: "Ana Pérez" })).toBeVisible();

    const stats = screen.getByText("Ventas").closest("dl") as HTMLElement;
    expect(within(stats).getByText("3")).toBeVisible();
    expect(within(stats).getByText("$9.000")).toBeVisible();

    const sale = screen.getByText("Lavado completo × 3").closest("li") as HTMLElement;
    expect(sale).toHaveTextContent("AB123CD");

    const cancelled = screen.getByText("Cera × 1,5").closest("li") as HTMLElement;
    expect(cancelled).toHaveTextContent("Anulada");

    expect(screen.getByText(/Lavado básico/)).toBeVisible();
  });

  it("explains empty history instead of showing empty lists", async () => {
    const empty = { ...detail, sales: [], appointments: [] };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        if (path === "/api/customers/c1") return json(empty);
        return json({ vehicleTypes: [] });
      }),
    );
    renderDetail("c1");
    expect(await screen.findByText("Todavía no hay lavados registrados.")).toBeVisible();
    expect(screen.getByText("No hay citas para sus vehículos.")).toBeVisible();
  });

  it("says when the customer does not exist", async () => {
    renderDetail("c2");
    expect(await screen.findByRole("alert")).toHaveTextContent("No encontramos este cliente.");
  });

  it("shows the name, model and description of a vehicle, and only the model of an old one", async () => {
    const vehicles = [
      {
        id: "v1",
        plate: "AB123CD",
        name: "Fiat Cronos",
        model: "2022",
        description: "Rayón en la puerta.",
        vehicleTypeId: null,
        photos: [],
      },
      // Cached before names existed: no name, description or photos at all.
      { id: "v2", plate: "AC456EF", model: "Hilux", vehicleTypeId: null },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) =>
        path === "/api/customers/c1"
          ? json({ ...detail, customer: { ...detail.customer, vehicles } })
          : json({ vehicleTypes: [] }),
      ),
    );
    renderDetail("c1");
    const full = (await screen.findByText("Fiat Cronos")).closest("li") as HTMLElement;
    expect(full).toHaveTextContent("AB123CD");
    expect(full).toHaveTextContent("2022");
    expect(full).toHaveTextContent("Rayón en la puerta.");
    expect(screen.getByRole("button", { name: "Editar vehículo AB123CD" })).toBeVisible();

    const old = screen.getByText("AC456EF").closest("li") as HTMLElement;
    expect(within(old).getAllByText("Hilux")).toHaveLength(1); // the model stands in for the name, once
    expect(screen.getByRole("button", { name: "Editar vehículo AC456EF" })).toBeVisible();
  });
});
