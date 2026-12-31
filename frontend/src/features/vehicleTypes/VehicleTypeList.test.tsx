import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { VehicleTypeList } from "./VehicleTypeList";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const calls: { path: string; method: string; body?: string }[] = [];
let types = [
  { id: "t1", name: "auto", weight: "1.000", active: true },
  { id: "t2", name: "camioneta", weight: "2.000", active: true },
];

beforeEach(() => {
  calls.length = 0;
  types = [
    { id: "t1", name: "auto", weight: "1.000", active: true },
    { id: "t2", name: "camioneta", weight: "2.000", active: true },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body as string | undefined });
      if (method === "GET") return json({ vehicleTypes: types });
      if (method === "POST") {
        const body = JSON.parse(init?.body as string) as { name: string; weight: number };
        if (body.weight > 10) {
          return json({ error: { code: "INVALID_WEIGHT", message: "x" } }, 400);
        }
        const created = { id: "t3", name: body.name, weight: "3.000", active: true };
        types = [...types, created];
        return json(created, 201);
      }
      if (method === "PATCH" && path === "/api/vehicle-types/t2") {
        const body = JSON.parse(init?.body as string) as { weight: number };
        types = types.map((t) => (t.id === "t2" ? { ...t, weight: body.weight.toFixed(3) } : t));
        return json({ ...types[1] });
      }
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
      <VehicleTypeList />
    </QueryClientProvider>,
  );
}

describe("VehicleTypeList", () => {
  it("shows list shapes while loading and swaps them for the rows", async () => {
    renderList();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    await screen.findByText("camioneta");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("lists each vehicle type with its weight", async () => {
    renderList();
    const row = (await screen.findByText("camioneta")).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("2.000");
  });

  it("adds a vehicle type with a name and a weight", async () => {
    renderList();
    await screen.findByText("camioneta");
    fireEvent.change(screen.getByLabelText("Nombre del tipo"), {
      target: { value: "furgón" },
    });
    fireEvent.change(screen.getByLabelText("Peso relativo"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar tipo" }));
    await waitFor(() => expect(screen.getByText("furgón")).toBeInTheDocument());
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: "/api/vehicle-types",
        method: "POST",
        body: '{"name":"furgón","weight":3}',
      }),
    );
  });

  it("changes the weight of a type", async () => {
    renderList();
    const row = (await screen.findByText("camioneta")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: /^Cambiar peso: camioneta/ }));
    fireEvent.change(within(row).getByLabelText("Peso relativo"), { target: { value: "3" } });
    fireEvent.click(within(row).getByRole("button", { name: "Guardar peso" }));
    await waitFor(() => expect(row).toHaveTextContent("3.000"));
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: "/api/vehicle-types/t2",
        method: "PATCH",
        body: '{"weight":3}',
      }),
    );
  });

  it("shows the refusal message when the server refuses the weight", async () => {
    renderList();
    await screen.findByText("camioneta");
    fireEvent.change(screen.getByLabelText("Nombre del tipo"), { target: { value: "bus" } });
    fireEvent.change(screen.getByLabelText("Peso relativo"), { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar tipo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El peso debe ser mayor que 0 y hasta 10.",
    );
  });
});
