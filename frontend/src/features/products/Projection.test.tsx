import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { Projection } from "./Projection";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const shampoo = {
  id: "p1",
  name: "Shampoo",
  unit: "litro",
  currentQty: "10.000",
  projectedQty: "9.800",
};

function stubProjection(unprojectedAppointments: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/projection") {
        return json({ products: [shampoo], unprojectedAppointments });
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } });
    }),
  );
}

function renderProjection() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Projection />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Projection", () => {
  it("lists the current and projected quantity per product, read-only", async () => {
    stubProjection(0);
    renderProjection();
    const row = (await screen.findByText("Shampoo")).closest("li") as HTMLElement;
    expect(within(row).getByText("10.000")).toBeInTheDocument();
    expect(within(row).getByText("9.800")).toBeInTheDocument();
    expect(within(row).queryByRole("button")).toBeNull();
    expect(within(row).queryByRole("textbox")).toBeNull();
    expect(screen.queryByText(/no se pudo calcular|no se pudieron calcular/)).toBeNull();
  });

  it("says how many upcoming appointments are not in the projection", async () => {
    stubProjection(2);
    renderProjection();
    expect(
      await screen.findByText("2 turnos no se pudieron calcular y no están en la proyección."),
    ).toBeInTheDocument();
  });

  it("uses the singular wording for one appointment", async () => {
    stubProjection(1);
    renderProjection();
    expect(
      await screen.findByText("1 turno no se pudo calcular y no está en la proyección."),
    ).toBeInTheDocument();
  });
});
