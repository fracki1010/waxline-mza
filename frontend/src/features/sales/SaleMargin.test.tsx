import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { SalesScreen } from "./SalesScreen";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const line = {
  kind: "service",
  refId: "s1",
  name: "Lavado completo",
  quantity: 1,
  unitPrice: 4000,
  lineTotal: 4000,
};

const sales = [
  {
    id: "v1",
    customerId: "c1",
    vehicleId: "v1",
    lines: [line],
    total: 4000,
    cost: 100,
    costKnown: true,
    margin: { pesos: 3900, percent: 98 },
    status: "active",
    createdAt: new Date().toISOString(),
  },
  {
    id: "v2",
    customerId: "c1",
    vehicleId: "v1",
    lines: [{ ...line, name: "Encerado" }],
    total: 4000,
    cost: null,
    costKnown: false,
    margin: null,
    status: "active",
    createdAt: new Date().toISOString(),
  },
];

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path.startsWith("/api/sales")) return json({ sales });
      if (path.startsWith("/api/customers")) {
        return json({
          customers: [{ id: "c1", name: "María", phone: "1155550001", vehicles: [] }],
        });
      }
      if (path === "/api/products") return json({ products: [] });
      if (path === "/api/services") return json({ services: [] });
      return json({});
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("margin on the sales screen", () => {
  it("shows the margin of each sale, and 'sin costo' when its cost is unknown", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <SalesScreen />
      </QueryClientProvider>,
    );
    const known = (await screen.findByText(/Lavado completo/)).closest("li") as HTMLElement;
    expect(within(known).getByText("$3.900 · 98 %")).toBeInTheDocument();
    const unknown = (await screen.findByText(/Encerado/)).closest("li") as HTMLElement;
    expect(within(unknown).getByText("sin costo")).toBeInTheDocument();
  });
});
