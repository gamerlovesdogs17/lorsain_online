import { describe, expect, it } from "vitest";
import {
  DEFAULT_POLITICAL_STANDING,
  applyStandingDelta,
  organizingActionById,
  standingRecognitionScore,
  clampStandingMetric,
} from "./political-organizing";

describe("political-organizing", () => {
  it("catalogues consequential unelected actions", () => {
    expect(organizingActionById("constituency_outreach")?.apCost).toBe(1);
    expect(organizingActionById("party_organizing")?.requiresParty).toBe(true);
    expect(organizingActionById("ally_support")?.requiresAllyTarget).toBe(true);
  });

  it("applies diminishing standing gains toward soft cap", () => {
    const low = applyStandingDelta(DEFAULT_POLITICAL_STANDING, {
      publicRecognition: 0.05,
    });
    expect(low.publicRecognition).toBeGreaterThan(DEFAULT_POLITICAL_STANDING.publicRecognition);

    const high = applyStandingDelta(
      { publicRecognition: 0.85, constituencyFamiliarity: 0.8, partyInfluence: 0.8 },
      { publicRecognition: 0.05 },
    );
    const gainHigh = high.publicRecognition - 0.85;
    const gainLow = low.publicRecognition - DEFAULT_POLITICAL_STANDING.publicRecognition;
    expect(gainHigh).toBeLessThan(gainLow);
    expect(clampStandingMetric(1.5)).toBe(0.92);
  });

  it("scores recognition for career use", () => {
    const score = standingRecognitionScore({
      publicRecognition: 0.5,
      constituencyFamiliarity: 0.4,
      partyInfluence: 0.3,
    });
    expect(score).toBeGreaterThan(0.3);
    expect(score).toBeLessThan(0.6);
  });
});
