import { describe, expect, it } from "vitest";
import {
  TERENA_CAMPAIGN_ENDORSEMENT_TURN_CAP,
  TERENA_MAX_ACTIVE_ENDORSEMENTS_PER_NPP,
  terenaEndorsementScore,
} from "./campaignEndorsements";

describe("Terena bounded campaign endorsements", () => {
  it("lets same-party NPCs endorse even when policy detail is unavailable", () => {
    const score = terenaEndorsementScore({
      nppPolicies: null,
      nppParty: "11",
      candidatePolicies: null,
      candidateParty: "11",
    });
    expect(score).not.toBeNull();
    expect(score!).toBeGreaterThan(0.5);
  });

  it("refuses cross-party endorsements without known policy agreement", () => {
    expect(
      terenaEndorsementScore({
        nppPolicies: null,
        nppParty: "11",
        candidatePolicies: null,
        candidateParty: "22",
      })
    ).toBeNull();
  });

  it("requires both strong ideological fit and a shared province for cross-party support", () => {
    const base = {
      nppPolicies: { economic: -4, social: 2 },
      nppParty: "11",
      candidatePolicies: { economic: -4, social: 2 },
      candidateParty: "22",
    };
    expect(terenaEndorsementScore(base)).toBeNull();
    const withHome = terenaEndorsementScore({
      ...base,
      nppHomeState: "P01",
      candidateHomeState: "P01",
    });
    expect(withHome).not.toBeNull();
    expect(withHome!).toBeGreaterThanOrEqual(0.6);
    expect(withHome!).toBeLessThanOrEqual(1);
  });

  it("prefers a closer policy match and mildly discounts crowded endorsements", () => {
    const close = terenaEndorsementScore({
      nppPolicies: { economic: 2, social: 1 },
      nppParty: "11",
      candidatePolicies: { economic: 3, social: 1 },
      candidateParty: "11",
    })!;
    const distant = terenaEndorsementScore({
      nppPolicies: { economic: 2, social: 1 },
      nppParty: "11",
      candidatePolicies: { economic: -3, social: 2 },
      candidateParty: "11",
    })!;
    const crowded = terenaEndorsementScore({
      nppPolicies: { economic: 2, social: 1 },
      nppParty: "11",
      candidatePolicies: { economic: 3, social: 1 },
      candidateParty: "11",
      existingEndorsementsForCandidate: 8,
    })!;
    expect(close).toBeGreaterThan(distant);
    expect(close).toBeGreaterThan(crowded);
  });

  it("keeps per-turn and per-NPP action budgets bounded", () => {
    expect(TERENA_CAMPAIGN_ENDORSEMENT_TURN_CAP).toBeGreaterThan(0);
    expect(TERENA_CAMPAIGN_ENDORSEMENT_TURN_CAP).toBeLessThanOrEqual(32);
    expect(TERENA_MAX_ACTIVE_ENDORSEMENTS_PER_NPP).toBe(2);
  });
});
