import { describe, expect, it } from "vitest";
import { formatQuantity } from "./formatQuantity";

describe("formatQuantity", () => {
  it.each([
    ["40.000", "40"],
    ["5000.000", "5000"],
    ["2.500", "2,5"],
    ["0.125", "0,125"],
    ["0.000", "0"],
    ["-1.500", "-1,5"],
    [3, "3"],
    [1234.5, "1234,5"],
  ])("writes %s as %s", (input, expected) => {
    expect(formatQuantity(input)).toBe(expected);
  });

  it("rounds past three decimals and keeps unparseable text as it came", () => {
    expect(formatQuantity("0.12345")).toBe("0,123");
    expect(formatQuantity("n/a")).toBe("n/a");
  });
});
