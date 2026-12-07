import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { CustomerList } from "./CustomerList";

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
      if (path.startsWith("/api/customers")) {
        return json({
          customers: [
            {
              id: "c1",
              name: "Carlos",
              phone: "1155550002",
              vehicles: [{ id: "v1", plate: "AB123CD", model: "Gol", vehicleTypeId: "t2" }],
            },
          ],
        });
      }
      if (path === "/api/vehicle-types") {
        return json({
          vehicleTypes: [
            { id: "t1", name: "auto", weight: "1.000", active: true },
            { id: "t2", name: "camioneta", weight: "2.000", active: true },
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

describe("vehicle rows on the customer card", () => {
  it("shows the plate, model and the vehicle type name as a chip", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <CustomerList />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("AB123CD")).toBeInTheDocument();
    expect(screen.getByText("Gol")).toBeInTheDocument();
    expect(await screen.findByText("camioneta")).toBeInTheDocument();
  });
});
