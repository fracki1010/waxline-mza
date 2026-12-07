import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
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
    vi.fn(async () =>
      json({
        services: [
          {
            ...base,
            id: "s1",
            name: "Lavado completo",
            cost: 100,
            margin: { pesos: 3900, percent: 98 },
          },
          {
            ...base,
            id: "s2",
            name: "Encerado",
            cost: null,
            costKnown: false,
            margin: null,
          },
        ],
      }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("margin labels", () => {
  it("formats the margin in pesos and percent, and shows 'sin costo' for an unknown cost", () => {
    expect(marginLabel({ pesos: 3900, percent: 98 })).toBe("$3900 · 98 %");
    expect(marginLabel({ pesos: -100, percent: null })).toBe("$-100 · —");
    expect(marginLabel(null)).toBe("sin costo");
  });
});

describe("margin on the service screen", () => {
  it("shows the margin for a known cost and 'sin costo' for an unknown one", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ServiceList />
      </QueryClientProvider>,
    );
    const known = (await screen.findByText("Lavado completo")).closest("li") as HTMLElement;
    expect(within(known).getByText("$3900 · 98 %")).toBeInTheDocument();
    const unknown = (await screen.findByText("Encerado")).closest("li") as HTMLElement;
    expect(within(unknown).getByText("sin costo")).toBeInTheDocument();
  });
});
