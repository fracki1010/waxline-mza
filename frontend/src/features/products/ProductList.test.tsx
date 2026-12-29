import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../shared/messages";
import { createQueryClient } from "../../shared/queryClient";
import { ProductList } from "./ProductList";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const products = [
  { id: "p1", name: "Cera", unit: "lata", price: 1500, quantity: "3.000", active: true },
  { id: "p2", name: "Shampoo", unit: "litro", price: 800, quantity: "2.500", active: false },
];

const calls: { path: string; method: string; body?: string }[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body as string | undefined });
      if (method === "GET") return json({ products });
      if (path === "/api/products" && method === "POST") {
        return json({ id: "p3" }, 201);
      }
      if (path === "/api/products/p1/adjust") {
        return json({ error: { code: "INSUFFICIENT_STOCK", message: "x" } }, 409);
      }
      if (path === "/api/products/p2" && method === "PATCH") return json({ id: "p2" });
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
      <ProductList />
    </QueryClientProvider>,
  );
}

describe("ProductList", () => {
  it("shows stock and marks inactive products", async () => {
    renderList();
    const inactive = (await screen.findByText("Shampoo")).closest("li") as HTMLElement;
    expect(inactive).toHaveTextContent("Inactivo");
    const active = screen.getByText("Cera").closest("li") as HTMLElement;
    expect(active).toHaveTextContent("3 lata");
    expect(active).not.toHaveTextContent("3.000");
    expect(inactive).toHaveTextContent("2,5 litro");
  });

  it("keeps the stock sheet icon buttons from inheriting the global button padding", async () => {
    renderList();
    const row = (await screen.findByText("Cera")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Ajustar stock" }));
    const sheet = screen.getByRole("dialog");
    for (const name of [messages.decreaseStock, messages.increaseStock]) {
      expect(within(sheet).getByRole("button", { name })).toHaveClass("p-0");
    }
    expect(within(sheet).getByLabelText("Stock nuevo (lata)")).toHaveValue(3);
    expect(within(sheet).getByText("Ahora hay 3 lata.")).toBeInTheDocument();
  });

  it("opens the new product screen from the floating button", async () => {
    renderList();
    await screen.findByText("Cera");
    fireEvent.click(screen.getByRole("button", { name: "Nuevo producto" }));
    expect(screen.getByRole("form", { name: "Agregar producto" })).toBeInTheDocument();
    expect(screen.queryByText("Cera")).not.toBeInTheDocument();
  });

  it("shows the stock refusal when an adjustment would leave negative stock", async () => {
    renderList();
    const row = (await screen.findByText("Cera")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Ajustar stock" }));
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Sumar uno" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(within(sheet).getByRole("alert")).toHaveTextContent(
        "No hay stock suficiente para esa venta.",
      ),
    );
  });

  it("sends the exact difference for a stock that was typed", async () => {
    renderList();
    // 2.5 in stock: a plain float subtraction gives 0.30000000000000027.
    const row = (await screen.findByText(/^Shampoo|^Silicona|^Desengrasante/)).closest(
      "li",
    ) as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Ajustar stock" }));
    const sheet = screen.getByRole("dialog");
    fireEvent.change(within(sheet).getByLabelText(/Stock nuevo/), { target: { value: "2.8" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(calls).toContainEqual(expect.objectContaining({ body: '{"delta":0.3,"reason":""}' })),
    );
  });

  it("sends the reason written with a stock change", async () => {
    renderList();
    const row = (await screen.findByText("Cera")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Ajustar stock" }));
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Sumar uno" }));
    fireEvent.change(within(sheet).getByLabelText("Motivo del cambio (opcional)"), {
      target: { value: " Compra al proveedor " },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/products/p1/adjust",
          method: "POST",
          body: '{"delta":1,"reason":"Compra al proveedor"}',
        }),
      ),
    );
  });

  it("removes a product from the list only after confirming", async () => {
    const confirm = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    renderList();
    const row = (await screen.findByText("Cera")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Eliminar" }));
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);

    fireEvent.click(within(row).getByRole("button", { name: "Eliminar" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/products/p1",
          method: "PATCH",
          body: '{"archived":true}',
        }),
      ),
    );
    expect(confirm).toHaveBeenCalledTimes(2);
    confirm.mockRestore();
  });

  it("reactivates an inactive product", async () => {
    renderList();
    const row = (await screen.findByText("Shampoo")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("checkbox"));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/products/p2",
          method: "PATCH",
          body: '{"active":true}',
        }),
      ),
    );
  });
});
