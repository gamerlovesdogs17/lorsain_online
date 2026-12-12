import { describe, expect, it } from "vitest";
import { addDays, daysBetween, formatGameDate } from "./calendar";

describe("calendar", () => {
  it("formats game dates", () => {
    expect(formatGameDate("2028-01-11")).toBe("11 January 2028");
  });
  it("adds days across month boundaries", () => {
    expect(addDays("2028-01-28", 5)).toBe("2028-02-02");
  });
  it("computes day deltas", () => {
    expect(daysBetween("2028-01-11", "2028-03-14")).toBe(63);
  });
});