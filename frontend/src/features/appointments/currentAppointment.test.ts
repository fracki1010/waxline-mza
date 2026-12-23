import { describe, expect, it } from "vitest";
import { currentAppointment } from "./currentAppointment";

const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m).getTime();
const appt = (id: string, h: number, status: "active" | "cancelled" = "active") => ({
  id,
  start: new Date(2026, 10, 30, h).toISOString(),
  end: new Date(2026, 10, 30, h + 1).toISOString(),
  status,
});

describe("currentAppointment", () => {
  it("returns the appointment running at now", () => {
    expect(currentAppointment([appt("a", 9), appt("b", 10)], at(10, 30))).toEqual({
      id: "b",
      state: "running",
    });
  });

  it("returns the next active one, as upcoming, when nothing is running", () => {
    expect(currentAppointment([appt("a", 9), appt("b", 12)], at(10, 30))).toEqual({
      id: "b",
      state: "upcoming",
    });
  });

  it("ignores cancelled appointments", () => {
    expect(currentAppointment([appt("a", 9, "cancelled"), appt("b", 12)], at(8))).toEqual({
      id: "b",
      state: "upcoming",
    });
  });

  it("returns undefined when the day has no open appointment left", () => {
    expect(currentAppointment([appt("a", 9)], at(18))).toBeUndefined();
  });

  it("is upcoming one millisecond before the start", () => {
    expect(currentAppointment([appt("a", 10)], at(10) - 1)).toEqual({
      id: "a",
      state: "upcoming",
    });
  });

  it("is running at the start", () => {
    expect(currentAppointment([appt("a", 10)], at(10))).toEqual({ id: "a", state: "running" });
  });

  it("is still running one millisecond before the end", () => {
    expect(currentAppointment([appt("a", 10)], at(11) - 1)).toEqual({ id: "a", state: "running" });
  });

  it("is over at the end", () => {
    expect(currentAppointment([appt("a", 10)], at(11))).toBeUndefined();
  });

  it("moves to the next of two back-to-back appointments at the shared instant", () => {
    const items = [appt("a", 10), appt("b", 11)];
    expect(currentAppointment(items, at(11) - 1)).toEqual({ id: "a", state: "running" });
    expect(currentAppointment(items, at(11))).toEqual({ id: "b", state: "running" });
  });
});
