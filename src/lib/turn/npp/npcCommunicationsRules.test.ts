import { describe, expect, it } from "vitest";
import {
  communicationStreakGuard,
  npcCommunicationSlot,
  planNpcPoliticalCommunication,
  priorityLabel,
} from "./npcCommunicationsRules";

function eligibleTurn(id: string, cadence = 24): number {
  for (let turn = 0; turn <= cadence * 2; turn++) {
    if (npcCommunicationSlot(id, turn, cadence).eligible) return turn;
  }
  throw new Error("No eligible turn");
}

describe("NPC political communication rules", () => {
  it("publishes on a deterministic cadence slot", () => {
    const turn = eligibleTurn("npp-comm-a", 24);
    expect(npcCommunicationSlot("npp-comm-a", turn, 24).eligible).toBe(true);
    expect(npcCommunicationSlot("npp-comm-a", turn + 1, 24).eligible).toBe(false);
    expect(npcCommunicationSlot("npp-comm-a", turn + 24, 24).eligible).toBe(true);
    expect(communicationStreakGuard(null, turn)).toBe(true);
    expect(communicationStreakGuard(turn, turn + 12, 24)).toBe(false);
    expect(communicationStreakGuard(turn, turn + 24, 24)).toBe(true);
  });

  it("writes specific campaign statements without dash characters", () => {
    const turn = eligibleTurn("npp-comm-b", 24);
    const plan = planNpcPoliticalCommunication({
      nppId: "npp-comm-b",
      name: "Alina Voss",
      partyName: "Labour Party",
      homeState: "Valen",
      currentTurn: turn,
      isCandidate: true,
      electionTitle: "National Assembly election in Valen",
      topPriority: "ISS_LABOR",
      cadenceTurns: 24,
    });
    expect(plan.eligible).toBe(true);
    expect(plan.kind).toBe("campaign_statement");
    expect(plan.category).toBe("election");
    expect(plan.title).toContain("Alina Voss");
    expect(plan.content).toContain("labour and bargaining");
    expect(plan.content).not.toMatch(/[\u2013\u2014]/);
    expect(plan.title).not.toMatch(/[\u2013\u2014]/);
    expect(plan.eventRef).toBe("npc-comm:npp-comm-b");
  });

  it("uses office announcements and returns an empty plan outside the slot", () => {
    const turn = eligibleTurn("npp-comm-c", 24);
    const announcement = planNpcPoliticalCommunication({
      nppId: "npp-comm-c",
      name: "Daria Soren",
      partyName: "National Union",
      homeState: "FDV",
      currentTurn: turn,
      currentOffice: "governor",
      topPriority: "ISS_HOUSING",
      cadenceTurns: 24,
    });
    expect(announcement.kind).toBe("announcement");
    expect(announcement.category).toBe("executive");
    expect(announcement.title).toContain("work programme");
    const empty = planNpcPoliticalCommunication({
      nppId: "npp-comm-c",
      name: "Daria Soren",
      partyName: "National Union",
      homeState: "FDV",
      currentTurn: turn + 1,
      cadenceTurns: 24,
    });
    expect(empty.eligible).toBe(false);
    expect(empty.title).toBe("");
    expect(empty.content).toBe("");
  });

  it("resolves priority ids to readable topics", () => {
    expect(priorityLabel("ISS_COURTS")).toBe("the courts");
    expect(priorityLabel("ISS_UNKNOWN")).toBe("public policy");
    expect(priorityLabel(null)).toBe("public policy");
  });
});
