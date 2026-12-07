import { describe, expect, it } from "vitest";
import { autoEquivalents, unitsFor } from "../src/services/consumption.js";

// Owner numbers (spec AC3): camioneta weight 2 autos, shampoo covers 5 autos.
const weights = { auto: "1", camioneta: "2" };

describe("consumption engine", () => {
  it("sums vehicle counts times weights exactly", () => {
    expect(autoEquivalents({ auto: 5, camioneta: 1 }, weights)).toBe("7.000");
    expect(autoEquivalents({ auto: 1, camioneta: 2 }, weights)).toBe("5.000");
  });

  it("keeps decimal weights exact", () => {
    expect(autoEquivalents({ camioneta: 3 }, { camioneta: "1.5" })).toBe("4.500");
  });

  it("converts auto-equivalents into product units and rounds half-up to 3 decimals", () => {
    expect(unitsFor("7", "5")).toBe("1.400"); // 5 autos + 1 camioneta
    expect(unitsFor("5", "5")).toBe("1.000"); // 5 autos
    expect(unitsFor("5", "3")).toBe("1.667"); // 1.6666… rounds to 1.667
  });

  it("refuses a vehicle type that has no weight", () => {
    expect(() => autoEquivalents({ moto: 1 }, weights)).toThrow("UnknownVehicleType");
  });

  it("refuses a yield of zero or less", () => {
    expect(() => unitsFor("5", "0")).toThrow("NoYield");
  });
});
