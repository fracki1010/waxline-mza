import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../shared/messages";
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
  { id: "c2", name: "Raúl Sosa", phone: "1155550001", vehicles: [] },
  {
    id: "c3",
    name: "Eva Nova",
    phone: "1155550003",
    vehicles: [{ id: "v3", plate: "NV456XY", name: "Fiat Cronos", model: "2022" }],
  },
];
const services = [
  { id: "s1", name: "Lavado completo", active: true, price: 5000 },
  { id: "s2", name: "Encerado", active: true, price: null },
  { id: "s3", name: "Pulido", active: false, price: 9000 },
];
const products = [
  { id: "p1", name: "Cera", unit: "lata", price: 1500, quantity: "4.000", active: true },
];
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
      if (path === "/api/products") return json({ products });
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

// Picks the car by its plate and adds the service.
async function fillSale() {
  await screen.findByRole("button", { name: "Agregar: Lavado completo" });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ab 123" } });
  fireEvent.click(await screen.findByRole("button", { name: /AB123CD/ }));
  fireEvent.click(screen.getByRole("button", { name: "Agregar: Lavado completo" }));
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
    await fillSale();
    fireEvent.click(screen.getByRole("radio", { name: "Efectivo" }));
    fireEvent.click(screen.getByRole("button", { name: /^Registrar venta/ }));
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

  describe("the car and what was sold", () => {
    async function openForm() {
      renderScreen();
      await screen.findAllByText(/Ana Pérez/);
      fireEvent.click(screen.getByRole("button", { name: "Nueva venta" }));
      await screen.findByRole("button", { name: "Agregar: Lavado completo" });
    }
    const submit = () => fireEvent.click(screen.getByRole("button", { name: /^Registrar venta/ }));
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

    it("shows the car that was picked and lets it be changed, keeping the focus", async () => {
      await openForm();
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ana" } });
      press(/AB123CD/);
      expect(screen.queryByRole("searchbox")).toBeNull();
      const change = screen.getByRole("button", { name: "Cambiar" });
      expect(change).toHaveFocus();
      fireEvent.click(change);
      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("shows the name of the vehicle with its plate while picking and after", async () => {
      await openForm();
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "nova" } });
      const result = await screen.findByRole("button", { name: /NV456XY/ });
      expect(result).toHaveTextContent("Fiat Cronos 2022");
      fireEvent.click(result);
      expect(screen.getByText("Fiat Cronos 2022")).toBeVisible();
      expect(screen.getByText("NV456XY")).toBeVisible();
    });

    it("shows a customer without vehicles but does not let it be picked", async () => {
      await openForm();
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "raul" } });
      expect(screen.getByText("Raúl Sosa")).toBeVisible();
      expect(screen.getByText("Sin vehículos cargados.")).toBeVisible();
      expect(screen.queryByRole("button", { name: /Raúl Sosa/ })).toBeNull();
    });

    describe("the lists it needs", () => {
      const answerWith = (customersAnswer: () => unknown, servicesAnswer: () => unknown) => {
        const usual = vi.mocked(fetch).getMockImplementation()!;
        vi.mocked(fetch).mockImplementation((async (path: string, init?: RequestInit) =>
          path === "/api/customers"
            ? customersAnswer()
            : path === "/api/services"
              ? servicesAnswer()
              : usual(path, init)) as typeof fetch);
      };
      const open = () => {
        renderScreen();
        press("Nueva venta");
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ana" } });
        return screen.getByRole("dialog");
      };

      it("show shapes, not an empty message, while they load", () => {
        const never = () => new Promise(() => {});
        answerWith(never, never);
        const sheet = open();
        expect(sheet.querySelectorAll(".skeleton")).toHaveLength(2);
        expect(sheet).not.toHaveTextContent(messages.customersEmpty);
        expect(sheet).not.toHaveTextContent(messages.noPricedServices);
      });

      it("say so when they are empty", async () => {
        answerWith(
          () => json({ customers: [] }),
          () => json({ services: [] }),
        );
        const sheet = open();
        await waitFor(() => expect(sheet).toHaveTextContent(messages.noPricedServices));
        expect(sheet).toHaveTextContent(messages.customersEmpty);
        expect(sheet.querySelector(".skeleton")).toBeNull();
      });

      it("say so when they fail", async () => {
        const refused = () => json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
        answerWith(refused, refused);
        const sheet = open();
        await waitFor(() =>
          expect(within(sheet).getAllByText(messages.genericError)).toHaveLength(2),
        );
        expect(sheet.querySelector(".skeleton")).toBeNull();
      });
    });

    it("lists only what can be sold", async () => {
      await openForm();
      expect(screen.queryByText("Encerado")).toBeNull();
      expect(screen.queryByText("Pulido")).toBeNull();
    });

    it("adds, types and removes a quantity, with the total in the button", async () => {
      await openForm();
      press("Agregar: Lavado completo");
      press("Sumar uno: Lavado completo");
      expect(screen.getByRole("button", { name: /^Registrar venta/ })).toHaveTextContent("$10.000");
      const quantity = screen.getByLabelText("Cantidad: Lavado completo");
      fireEvent.change(quantity, { target: { value: "" } });
      fireEvent.change(quantity, { target: { value: "3" } });
      expect(screen.getByRole("button", { name: /^Registrar venta/ })).toHaveTextContent("$15.000");
      for (let i = 0; i < 3; i++) press("Quitar uno: Lavado completo");
      expect(screen.queryByLabelText("Cantidad: Lavado completo")).toBeNull();
      expect(screen.getByRole("button", { name: "Agregar: Lavado completo" })).toHaveFocus();
    });

    it("keeps the line while a zero is being typed over", async () => {
      await openForm();
      press("Agregar: Lavado completo");
      const quantity = screen.getByLabelText("Cantidad: Lavado completo");
      fireEvent.change(quantity, { target: { value: "0" } });
      fireEvent.change(quantity, { target: { value: "20" } });
      expect(quantity).toBeInTheDocument();
      expect(quantity).toHaveValue(20);
    });

    it("goes back to an invalid quantity left in the other list", async () => {
      await openForm();
      await fillSale();
      fireEvent.change(screen.getByLabelText("Cantidad: Lavado completo"), {
        target: { value: "" },
      });
      fireEvent.click(screen.getByRole("radio", { name: "Productos" }));
      submit();
      expect(screen.getByRole("alert")).toBeVisible();
      expect(screen.getByLabelText("Cantidad: Lavado completo")).toHaveFocus();
      expect(calls.some((c) => c.method === "POST")).toBe(false);
    });

    it("keeps services and products together in one sale", async () => {
      await openForm();
      await fillSale();
      fireEvent.click(screen.getByRole("radio", { name: "Productos" }));
      press("Agregar: Cera");
      expect(screen.getByRole("radio", { name: "Servicios (1)" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("radio", { name: "Efectivo" }));
      submit();
      await waitFor(() =>
        expect(calls.find((c) => c.path === "/api/sales" && c.method === "POST")?.body).toEqual(
          expect.objectContaining({
            lines: [
              { kind: "service", refId: "s1", quantity: 1 },
              { kind: "product", refId: "p1", quantity: 1 },
            ],
          }),
        ),
      );
    });

    it("says what is missing and takes the focus there, one thing at a time", async () => {
      await openForm();
      submit();
      expect(screen.getByRole("alert")).toHaveTextContent("Elegí el vehículo del cliente.");
      expect(screen.getByRole("searchbox")).toHaveFocus();
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ab123" } });
      press(/AB123CD/);
      submit();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Agregá al menos un servicio o producto.",
      );
      expect(screen.getByRole("radio", { name: "Servicios" })).toHaveFocus();
      expect(calls.some((c) => c.method === "POST")).toBe(false);
    });
  });

  describe("the payment in the new-sale form", () => {
    async function openForm() {
      renderScreen();
      await screen.findAllByText(/Ana Pérez/);
      fireEvent.click(screen.getByRole("button", { name: "Nueva venta" }));
      await fillSale();
    }
    const submit = () => fireEvent.click(screen.getByRole("button", { name: /^Registrar venta/ }));
    const posted = () => calls.filter((c) => c.path === "/api/sales" && c.method === "POST");

    it("asks for the quantity sold, not the stock", async () => {
      await openForm();
      expect(screen.getByLabelText("Cantidad: Lavado completo")).toHaveValue(1);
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
