import { describe, expect, it } from "vitest";
import {
  compareStrongestFirst,
  electoralTargetFitsGoal,
  npcCandidateStrength,
} from "./candidate-placement";
import { advanceInjectedClock, resolveSimulationNow } from "./simulation-clock";

describe("candidate placement", () => {
  it("orders stronger NPCs first deterministically", () => {
    const a = {
      politicianId: "b",
      ambition: 0.9,
      partyLoyalty: 0.5,
      office: "assembly" as const,
    };
    const b = {
      politicianId: "a",
      ambition: 0.9,
      partyLoyalty: 0.5,
      office: "assembly" as const,
    };
    expect(npcCandidateStrength(a)).toBeGreaterThan(0.5);
    // Equal strength → lower politicianId first ("a" before "b")
    expect(compareStrongestFirst(a, b)).toBe(1);
  });

  it("restricts assembly seekers to home constituency", () => {
    expect(
      electoralTargetFitsGoal({
        goalType: "seek_assembly",
        electionType: "assembly_stv",
        constituencyId: "C1",
        homeConstituencyId: "C1",
      }),
    ).toBe(true);
    expect(
      electoralTargetFitsGoal({
        goalType: "seek_assembly",
        electionType: "assembly_stv",
        constituencyId: "C2",
        homeConstituencyId: "C1",
      }),
    ).toBe(false);
  });
});

describe("simulation clock", () => {
  it("uses injected now when mode is injected", () => {
    const now = resolveSimulationNow({
      simulationClock: { nowIso: "2030-01-01T00:00:00.000Z", mode: "injected" },
    });
    expect(now.toISOString()).toBe("2030-01-01T00:00:00.000Z");
  });

  it("advances by processing interval hours per tick", () => {
    const next = advanceInjectedClock(
      { nowIso: "2030-01-01T00:00:00.000Z", mode: "injected" },
      { ticksAdvanced: 2, tickIndexAfter: 2 },
    );
    expect(next.mode).toBe("injected");
    expect(Date.parse(next.nowIso)).toBeGreaterThan(Date.parse("2030-01-01T00:00:00.000Z"));
  });
});
