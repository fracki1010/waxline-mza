import { describe, expect, it } from "vitest";
import type { Customer } from "./customers";
import { searchCustomers } from "./CustomerSearch";

const customers = [
  {
    id: "c1",
    name: "Marta Suárez",
    phone: "+54 261 555-0101",
    vehicles: [
      { id: "v1", plate: "AF482KD", model: "Corolla" },
      { id: "v2", plate: "MZA123", model: "Cronos" },
    ],
  },
  { id: "c2", name: "Raúl Sosa", phone: "261 555 0202", vehicles: [] },
] as unknown as Customer[];

const found = (term: string) =>
  searchCustomers(customers, term).map((c) => [c.id, ...c.vehicles.map((v) => v.id)]);

describe("searchCustomers", () => {
  it("brings only the vehicle whose plate matches", () => {
    expect(found("mza 1")).toEqual([["c1", "v2"]]);
  });

  it("brings every vehicle of a customer found by name or phone", () => {
    expect(found("suarez")).toEqual([["c1", "v1", "v2"]]);
    expect(found("555-02")).toEqual([["c2"]]);
  });

  it("finds nothing for a blank term or one with only signs", () => {
    expect(found("  ")).toEqual([]);
    expect(found("--")).toEqual([]);
  });
});
