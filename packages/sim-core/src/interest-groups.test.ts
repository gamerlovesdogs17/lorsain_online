import { describe, expect, it } from "vitest";
import {
  INTEREST_GROUPS,
  interestGroupAlignment,
  interestGroupById,
  wouldEndorse,
} from "./interest-groups";

describe("interest-groups", () => {
  it("ships a selective Terena set", () => {
    expect(INTEREST_GROUPS.length).toBeGreaterThanOrEqual(5);
    expect(interestGroupById("ig_labour_congress")?.category).toBe("labor");
  });

  it("aligns labour-friendly stances with the labour congress", () => {
    const g = interestGroupById("ig_labour_congress")!;
    const align = interestGroupAlignment(g, {
      ISS_LABOR: -0.8,
      ISS_WELFARE: -0.6,
      ISS_TAX: -0.5,
    });
    expect(align).toBeGreaterThan(0.7);
    expect(wouldEndorse(g, { ISS_LABOR: -0.8, ISS_WELFARE: -0.6, ISS_TAX: -0.5 })).toBe(true);
    expect(wouldEndorse(g, { ISS_LABOR: 0.9, ISS_WELFARE: 0.8, ISS_TAX: 0.7 })).toBe(false);
  });
});
