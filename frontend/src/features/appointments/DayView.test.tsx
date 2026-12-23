import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { DayView } from "./DayView";
import { todayLocal } from "./slots";

const today = todayLocal();
const appointment = {
  id: "a1",
  customerName: "Juan Pérez",
  customerPhone: "+54 11 5555-1234",
  plate: "AB123CD",
  model: "Gol",
  serviceId: "s1",
  serviceName: "Lavado completo",
  employeeId: "e1",
  start: new Date(`${today}T10:00`).toISOString(),
  end: new Date(`${today}T11:00`).toISOString(),
  status: "active",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderDayView() {
  const client = createQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <DayView />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path.startsWith("/api/appointments?")) return json({ appointments: [appointment] });
      if (path === "/api/staff") return json({ staff: [{ id: "e1", displayName: "Ana" }] });
      if (path === "/api/services") {
        return json({ services: [{ id: "s1", name: "Lavado completo", active: true }] });
      }
      if (path === "/api/appointments" && init?.method === "POST") {
        return json({ error: { code: "APPOINTMENT_OVERLAP", message: "x" } }, 409);
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DayView", () => {
  it("lists the day's appointments with service, employee and vehicle", async () => {
    renderDayView();
    const item = await screen.findByText("Lavado completo", { exact: false });
    expect(item.closest("li")).toHaveTextContent("Ana");
    expect(item.closest("li")).toHaveTextContent("AB123CD");
  });

  it("shows the overlap refusal in Spanish when saving a clashing appointment", async () => {
    renderDayView();
    await screen.findByText("Lavado completo", { exact: false });
    fireEvent.click(screen.getByRole("button", { name: "Nueva cita" }));
    const form = screen.getByRole("form", { name: "Nueva cita" });
    // The service cards and the employee select fill from their own queries; wait before choosing them.
    await waitFor(() =>
      expect(within(form).getByRole("radio", { name: /Lavado completo/ })).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(within(form).getByRole("option", { name: "Ana" })).toBeInTheDocument(),
    );
    fireEvent.change(within(form).getByLabelText("Cliente"), { target: { value: "María" } });
    fireEvent.change(within(form).getByLabelText("Teléfono"), {
      target: { value: "+54 11 5555-9999" },
    });
    fireEvent.change(within(form).getByLabelText("Patente"), { target: { value: "xy999zz" } });
    fireEvent.change(within(form).getByLabelText("Modelo"), { target: { value: "Fiat" } });
    fireEvent.click(within(form).getByRole("radio", { name: /Lavado completo/ }));
    fireEvent.change(within(form).getByLabelText("Empleado"), { target: { value: "e1" } });
    fireEvent.click(within(form).getByRole("button", { name: "Confirmar cita" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Ese empleado ya tiene una cita en ese horario.",
      ),
    );
  });

  describe("cancelling an appointment", () => {
    const cancelCalls = () =>
      vi.mocked(fetch).mock.calls.filter(([path]) => path === "/api/appointments/a1/cancel");

    it("asks first, naming the customer and the time, and sends nothing when declined", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
      renderDayView();
      fireEvent.click(await screen.findByRole("button", { name: /^Cancelar cita: Juan Pérez/ }));
      expect(confirm).toHaveBeenCalledTimes(1);
      const asked = String(confirm.mock.calls[0]?.[0]);
      expect(asked).toContain("Juan Pérez");
      expect(asked).toContain("10:00");
      expect(asked).toContain("No se puede deshacer");
      expect(cancelCalls()).toHaveLength(0);
      expect(screen.getByText(/Lavado completo/)).toBeInTheDocument();
      confirm.mockRestore();
    });

    it("sends exactly one request once accepted", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      renderDayView();
      fireEvent.click(await screen.findByRole("button", { name: /^Cancelar cita: Juan Pérez/ }));
      await waitFor(() => expect(cancelCalls()).toHaveLength(1));
      confirm.mockRestore();
    });
  });

  describe("highlighted appointment label", () => {
    afterEach(() => vi.useRealTimers());
    const at = (hhmm: string) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(`${today}T${hhmm}`));
    };

    it("says Próxima before the appointment starts", async () => {
      at("09:59:59");
      renderDayView();
      const row = (await screen.findByText("Lavado completo", { exact: false })).closest("li");
      expect(row).toHaveTextContent("Próxima");
      expect(row).not.toHaveTextContent("En curso");
      expect(row).toHaveClass("ring-2");
    });

    it("says En curso from its start", async () => {
      at("10:00:00");
      renderDayView();
      const row = (await screen.findByText("Lavado completo", { exact: false })).closest("li");
      expect(row).toHaveTextContent("En curso");
      expect(row).toHaveClass("ring-2");
    });

    it("moves on by itself while the agenda stays open", async () => {
      vi.useFakeTimers({
        toFake: ["Date", "setInterval", "clearInterval"],
        shouldAdvanceTime: true,
      });
      vi.setSystemTime(new Date(`${today}T09:59:30`));
      renderDayView();
      const row = (await screen.findByText("Lavado completo", { exact: false })).closest("li");
      expect(row).toHaveTextContent("Próxima");
      act(() => void vi.advanceTimersByTime(60_000));
      expect(row).toHaveTextContent("En curso");
      act(() => void vi.advanceTimersByTime(3_600_000));
      expect(row).not.toHaveTextContent(/En curso|Próxima/);
    });

    it("labels nothing on another day", async () => {
      at("10:00:00");
      renderDayView();
      expect(await screen.findByText("En curso")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Día"), { target: { value: "2030-01-01" } });
      await screen.findByText("Lavado completo", { exact: false });
      expect(screen.queryByText(/^(En curso|Próxima)$/)).not.toBeInTheDocument();
    });
  });

  it("opens the order detail from an agenda row and returns to the agenda", async () => {
    renderDayView();
    await screen.findByText("Lavado completo", { exact: false });
    await waitFor(() => expect(screen.getByText("Ana", { exact: false })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Ver orden: Juan Pérez/ }));
    expect(screen.getByRole("heading", { name: "Detalle de orden" })).toBeInTheDocument();
    expect(screen.getByText("AB123CD")).toBeInTheDocument();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a la agenda" }));
    expect(screen.getByRole("heading", { name: "Agenda del día" })).toBeInTheDocument();
  });
});
