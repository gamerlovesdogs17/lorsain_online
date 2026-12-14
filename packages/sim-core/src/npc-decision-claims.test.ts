import { describe, expect, it } from "vitest";
import {
  evaluateDecisionSchedule,
  decisionCycle,
  isDecisionDueTurn,
} from "./npc-decision-claims";
import { computeGoverningAgenda, agendaAlignmentScore } from "./governing-agenda";

describe("decision claims", () => {
  it("refuses player-controlled and autonomy-off", () => {
    expect(
      evaluateDecisionSchedule({
        politicianId: "p1",
        kind: "campaign",
        tick: 5,
        lastCompletedCycle: null,
        playerControlled: true,
        autonomyAllowed: true,
        intervalTicks: 2,
      }).reason,
    ).toBe("player-controlled");
    expect(
      evaluateDecisionSchedule({
        politicianId: "p1",
        kind: "campaign",
        tick: 5,
        lastCompletedCycle: null,
        playerControlled: false,
        autonomyAllowed: false,
        intervalTicks: 2,
      }).reason,
    ).toBe("autonomy-off");
  });

  it("claims once per cycle and skips duplicates", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    let tick = 1;
    let last: number | null = null;
    const claimed: number[] = [];
    for (; tick <= 12; tick++) {
      const v = evaluateDecisionSchedule({
        politicianId: id,
        kind: "immediate",
        tick,
        lastCompletedCycle: last,
        playerControlled: false,
        autonomyAllowed: true,
        intervalTicks: 3,
      });
      if (v.run && v.completedCycle != null) {
        claimed.push(v.completedCycle);
        last = v.completedCycle;
      }
    }
    expect(new Set(claimed).size).toBe(claimed.length);
    expect(claimed.length).toBeGreaterThan(0);
  });

  it("cycles advance with tick and interval", () => {
    expect(decisionCycle(1, 4)).toBe(0);
    expect(decisionCycle(5, 4)).toBe(1);
    expect(isDecisionDueTurn("x", 0, 4)).toBe(false);
  });
});

describe("governing agenda", () => {
  it("produces left-leaning welfare raise from ideology", () => {
    const agenda = computeGoverningAgenda({
      ideology: { economic: 0.8, green: 0.5 },
      computedTick: 10,
    });
    expect(agenda.archetype).toBeTruthy();
    expect(agenda.items.some((i) => i.domain === "welfare" && i.direction === "raise")).toBe(
      true,
    );
    expect(agenda.issueIds.length).toBeGreaterThan(0);
  });

  it("scores agenda alignment", () => {
    const agenda = computeGoverningAgenda({
      ideology: { economic: 0.9 },
      computedTick: 1,
    });
    expect(agendaAlignmentScore(agenda, agenda.issueIds)).toBeGreaterThan(0);
    expect(agendaAlignmentScore(null, ["ISS_WELFARE"])).toBe(0);
  });
});
