import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { CustomerList } from "./CustomerList";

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
      if (path.startsWith("/api/customers?") || path === "/api/customers") {
        if (method === "GET") {
          return json({
            customers: [{ id: "c1", name: "María", phone: "1155550001", vehicles: [] }],
          });
        }
      }
      if (method === "GET" && path === "/api/customers/c1") {
        return json({
          customer: { id: "c1", name: "María", phone: "1155550001", vehicles: [] },
          stats: { washes: 0, spent: 0, lastVisit: null },
          sales: [],
          appointments: [],
        });
      }
      if (method === "GET" && path === "/api/vehicle-types") {
        return json({
          vehicleTypes: [
            { id: "t1", name: "auto", weight: "1.000", active: true },
            { id: "t2", name: "camioneta", weight: "2.000", active: true },
          ],
        });
      }
      if (method === "POST" && path === "/api/customers/c1/vehicles") {
        return json({ id: "v1", plate: "AB123CD", model: "Gol" }, 201);
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("vehicle type on a customer's vehicle", () => {
  it("defaults to auto and sends the chosen type with the new vehicle", async () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <CustomerList />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Ver cliente: María" }));
    fireEvent.click(await screen.findByRole("button", { name: "Agregar vehículo" }));
    const form = await screen.findByRole("form", { name: "Agregar vehículo" });
    const select = await within(form).findByRole("combobox", { name: "Tipo de vehículo" });
    await within(form).findByRole("option", { name: "camioneta" });
    expect(select).toHaveValue("t1");

    fireEvent.change(select, { target: { value: "t2" } });
    fireEvent.change(within(form).getByLabelText("Patente"), { target: { value: "AB123CD" } });
    fireEvent.change(within(form).getByLabelText("Modelo"), { target: { value: "Gol" } });
    fireEvent.click(within(form).getByRole("button", { name: "Agregar vehículo" }));

    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/customers/c1/vehicles",
          method: "POST",
          body: expect.stringContaining('"vehicleTypeId":"t2"'),
        }),
      ),
    );
  });
});
