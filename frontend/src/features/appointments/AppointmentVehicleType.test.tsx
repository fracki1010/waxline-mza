import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { AppointmentForm } from "./AppointmentForm";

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
      if (method === "GET" && path === "/api/services") {
        return json({
          services: [
            {
              id: "s1",
              name: "Lavado",
              active: true,
              price: 4000,
              recipe: [],
              cost: null,
              costKnown: false,
              margin: null,
            },
          ],
        });
      }
      if (method === "GET" && path === "/api/staff") {
        return json({ staff: [{ id: "e1", displayName: "Ana" }] });
      }
      if (method === "GET" && path === "/api/vehicle-types") {
        return json({
          vehicleTypes: [
            { id: "t1", name: "auto", weight: "1.000", active: true },
            { id: "t2", name: "camioneta", weight: "2.000", active: true },
          ],
        });
      }
      if (method === "POST" && path === "/api/appointments") {
        return json({ id: "a1" }, 201);
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("vehicle type on an appointment", () => {
  it("defaults to auto and sends the chosen type with the appointment", async () => {
    const onDone = vi.fn();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <AppointmentForm day="2026-03-05" onDone={onDone} />
      </QueryClientProvider>,
    );
    await screen.findByRole("option", { name: "Lavado" });
    await screen.findByRole("option", { name: "Ana" });

    const typeSelect = screen.getByRole("combobox", { name: "Tipo de vehículo" });
    expect(typeSelect).toHaveValue("t1");
    fireEvent.change(typeSelect, { target: { value: "t2" } });

    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "Juan Pérez" } });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "1155551234" } });
    fireEvent.change(screen.getByLabelText("Patente"), { target: { value: "AB123CD" } });
    fireEvent.change(screen.getByLabelText("Modelo"), { target: { value: "Gol" } });
    fireEvent.change(screen.getByLabelText("Servicio"), { target: { value: "s1" } });
    fireEvent.change(screen.getByLabelText("Empleado"), { target: { value: "e1" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cita" }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: "/api/appointments",
        method: "POST",
        body: expect.stringContaining('"vehicleTypeId":"t2"'),
      }),
    );
  });
});
