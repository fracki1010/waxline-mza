import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { marginLabel } from "../../shared/margin";
import { ServiceList } from "./ServiceList";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const base = { active: true, price: 4000, recipe: [], costKnown: true };

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/services"
        ? json({
            services: [
              {
                ...base,
                id: "s1",
                name: "Lavado completo",
                category: "lavados",
                durationMinutes: 45,
                cost: 100,
                margin: { pesos: 3900, percent: 98 },
              },
              {
                ...base,
                id: "s2",
                name: "Encerado",
                category: "lavados",
                durationMinutes: null,
                cost: null,
                costKnown: false,
                margin: null,
              },
              {
                ...base,
                id: "s3",
                name: "Detallado",
                category: "detailing",
                durationMinutes: 60,
                price: null,
                cost: 200,
                margin: null,
              },
            ],
          })
        : new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "x" } }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("margin labels", () => {
  it("formats the margin in pesos and percent, and shows 'sin costo' for an unknown cost", () => {
    expect(marginLabel({ pesos: 3900, percent: 98 })).toBe("$3.900 · 98 %");
    expect(marginLabel({ pesos: -100, percent: null })).toBe("$-100 · —");
    expect(marginLabel(null)).toBe("sin costo");
  });
});

describe("margin on the service detail", () => {
  it("shows the margin for a known cost and 'sin costo' for an unknown one", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ServiceList />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Lavado completo/ }));
    expect(screen.getByText("$3.900 · 98 %")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a servicios" }));
    fireEvent.click(await screen.findByRole("button", { name: /Encerado/ }));
    expect(screen.getByText("sin costo")).toBeInTheDocument();
  });

  it("shows 'sin precio' instead of 'sin costo' when the service has a cost but no price", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ServiceList />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Detailing" }));
    fireEvent.click(await screen.findByRole("button", { name: /Detallado/ }));
    expect(screen.getByText("sin precio")).toBeInTheDocument();
    expect(screen.queryByText("sin costo")).not.toBeInTheDocument();
  });
});
