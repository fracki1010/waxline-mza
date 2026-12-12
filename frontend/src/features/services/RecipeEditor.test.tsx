import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { RecipeEditor } from "./RecipeEditor";
import type { Service } from "./services";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const calls: { path: string; method: string; body?: string }[] = [];

const service: Service = {
  id: "s1",
  name: "Lavado completo",
  active: true,
  price: 4000,
  category: "lavados",
  durationMinutes: 45,
  recipe: [],
  cost: null,
  costKnown: false,
  margin: null,
};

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
];

const vehicleTypes = [
  { id: "t1", name: "auto", weight: "1.000", active: true },
  { id: "t2", name: "camioneta", weight: "2.000", active: true },
];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body as string | undefined });
      if (method === "GET" && path === "/api/products") return json({ products });
      if (method === "GET" && path === "/api/vehicle-types") return json({ vehicleTypes });
      if (method === "PUT" && path === "/api/services/s1/recipe") {
        const body = JSON.parse(init?.body as string) as { lines: { mode: string }[] };
        const recipe =
          body.lines[0]?.mode === "direct"
            ? [{ productId: "p1", mode: "direct", amount: "0.100" }]
            : [{ productId: "p1", mode: "vehicles", amount: "1.400", counts: {} }];
        return json({ ...service, recipe, cost: 100, costKnown: true });
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderEditor() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RecipeEditor service={service} />
    </QueryClientProvider>,
  );
}

describe("RecipeEditor", () => {
  it("adds a direct line and saves it, showing the amount the server computed", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar línea" }));
    fireEvent.change(screen.getByLabelText("Elemento"), { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Cantidad por trabajo"), {
      target: { value: "0.1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar receta" }));

    expect(await screen.findByText("0.100")).toBeInTheDocument();
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: "/api/services/s1/recipe",
        method: "PUT",
        body: '{"lines":[{"productId":"p1","mode":"direct","amount":0.1}]}',
      }),
    );
  });

  it("adds a vehicle line with a count per vehicle type", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar línea" }));
    fireEvent.change(screen.getByLabelText("Elemento"), { target: { value: "p1" } });
    fireEvent.change(screen.getByLabelText("Tipo de línea"), { target: { value: "vehicles" } });
    fireEvent.change(await screen.findByLabelText("auto"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("camioneta"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar receta" }));

    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/services/s1/recipe",
          method: "PUT",
          body: '{"lines":[{"productId":"p1","mode":"vehicles","counts":{"t1":5,"t2":1}}]}',
        }),
      ),
    );
    const row = screen.getByRole("list", { name: "Receta" });
    expect(within(row).getByText("1.400")).toBeInTheDocument();
  });
});
