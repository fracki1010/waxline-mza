import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { SalesScreen } from "./SalesScreen";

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
];
const services = [{ id: "s1", name: "Lavado completo", active: true, price: 5000 }];
const sales = [
  {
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
      { kind: "product", refId: "p1", name: "Cera", quantity: "2.500", unitPrice: 0, lineTotal: 0 },
    ],
    total: 5000,
    payment: { method: "transfer", channel: "mercado-pago" },
    status: "active",
    createdAt: new Date().toISOString(),
  },
  {
    id: "sale2",
    customerId: "c1",
    vehicleId: "v1",
    lines: [
      { kind: "product", refId: "p1", name: "Cera", quantity: 1, unitPrice: 800, lineTotal: 800 },
    ],
    total: 800,
    payment: { method: "cash" },
    status: "cancelled",
    createdAt: new Date().toISOString(),
  },
  {
    id: "sale3",
    customerId: "c1",
    vehicleId: "v1",
    lines: [
      { kind: "product", refId: "p1", name: "Cera", quantity: 1, unitPrice: 900, lineTotal: 900 },
    ],
    total: 900,
    payment: null,
    status: "active",
    createdAt: new Date().toISOString(),
  },
];

const calls: { path: string; method: string; body?: string }[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
      if (path.startsWith("/api/sales?") && method === "GET") return json({ sales });
      if (path === "/api/sales" && method === "POST") {
        return json({ error: { code: "INSUFFICIENT_STOCK", message: "x" } }, 409);
      }
      if (path === "/api/sales/sale1") return json({ error: { code: "INTERNAL" } }, 500);
      if (path === "/api/customers") return json({ customers });
      if (path === "/api/services") return json({ services });
      if (path === "/api/products") return json({ products: [] });
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderScreen() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <SalesScreen />
    </QueryClientProvider>,
  );
}

