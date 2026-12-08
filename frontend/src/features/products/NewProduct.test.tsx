import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { NewProduct } from "./NewProduct";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const calls: { path: string; method: string; body?: string }[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body as string | undefined });
      if (path === "/api/products" && method === "POST") return json({ id: "p3" }, 201);
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderNewProduct(onBack = vi.fn()) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <NewProduct onBack={onBack} />
    </QueryClientProvider>,
  );
  return onBack;
}

describe("NewProduct", () => {
  it("adds a product with its name, unit, price and stock, then goes back", async () => {
    const onBack = renderNewProduct();
    fireEvent.change(screen.getByLabelText("Nombre del producto"), {
      target: { value: "Cera líquida" },
    });
    fireEvent.change(screen.getByLabelText("Unidad"), { target: { value: "botella" } });
    fireEvent.change(screen.getByLabelText("Precio (pesos)"), { target: { value: "2000" } });
    fireEvent.change(screen.getByLabelText("Cantidad en stock"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar producto" }));
    await waitFor(() => expect(onBack).toHaveBeenCalled());
    const created = calls.find((c) => c.method === "POST");
    expect(created?.path).toBe("/api/products");
    expect(JSON.parse(created?.body ?? "{}")).toEqual(
      expect.objectContaining({ name: "Cera líquida", unit: "botella", price: 2000, quantity: 5 }),
    );
  });

  it("returns to the list without saving", () => {
    const onBack = renderNewProduct();
    fireEvent.click(screen.getByRole("button", { name: "Volver a productos" }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(calls).toHaveLength(0);
  });
});
