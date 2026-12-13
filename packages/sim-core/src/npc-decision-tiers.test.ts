import { describe, expect, it } from "vitest";
import {
  classifyNpcDecisionTier,
  diagnoseTierSelection,
  selectTieredAgentsForPass,
} from "./npc-decision-tiers";

describe("npc decision tiers", () => {
  it("classifies institutional actors as tier 1", () => {
    expect(classifyNpcDecisionTier({ office: "president" })).toBe(1);
    expect(classifyNpcDecisionTier({ office: "minister" })).toBe(1);
    expect(classifyNpcDecisionTier({ office: "party_leader" })).toBe(1);
    expect(classifyNpcDecisionTier({ office: "none", hasUrgentDecision: true })).toBe(1);
  });

  it("classifies assembly and candidates as tier 2", () => {
    expect(classifyNpcDecisionTier({ office: "assembly" })).toBe(2);
    expect(classifyNpcDecisionTier({ office: "none", isCandidate: true })).toBe(2);
  });

  it("classifies ordinary politicians as tier 3", () => {
    expect(classifyNpcDecisionTier({ office: "none" })).toBe(3);
  });

  it("prioritizes tier 1 then 2 then staggered tier 3", () => {
    const agents = [
      { politicianId: "t3-a", tier: 3 as const },
      { politicianId: "t1-a", tier: 1 as const },
      { politicianId: "t2-a", tier: 2 as const },
      { politicianId: "t3-b", tier: 3 as const },
      { politicianId: "t1-b", tier: 1 as const },
    ];
    const picked = selectTieredAgentsForPass(agents, 0, {
      tier1: 10,
      tier2: 10,
      tier3: 10,
    });
    expect(picked[0]?.politicianId).toBe("t1-a");
    expect(picked.map((p) => p.politicianId)).toContain("t2-a");
    const diag = diagnoseTierSelection(agents, picked, 0);
    expect(diag.selectedTier1).toBe(2);
    expect(diag.selectedTier2).toBe(1);
  });
});