describe("SalesScreen", () => {
  it("lists the day's sales with customer, total and lines", async () => {
    renderScreen();
    const row = (await screen.findByText(/\$5\.000/)).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("Ana Pérez");
    expect(row).toHaveTextContent("Lavado completo × 1");
    expect(row).toHaveTextContent("Cera × 2,5");
  });

  describe("the sale card", () => {
    it("is one button named with the time, the customer and the total", async () => {
      renderScreen();
      const card = await screen.findByRole("button", { name: /Ana Pérez.*\$5\.000/ });
      expect(card).toHaveAccessibleName(/^\d\d:\d\d · Ana Pérez · \$5\.000/);
      expect(card.closest("li")?.querySelectorAll("button")).toHaveLength(1);
    });

    it("shows the payment of each sale and 'Sin registrar' when there is none", async () => {
      renderScreen();
      await screen.findAllByText(/Ana Pérez/);
      const cards = screen.getAllByRole("listitem");
      expect(cards[0]).toHaveTextContent("Transferencia · Mercado Pago");
      expect(cards[1]).toHaveTextContent("Efectivo");
      expect(cards[2]).toHaveTextContent("Sin registrar");
    });

    it("keeps a cancelled sale visible as cancelled", async () => {
      renderScreen();
      await screen.findAllByText(/Ana Pérez/);
      expect(screen.getAllByRole("listitem")[1]).toHaveTextContent("Anulada");
    });

    it("has no cancel button", async () => {
      renderScreen();
      await screen.findAllByText(/Ana Pérez/);
      expect(screen.queryByRole("button", { name: /Anular venta/ })).not.toBeInTheDocument();
    });

    it("opens the detail, and going back returns to the same day with focus on that card", async () => {
      renderScreen();
      const day = "2026-01-05";
      fireEvent.change(screen.getByLabelText("Día"), { target: { value: day } });
      fireEvent.click(await screen.findByRole("button", { name: /\$5\.000/ }));
      expect(await screen.findByRole("heading", { name: "Detalle de la venta" })).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Volver a ventas" }));
      expect(await screen.findByRole("heading", { name: "Ventas" })).toBeVisible();
      expect((screen.getByLabelText("Día") as HTMLInputElement).value).toBe(day);
      expect(screen.getByRole("button", { name: /\$5\.000/ })).toHaveFocus();
    });

    it("does not take the focus back when that day is shown again", async () => {
      renderScreen();
      const dayInput = () => screen.getByLabelText("Día") as HTMLInputElement;
      const first = dayInput().value;
      fireEvent.click(await screen.findByRole("button", { name: /\$5\.000/ }));
      fireEvent.click(await screen.findByRole("button", { name: "Volver a ventas" }));
      await screen.findByRole("button", { name: /\$5\.000/ });
      dayInput().focus();
      fireEvent.change(dayInput(), { target: { value: "2026-01-05" } });
      await screen.findByRole("button", { name: /\$5\.000/ });
      fireEvent.change(dayInput(), { target: { value: first } });
      await screen.findByRole("button", { name: /\$5\.000/ });
      expect(dayInput()).toHaveFocus();
    });

    it("shows the listed sale when the server cannot answer for it", async () => {
      renderScreen();
      fireEvent.click(await screen.findByRole("button", { name: /\$5\.000/ }));
      await waitFor(() => expect(calls.some((c) => c.path === "/api/sales/sale1")).toBe(true));
      await waitFor(() => expect(screen.getByText("Transferencia · Mercado Pago")).toBeVisible());
      await new Promise((r) => setTimeout(r, 50));
      expect(screen.getByText("Transferencia · Mercado Pago")).toBeVisible();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  it("shows the stock refusal message when the API rejects a sale", async () => {
    renderScreen();
    await screen.findAllByText(/Ana Pérez/);
    fireEvent.click(screen.getByRole("button", { name: "Nueva venta" }));
    // Options load asynchronously; selecting before they exist leaves the select empty.
    await screen.findByRole("option", { name: "Ana Pérez" });
    await screen.findByRole("option", { name: /Lavado completo/ });
    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "c1" } });
    fireEvent.change(screen.getByLabelText("Vehículo"), { target: { value: "v1" } });
    fireEvent.change(screen.getByLabelText("Elemento"), { target: { value: "s1" } });
    fireEvent.click(screen.getByRole("radio", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No hay stock suficiente para esa venta.",
      ),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: "/api/sales",
        method: "POST",
        body: expect.objectContaining({
          customerId: "c1",
          vehicleId: "v1",
          lines: [{ kind: "service", refId: "s1", quantity: 1 }],
          payment: { method: "cash" },
        }),
      }),
    );
  });

  describe("the payment in the new-sale form", () => {
    async function openForm() {
      renderScreen();
      await screen.findAllByText(/Ana Pérez/);
      fireEvent.click(screen.getByRole("button", { name: "Nueva venta" }));
      await screen.findByRole("option", { name: "Ana Pérez" });
      await screen.findByRole("option", { name: /Lavado completo/ });
      fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "c1" } });
      fireEvent.change(screen.getByLabelText("Vehículo"), { target: { value: "v1" } });
      fireEvent.change(screen.getByLabelText("Elemento"), { target: { value: "s1" } });
    }
    const submit = () => fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));
    const posted = () => calls.filter((c) => c.path === "/api/sales" && c.method === "POST");

    it("asks for the quantity sold, not the stock", async () => {
      await openForm();
      expect(screen.getByLabelText("Cantidad")).toHaveValue(1);
    });

    it("asks how it was paid with nothing preselected", async () => {
      await openForm();
      const group = screen.getByRole("radiogroup", { name: "Forma de pago" });
      const radios = within(group).getAllByRole("radio");
      expect(radios.map((r) => r.getAttribute("value"))).toEqual(["cash", "transfer"]);
      expect(radios.some((r) => (r as HTMLInputElement).checked)).toBe(false);
      expect(screen.queryByRole("radiogroup", { name: "¿Dónde la recibió?" })).toBeNull();
    });

    it("asks where a transfer was received, with the nine channels", async () => {
      await openForm();
      fireEvent.click(screen.getByRole("radio", { name: "Transferencia" }));
      const group = screen.getByRole("radiogroup", { name: "¿Dónde la recibió?" });
      const radios = within(group).getAllByRole("radio");
      const names = [
        "Mercado Pago",
        "Naranja X",
        "Ualá",
        "Cuenta DNI",
        "Personal Pay",
        "MODO",
        "Brubank",
        "Banco",
        "Otra",
      ];
      expect(radios).toHaveLength(9);
      radios.forEach((radio, i) => expect(radio).toHaveAccessibleName(names[i]));
      // The wallet initials are decoration; the name is what is read.
      expect(radios[0]?.parentElement?.querySelector("[aria-hidden='true']")).toHaveTextContent(
        "MP",
      );
    });

    it("clears the channel when switching to cash", async () => {
      await openForm();
      fireEvent.click(screen.getByRole("radio", { name: "Transferencia" }));
      fireEvent.click(screen.getByRole("radio", { name: /Ualá/ }));
      fireEvent.click(screen.getByRole("radio", { name: "Efectivo" }));
      expect(screen.queryByRole("radiogroup", { name: "¿Dónde la recibió?" })).toBeNull();
      submit();
      await waitFor(() => expect(posted()).toHaveLength(1));
      expect(posted()[0]?.body).toMatchObject({ payment: { method: "cash" } });
      expect(JSON.stringify(posted()[0]?.body)).not.toContain("uala");
    });

    it("refuses a sale without a payment, says so and focuses the first group", async () => {
      await openForm();
      submit();
      expect(await screen.findByRole("alert")).toHaveTextContent("Elegí cómo se pagó la venta.");
      expect(screen.getByRole("radio", { name: "Efectivo" })).toHaveFocus();
      expect(posted()).toHaveLength(0);
    });

    it("refuses a transfer without a channel and focuses the first channel", async () => {
      await openForm();
      fireEvent.click(screen.getByRole("radio", { name: "Transferencia" }));
      submit();
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Elegí dónde se recibió la transferencia.",
      );
      expect(screen.getByRole("radio", { name: /Mercado Pago/ })).toHaveFocus();
      expect(posted()).toHaveLength(0);
      fireEvent.click(screen.getByRole("radio", { name: /Mercado Pago/ }));
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("sends the transfer with its channel", async () => {
      await openForm();
      fireEvent.click(screen.getByRole("radio", { name: "Transferencia" }));
      fireEvent.click(screen.getByRole("radio", { name: "Banco" }));
      submit();
      await waitFor(() => expect(posted()).toHaveLength(1));
      expect(posted()[0]?.body).toMatchObject({ payment: { method: "transfer", channel: "bank" } });
    });

    it("has no accessibility violations", async () => {
      await openForm();
      fireEvent.click(screen.getByRole("radio", { name: "Transferencia" }));
      const { violations } = await axe.run(document.body, {
        // jsdom has no layout, so contrast is left to the e2e run; the screen is rendered without its shell.
        rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
      });
      expect(violations.map((v) => v.id)).toEqual([]);
    });
  });
});
