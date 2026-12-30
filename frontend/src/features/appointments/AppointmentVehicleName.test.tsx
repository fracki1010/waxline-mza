import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { AppointmentForm } from "./AppointmentForm";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const long = "Volkswagen Amarok V6 Extreme doble cabina automática 4x4";
const vehicles = [
  { id: "v1", plate: "AB123CD", name: "Fiat Cronos", model: "2022" },
  { id: "v2", plate: "LL222LL", name: long, model: "Highline 2023" },
  { id: "v3", plate: "NN333NN", name: "Renault Kwid", model: "" },
  // Cached before names existed.
  { id: "v4", plate: "OO444OO", model: "Gol" },
];

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/services") return json({ services: [] });
      if (path === "/api/staff") return json({ staff: [] });
      if (path === "/api/vehicle-types") return json({ vehicleTypes: [] });
      if (path.startsWith("/api/customers")) {
        return json({ customers: [{ id: "c1", name: "Juan", phone: "1155551234", vehicles }] });
      }
      return json({});
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function pick(plate: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AppointmentForm day="2026-03-05" onDone={vi.fn()} />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar cliente" }), {
    target: { value: plate },
  });
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(plate) }));
}

describe("picking a vehicle for an appointment", () => {
  it("fills the model with name and model together", async () => {
    await pick("AB123CD");
    expect(screen.getByLabelText("Modelo")).toHaveValue("Fiat Cronos 2022");
  });

  it("cuts it to the 60 characters the agenda allows", async () => {
    await pick("LL222LL");
    const model = (screen.getByLabelText("Modelo") as HTMLInputElement).value;
    expect(model).toHaveLength(60);
    expect(model).toBe(`${long} Highline 2023`.slice(0, 60));
  });

  it("uses the name alone when there is no model, and the model alone when there is no name", async () => {
    await pick("NN333NN");
    expect(screen.getByLabelText("Modelo")).toHaveValue("Renault Kwid");
  });

  it("keeps the model of an old vehicle as it was", async () => {
    await pick("OO444OO");
    expect(screen.getByLabelText("Modelo")).toHaveValue("Gol");
  });
});
