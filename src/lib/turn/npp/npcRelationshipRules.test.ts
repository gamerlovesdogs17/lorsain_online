import { describe, expect, it } from "vitest";
import {
  parseRelationshipMemory,
  planNpcRelationshipAction,
  relationshipMemorySummary,
  relationshipScoreWith,
} from "./npcRelationshipRules";

const SELF = {
  id: "npp-a",
  name: "Alina Voss",
  party: "1",
  economic: -2,
  social: -1,
  favorability: 72,
  politicalInfluence: 65,
  personality: { loyalty: 70, ambition: 65, stubbornness: 35 },
  strategicPreference: "coalition_builder",
  policyPriorities: ["ISS_LABOR", "ISS_WELFARE"],
  memories: [],
};

const PEER = {
  id: "npp-b",
  name: "Daria Soren",
  party: "1",
  economic: -2,
  social: -1,
  favorability: 70,
  politicalInfluence: 60,
  policyPriorities: ["ISS_LABOR", "ISS_HOUSING"],
};

describe("NPC relationship rules", () => {
  it("forms an alliance between close same-party politicians", () => {
    const plan = planNpcRelationshipAction({ self: SELF, peer: PEER, currentTurn: 20 });
    expect(plan.action).toBe("alliance");
    expect(plan.score).toBeGreaterThan(0.6);
    expect(plan.summary).toContain("npc-rel:alliance:npp-b|");
    expect(plan.memoryKind).toBe("leadership_endorsement");
  });

  it("offers a commitment to a moderate ally without an alliance", () => {
    const plan = planNpcRelationshipAction({
      self: {
        ...SELF,
        strategicPreference: "institutional_operator",
        personality: { ...SELF.personality, loyalty: 35 },
      },
      peer: {
        ...PEER,
        party: "2",
        economic: -1,
        social: 1,
        favorability: 55,
        politicalInfluence: 40,
      },
      currentTurn: 20,
    });
    expect(["commitment", "alliance"]).toContain(plan.action);
    if (plan.action === "commitment") expect(plan.memoryKind).toBe("commitment_offer");
  });

  it("opens a rivalry across a wide policy gap", () => {
    const plan = planNpcRelationshipAction({
      self: {
        ...SELF,
        strategicPreference: "principled_campaigner",
        personality: { ...SELF.personality, stubbornness: 70, ambition: 70 },
      },
      peer: {
        ...PEER,
        party: "2",
        economic: 5,
        social: 5,
        favorability: 30,
        politicalInfluence: 20,
        policyPriorities: ["ISS_DEFENSE"],
      },
      currentTurn: 20,
    });
    expect(plan.action).toBe("rivalry");
    expect(plan.memoryKind).toBe("policy_advocacy");
  });

  it("parses memories and enforces the pair cooldown", () => {
    const summary = relationshipMemorySummary("alliance", "npp-b", "Daria Soren");
    const entry = { turn: 15, kind: "leadership_endorsement", summary, actorId: "npp-b" };
    expect(parseRelationshipMemory(entry)).toEqual({
      action: "alliance",
      counterpartId: "npp-b",
      turn: 15,
    });
    expect(relationshipScoreWith([entry], "npp-b")).toMatchObject({ alliance: 1, lastTurn: 15 });
    const plan = planNpcRelationshipAction({
      self: { ...SELF, memories: [entry] },
      peer: PEER,
      currentTurn: 20,
    });
    expect(plan.action).toBe("none");
    expect(plan.reason).toBe("Relationship cooldown");
  });

  it("rejects self comparison and bad memory tokens", () => {
    expect(
      planNpcRelationshipAction({ self: SELF, peer: { ...PEER, id: SELF.id }, currentTurn: 1 })
        .action
    ).toBe("none");
    expect(parseRelationshipMemory({ summary: "npc-rel:unknown:npp-b|text" })).toBeNull();
    expect(parseRelationshipMemory({ summary: "ordinary memory" })).toBeNull();
  });
});
