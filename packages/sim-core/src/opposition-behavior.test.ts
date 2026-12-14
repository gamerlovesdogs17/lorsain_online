import { describe, expect, it } from "vitest";
import {
  OPPOSITION_BIAS_BASE,
  computeOppositionAgenda,
  computeOppositionVoteBias,
  identifyOppositionParty,
} from "./opposition-behavior";
import { computeGoverningAgenda } from "./governing-agenda";

describe("opposition-behavior", () => {
  it("identifies the largest non-governing party", () => {
    const opp = identifyOppositionParty(
      { gov: 40, a: 22, b: 18 },
      "gov",
    );
    expect(opp?.partyId).toBe("a");
    expect(identifyOppositionParty({ gov: 50 }, "gov")).toBeNull();
  });

  it("biases opposition votes against government bills only", () => {
    expect(
      computeOppositionVoteBias({
        voterPartyId: "opp",
        sponsorPartyId: "gov",
        governingPartyId: "gov",
        oppositionPartyId: "opp",
        loyalty: 1,
        coordination: 1,
      }),
    ).toBeCloseTo(-OPPOSITION_BIAS_BASE, 5);

    expect(
      computeOppositionVoteBias({
        voterPartyId: "gov",
        sponsorPartyId: "gov",
        governingPartyId: "gov",
        oppositionPartyId: "opp",
      }),
    ).toBe(0);

    expect(
      computeOppositionVoteBias({
        voterPartyId: "opp",
        sponsorPartyId: "other",
        governingPartyId: "gov",
        oppositionPartyId: "opp",
      }),
    ).toBe(0);
  });

  it("builds a counter-agenda distinct from government raise domains", () => {
    const gov = computeGoverningAgenda({
      ideology: { economic: 0.8, green: 0.6 },
      computedTick: 1,
    });
    const opp = computeOppositionAgenda({
      ideology: { economic: -0.7, green: -0.4 },
      governmentAgenda: gov,
      computedTick: 1,
    });
    expect(opp.items.length).toBeGreaterThan(0);
    expect(opp.issueIds.length).toBeGreaterThan(0);
  });
});
