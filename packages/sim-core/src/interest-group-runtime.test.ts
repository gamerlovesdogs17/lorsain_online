import { describe, expect, it } from "vitest";
import {
  evaluateInterestGroupEndorsement,
  interestGroupEndorsementIntensityBonus,
  interestGroupLegislativeResponse,
  interestGroupsForIssue,
} from "./interest-group-runtime";
import { interestGroupById } from "./interest-groups";

describe("interest-group-runtime", () => {
  it("endorses labour-aligned stances", () => {
    const d = evaluateInterestGroupEndorsement("ig_labour_congress", {
      ISS_LABOR: -0.8,
      ISS_WELFARE: -0.6,
      ISS_TAX: -0.5,
    });
    expect(d.accept).toBe(true);
    expect(d.reason).toBe("aligned");
  });

  it("lists groups for an issue", () => {
    expect(interestGroupsForIssue("ISS_LABOR").length).toBeGreaterThan(0);
  });

  it("bounds endorsement intensity", () => {
    const g = interestGroupById("ig_labour_congress")!;
    const mul = interestGroupEndorsementIntensityBonus(g, 0.9);
    expect(mul).toBeGreaterThan(1);
    expect(mul).toBeLessThan(1.15);
  });

  it("responds to legislation touching preferred issues", () => {
    const g = interestGroupById("ig_labour_congress")!;
    const r = interestGroupLegislativeResponse(g, "ISS_LABOR", -0.5);
    expect(["support", "oppose", "watch"]).toContain(r.stance);
  });
});
