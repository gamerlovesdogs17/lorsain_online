import { describe, expect, it } from "vitest";
import { nextPresidentialAssumption } from "./time";

describe("nextPresidentialAssumption", () => {
  it("returns same-year January 20 when election is before the assumption day", () => {
    expect(nextPresidentialAssumption("2028-05-01")).toBe("2029-01-20");
    expect(nextPresidentialAssumption("2028-01-19")).toBe("2028-01-20");
  });

  it("rolls to next year when election is on or after January 20", () => {
    expect(nextPresidentialAssumption("2028-01-20")).toBe("2029-01-20");
    expect(nextPresidentialAssumption("2028-11-15")).toBe("2029-01-20");
  });
});
