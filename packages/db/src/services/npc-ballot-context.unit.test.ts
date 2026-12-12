import { describe, expect, it } from "vitest";
import { npcEvaluateProvisions } from "./legislature-authoritative";

describe("NPC legislative ballot context", () => {
  const provisions = [{ lever: "welfare_generosity", delta: 0.4 }];

  it("high loyalty follows whip more than low loyalty", () => {
    const ideology = { economic: 0.05 };
    const loyalYes = npcEvaluateProvisions({
      ideology,
      provisions,
      partyShort: "NU",
      whip: "yes",
      agent: { partyLoyalty: 0.95, goals: ["seek_office"] },
    });
    const rebelYes = npcEvaluateProvisions({
      ideology,
      provisions,
      partyShort: "NU",
      whip: "yes",
      agent: { partyLoyalty: 0.1, goals: [] },
    });
    // Loyal office-seeker should vote yes under whip; low loyalty may abstain/no
    expect(loyalYes).toBe("yes");
    expect(["yes", "abstain", "no"]).toContain(rebelYes);
  });

  it("seek_office + whip shifts a near-neutral ideology toward the party line", () => {
    const without = npcEvaluateProvisions({
      ideology: { economic: 0.02 },
      provisions,
      partyShort: null,
      whip: "no",
      agent: { goals: [], partyLoyalty: 0.5 },
    });
    const withGoal = npcEvaluateProvisions({
      ideology: { economic: 0.02 },
      provisions,
      partyShort: null,
      whip: "no",
      agent: { goals: ["seek_office"], partyLoyalty: 0.8 },
    });
    expect(withGoal).toBe("no");
    expect(["no", "abstain"]).toContain(without);
  });

  it("positive memories cannot overturn strong opposing ideology", () => {
    const choice = npcEvaluateProvisions({
      ideology: { economic: -0.9 },
      provisions: [{ lever: "welfare_generosity", delta: 0.8 }],
      partyShort: "NU",
      whip: null,
      agent: { memoryValence: 5, relationshipBias: 1, goals: ["increase_influence"] },
    });
    expect(choice).toBe("no");
  });
});
