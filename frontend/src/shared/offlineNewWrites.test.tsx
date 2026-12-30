import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAddVehicle } from "../features/customers/customers";
import { useAddProduct } from "../features/products/products";
import { useRecordSale } from "../features/sales/sales";
import { useSaveRecipe } from "../features/services/services";
import { useSaveAppointment } from "../features/appointments/appointments";
import { useAddVehicleType, useSetVehicleWeight } from "../features/vehicleTypes/vehicleTypes";
import { setCompanyId } from "./currentCompany";
import { outbox } from "./outbox";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
);

let fetchMock: ReturnType<typeof vi.fn>;
let enqueue: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  setCompanyId("c1");
  fetchMock = vi.fn(async () => new Response("{}", { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  enqueue = vi.spyOn(outbox, "enqueue").mockResolvedValue(undefined as never);
});

afterEach(() => {
  setCompanyId(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Each of these writes changes stock, prices or the recipe model, so it is refused rather than queued.
async function expectRefusedOffline(run: () => Promise<unknown>) {
  await act(async () => {
    await expect(run()).rejects.toMatchObject({ code: "OFFLINE_BLOCKED" });
  });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(enqueue).not.toHaveBeenCalled();
}

describe("new writes are refused offline (AC12)", () => {
  it("refuses a recipe save", async () => {
    const { result } = renderHook(() => useSaveRecipe("s1"), { wrapper });
    await expectRefusedOffline(() => result.current.mutateAsync([]));
  });

  it("refuses adding a vehicle type and changing a weight", async () => {
    const add = renderHook(() => useAddVehicleType(), { wrapper });
    await expectRefusedOffline(() => add.result.current.mutateAsync({ name: "furgón", weight: 3 }));
    const weight = renderHook(() => useSetVehicleWeight(), { wrapper });
    await expectRefusedOffline(() => weight.result.current.mutateAsync({ id: "t2", weight: 3 }));
  });

  it("refuses adding a product with a unit cost or yield", async () => {
    const { result } = renderHook(() => useAddProduct(), { wrapper });
    await expectRefusedOffline(() =>
      result.current.mutateAsync({
        name: "Cera",
        unit: "litro",
        price: 3000,
        quantity: 1,
        unitCost: 900,
        yieldAutos: 4,
      }),
    );
  });

  it("refuses a vehicle with a chosen vehicle type", async () => {
    const { result } = renderHook(() => useAddVehicle(), { wrapper });
    await expectRefusedOffline(() =>
      result.current.mutateAsync({
        customerId: "c1",
        plate: "AB123CD",
        name: "Gol",
        model: "",
        description: "",
        vehicleTypeId: "t2",
      }),
    );
  });

  it("refuses a sale that consumes a service recipe", async () => {
    const { result } = renderHook(() => useRecordSale(), { wrapper });
    await expectRefusedOffline(() =>
      result.current.mutateAsync({
        customerId: "c1",
        vehicleId: "v1",
        lines: [{ kind: "service", refId: "s1", quantity: 1 }],
        payment: { method: "cash" },
      }),
    );
  });

  it("still queues a product sale while offline, with its payment in the queued body", async () => {
    const { result } = renderHook(() => useRecordSale(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        customerId: "c1",
        vehicleId: "v1",
        lines: [{ kind: "product", refId: "p1", quantity: 1 }],
        payment: { method: "transfer", channel: "uala" },
      });
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]?.[0]).toMatchObject({
      path: "/api/sales",
      body: { payment: { method: "transfer", channel: "uala" } },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still queues an appointment while offline", async () => {
    const { result } = renderHook(() => useSaveAppointment(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        customerName: "Juan",
        customerPhone: "1155551234",
        plate: "AB123CD",
        model: "Gol",
        serviceId: "s1",
        employeeId: "e1",
        start: new Date("2026-03-05T10:00:00Z"),
        end: new Date("2026-03-05T11:00:00Z"),
      });
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
