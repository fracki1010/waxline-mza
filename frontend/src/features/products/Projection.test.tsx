import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { Projection } from "./Projection";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/projection") {
        return json({
          products: [
            {
              id: "p1",
              name: "Shampoo",
              unit: "litro",
              currentQty: "10.000",
              projectedQty: "9.800",
            },
          ],
        });
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Projection", () => {
  it("lists the current and projected quantity per product, read-only", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Projection />
      </QueryClientProvider>,
    );
    const row = (await screen.findByText("Shampoo")).closest("li") as HTMLElement;
    expect(within(row).getByText("10.000")).toBeInTheDocument();
    expect(within(row).getByText("9.800")).toBeInTheDocument();
    expect(within(row).queryByRole("button")).toBeNull();
    expect(within(row).queryByRole("textbox")).toBeNull();
  });
});
