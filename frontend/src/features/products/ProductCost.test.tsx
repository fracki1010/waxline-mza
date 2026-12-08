import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { ProductList } from "./ProductList";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const calls: { path: string; method: string; body?: string }[] = [];

const products = [
  {
    id: "p1",
    name: "Shampoo",
    unit: "litro",
    price: 4000,
    quantity: "10.000",
    unitCost: 1000,
    yieldAutos: "5.000",
    active: true,
  },
  {
    id: "p2",
    name: "Cera",
    unit: "frasco",
    price: 2500,
    quantity: "3.000",
    unitCost: null,
    yieldAutos: null,
    active: true,
  },
];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body as string | undefined });
      if (method === "GET") return json({ products });
      if (method === "POST") return json({ id: "p3" }, 201);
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

describe("product unit cost and yield", () => {
  it("adds a product with a unit cost and a yield", async () => {
    renderList();
    await screen.findByText("Shampoo");
    fireEvent.click(screen.getByRole("button", { name: "Nuevo producto" }));
    const form = screen.getByRole("form", { name: "Agregar producto" });
    fireEvent.change(within(form).getByLabelText("Nombre del producto"), {
      target: { value: "Cera líquida" },
    });
    fireEvent.change(within(form).getByLabelText("Unidad"), { target: { value: "litro" } });
    fireEvent.change(within(form).getByLabelText("Precio (pesos)"), { target: { value: "3000" } });
    fireEvent.change(within(form).getByLabelText("Costo unitario (pesos)"), {
      target: { value: "900" },
    });
    fireEvent.change(within(form).getByLabelText("Autos que rinde una unidad"), {
      target: { value: "4" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Agregar producto" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/products",
          method: "POST",
          body: expect.stringContaining('"unitCost":900'),
        }),
      ),
    );
    expect(calls.find((c) => c.method === "POST")?.body).toContain('"yieldAutos":4');
  });

  it("shows 'sin costo' for a product whose unit cost is not known", async () => {
    renderList();
    const row = (await screen.findByText("Cera")).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("sin costo");
    const known = (await screen.findByText("Shampoo")).closest("li") as HTMLElement;
    expect(known).not.toHaveTextContent("sin costo");
  });
});
