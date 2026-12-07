import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { VehicleTypeSelect } from "./VehicleTypeSelect";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      json({
        vehicleTypes: [
          { id: "t1", name: "auto", weight: "1.000", active: true },
          { id: "t2", name: "camioneta", weight: "2.000", active: true },
          { id: "t3", name: "moto", weight: "0.500", active: false },
        ],
      }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("VehicleTypeSelect", () => {
  it("defaults to auto and lists only the active types", async () => {
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <VehicleTypeSelect value="" onChange={onChange} />
      </QueryClientProvider>,
    );
    await screen.findByRole("option", { name: "auto" });
    const select = screen.getByRole("combobox", { name: "Tipo de vehículo" });
    expect(select).toHaveValue("t1");
    expect(screen.queryByRole("option", { name: "moto" })).toBeNull();

    fireEvent.change(select, { target: { value: "t2" } });
    expect(onChange).toHaveBeenCalledWith("t2");
  });
});
