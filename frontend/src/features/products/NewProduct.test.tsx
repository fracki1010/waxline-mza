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

  it("sends unit cost and yield only when they are filled in", async () => {
    renderNewProduct();
    fireEvent.change(screen.getByLabelText("Nombre del producto"), { target: { value: "Cera" } });
    fireEvent.change(screen.getByLabelText("Unidad"), { target: { value: "lata" } });
    fireEvent.change(screen.getByLabelText("Precio (pesos)"), { target: { value: "1500" } });
    fireEvent.change(screen.getByLabelText("Costo unitario (pesos)"), {
      target: { value: "900" },
    });
    fireEvent.change(screen.getByLabelText("Autos que rinde una unidad"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Agregar producto" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === "POST")?.body ?? "{}")).toEqual(
      expect.objectContaining({ unitCost: 900, yieldAutos: 4, quantity: 0 }),
    );
  });

  it("omits unit cost and yield when they are left empty", async () => {
    const onBack = renderNewProduct();
    fireEvent.change(screen.getByLabelText("Nombre del producto"), { target: { value: "Cera" } });
    fireEvent.change(screen.getByLabelText("Unidad"), { target: { value: "lata" } });
    fireEvent.change(screen.getByLabelText("Precio (pesos)"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar producto" }));
    await waitFor(() => expect(onBack).toHaveBeenCalled());
    const body = JSON.parse(calls.find((c) => c.method === "POST")?.body ?? "{}");
    expect(body).not.toHaveProperty("unitCost");
    expect(body).not.toHaveProperty("yieldAutos");
  });

  it.each([
    ["an empty name", { "Nombre del producto": "" }],
    ["a price that is not whole pesos", { "Precio (pesos)": "10.5" }],
    ["a negative stock", { "Cantidad en stock": "-1" }],
    ["a negative unit cost", { "Costo unitario (pesos)": "-5" }],
    ["a yield of zero", { "Autos que rinde una unidad": "0" }],
  ])("blocks the save with %s and sends nothing", (_case, override) => {
    renderNewProduct();
    const values: Record<string, string> = {
      "Nombre del producto": "Cera",
      Unidad: "lata",
      "Precio (pesos)": "1500",
      ...override,
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.submit(screen.getByRole("form", { name: "Agregar producto" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("keeps what was typed and shows the refusal when the server rejects the product", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: { code: "VALIDATION_ERROR", message: "x" } }, 400)),
    );
    renderNewProduct();
    fireEvent.change(screen.getByLabelText("Nombre del producto"), { target: { value: "Cera" } });
    fireEvent.change(screen.getByLabelText("Unidad"), { target: { value: "lata" } });
    fireEvent.change(screen.getByLabelText("Precio (pesos)"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar producto" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre del producto")).toHaveValue("Cera");
    expect(screen.getByLabelText("Precio (pesos)")).toHaveValue(1500);
  });
});
