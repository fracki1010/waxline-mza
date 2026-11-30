import { describe, expect, it } from "vitest";
import { currentAppointmentId } from "./currentAppointment";

const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m).getTime();
const appt = (id: string, h: number, status: "active" | "cancelled" = "active") => ({
  id,
  start: new Date(2026, 10, 30, h).toISOString(),
  end: new Date(2026, 10, 30, h + 1).toISOString(),
  status,
});

describe("currentAppointmentId", () => {
  it("returns the appointment running at now", () => {
    expect(currentAppointmentId([appt("a", 9), appt("b", 10)], at(10, 30))).toBe("b");
  });

  it("returns the next active one when nothing is running", () => {
    expect(currentAppointmentId([appt("a", 9), appt("b", 12)], at(10, 30))).toBe("b");
  });

  it("ignores cancelled appointments", () => {
    expect(currentAppointmentId([appt("a", 9, "cancelled"), appt("b", 12)], at(8))).toBe("b");
  });

  it("returns undefined when the day has no open appointment left", () => {
    expect(currentAppointmentId([appt("a", 9)], at(18))).toBeUndefined();
  });
});
