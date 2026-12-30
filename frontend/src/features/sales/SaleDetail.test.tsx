import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { SaleDetail } from "./SaleDetail";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const customers = [
  {
    id: "c1",
    name: "Ana Pérez",
    phone: "1155550000",
    vehicles: [{ id: "v1", plate: "AB123CD", model: "Gol" }],
  },
];
const base = {
  id: "sale1",
  customerId: "c1",
  vehicleId: "v1",
  lines: [
    {
      kind: "service",
      refId: "s1",
      name: "Lavado completo",
      quantity: 1,
      unitPrice: 5000,
      lineTotal: 5000,
    },
    { kind: "product", refId: "p1", name: "Cera", quantity: 2, unitPrice: 1500, lineTotal: 3000 },
  ],
  total: 8000,
  cost: 500,
  costKnown: true,
  margin: { pesos: 7500, percent: 94 },
  payment: { method: "transfer", channel: "modo" },
  status: "active",
  createdAt: "2026-03-02T15:30:00.000Z",
};

let sale: Record<string, unknown>;
let customerList: unknown[];
let saleStatus: number;
const calls: string[] = [];
let release: (() => void) | null;

beforeEach(() => {
  sale = { ...base };
  customerList = customers;
  saleStatus = 200;
  release = null;
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push(`${method} ${path}`);
      if (path === "/api/sales/sale1" && method === "GET") {
        return saleStatus === 200
          ? json(sale)
          : json(
              { error: { code: saleStatus === 404 ? "NOT_FOUND" : "INTERNAL", message: "x" } },
              saleStatus,
            );
      }
      if (path === "/api/sales/sale1/cancel") {
        if (release === null) await new Promise<void>((r) => (release = r));
        sale = { ...sale, status: "cancelled" };
        return json(sale);
      }
      if (path === "/api/customers") return json({ customers: customerList });
      if (path === "/api/products") return json({ products: [] });
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderDetail(onBack = vi.fn(), tweak?: (client: QueryClient) => void) {
  const client = createQueryClient();
  tweak?.(client);
  render(
    <QueryClientProvider client={client}>
      <SaleDetail saleId="sale1" onBack={onBack} />
    </QueryClientProvider>,
  );
  return onBack;
}

describe("SaleDetail", () => {
  it("shows date, status, customer, vehicle, lines, total, margin and payment", async () => {
    renderDetail();
    expect(await screen.findByRole("heading", { name: "Detalle de la venta" })).toHaveFocus();
    const main = document.body;
    await waitFor(() => expect(main).toHaveTextContent("Ana Pérez"));
    expect(main).toHaveTextContent("AB123CD · Gol");
    expect(main).toHaveTextContent("Activa");
    expect(main).toHaveTextContent(/02\/03\/2026/);
    expect(main).toHaveTextContent("Transferencia · MODO");
    const lines = screen.getAllByRole("listitem");
    expect(lines[0]).toHaveTextContent("Lavado completo");
    expect(lines[0]).toHaveTextContent("1 × $5.000");
    expect(lines[0]).toHaveTextContent("$5.000");
    expect(lines[1]).toHaveTextContent("Cera");
    expect(lines[1]).toHaveTextContent("2 × $1.500");
    expect(lines[1]).toHaveTextContent("$3.000");
    expect(within(screen.getByTestId("sale-total")).getByText("$8.000")).toBeInTheDocument();
    expect(main).toHaveTextContent("$7.500 · 94 %");
  });

  it("shows the name of the vehicle next to the plate, and the model after it", async () => {
    customerList = [
      {
        ...customers[0],
        vehicles: [{ id: "v1", plate: "AB123CD", name: "Fiat Cronos", model: "2022" }],
      },
    ];
    renderDetail();
    await waitFor(() => expect(document.body).toHaveTextContent("AB123CD · Fiat Cronos 2022"));
  });

  it("reads 'Sin registrar' when the sale has no payment", async () => {
    sale = { ...base, payment: null };
    renderDetail();
    expect(await screen.findByText("Sin registrar")).toBeInTheDocument();
  });

  it("leaves out the customer and the vehicle it cannot find, without breaking", async () => {
    customerList = [];
    renderDetail();
    expect(await screen.findByText("Lavado completo")).toBeInTheDocument();
    await waitFor(() => expect(calls).toContain("GET /api/customers"));
    expect(screen.queryByText("Cliente")).not.toBeInTheDocument();
    expect(screen.queryByText("Vehículo")).not.toBeInTheDocument();
  });

  it("goes back", async () => {
    const onBack = renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Volver a ventas" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("shows a loading state, then says when the sale does not exist", async () => {
    saleStatus = 404;
    renderDetail();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    expect(await screen.findByRole("alert")).toHaveTextContent("No encontramos esta venta.");
    expect(screen.queryByRole("button", { name: "Anular venta" })).not.toBeInTheDocument();
  });

  it("shows a generic error when the sale cannot be loaded", async () => {
    saleStatus = 500;
    renderDetail();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ocurrió un error inesperado. Intente de nuevo.",
    );
  });

  describe("cancelling", () => {
    it("asks first with the same text, and sends nothing when declined", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
      renderDetail();
      fireEvent.click(await screen.findByRole("button", { name: "Anular venta" }));
      const asked = String(confirm.mock.calls[0]?.[0]);
      expect(asked).toContain("Ana Pérez");
      expect(asked).toContain("$8.000");
      expect(asked).toContain("Si la venta descontó stock, se devuelve al inventario.");
      expect(asked).toContain("No se puede deshacer");
      expect(calls.filter((c) => c.includes("cancel"))).toHaveLength(0);
    });

    it("sends one request, disables the button while pending, then shows it cancelled", async () => {
      vi.spyOn(window, "confirm").mockReturnValue(true);
      const invalidated: unknown[] = [];
      renderDetail(vi.fn(), (client) => {
        const original = client.invalidateQueries.bind(client);
        client.invalidateQueries = ((filters: { queryKey: unknown[] }) => {
          invalidated.push({ queryKey: filters.queryKey });
          return original(filters);
        }) as typeof client.invalidateQueries;
      });
      const button = await screen.findByRole("button", { name: "Anular venta" });
      fireEvent.click(button);
      await waitFor(() => expect(button).toBeDisabled());
      fireEvent.click(button);
      expect(calls.filter((c) => c.includes("cancel"))).toHaveLength(1);
      release?.();
      expect(await screen.findByText("Anulada")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Anular venta" })).not.toBeInTheDocument();
      expect(invalidated).toContainEqual({ queryKey: ["products"] });
      expect(invalidated).toContainEqual({ queryKey: ["sales"] });
    });

    it("shows the refusal when the sale was already cancelled", async () => {
      vi.spyOn(window, "confirm").mockReturnValue(true);
      vi.mocked(fetch).mockImplementation(async (path, init) => {
        const method = init?.method ?? "GET";
        if (String(path).endsWith("/cancel") && method === "POST")
          return json({ error: { code: "ALREADY_CANCELLED", message: "x" } }, 409);
        if (path === "/api/customers") return json({ customers });
        return json(sale);
      });
      renderDetail();
      fireEvent.click(await screen.findByRole("button", { name: "Anular venta" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("La venta ya estaba anulada.");
    });

    it("offers no cancel button on a cancelled sale", async () => {
      sale = { ...base, status: "cancelled" };
      renderDetail();
      expect(await screen.findByText("Anulada")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Anular venta" })).not.toBeInTheDocument();
    });
  });

  it("has no accessibility violations", async () => {
    renderDetail();
    await screen.findByText("Lavado completo");
    const { violations } = await axe.run(document.body, {
      // jsdom has no layout, so contrast is left to the e2e run; the screen is rendered without its shell.
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
  });
});
