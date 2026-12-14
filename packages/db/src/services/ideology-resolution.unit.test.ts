import { describe, expect, it } from "vitest";
import {
  compareIdeologyCompatibility,
  compareResolvedIdeologyCompatibility,
  type ResolvedIdeology,
} from "./ideology-resolution";

function resolved(
  partial: Partial<ResolvedIdeology> & Pick<ResolvedIdeology, "politicianId">,
): ResolvedIdeology {
  const positions = partial.positions ?? {};
  const axes = partial.axes ?? {};
  return {
    isNpc: false,
    source: "empty",
    ...partial,
    positions,
    axes,
    setIssueCount: Object.keys(positions).length,
    setAxisCount: Object.keys(axes).length,
  };
}

describe("ideology resolution comparison", () => {
  it("scores aligned ISS_* profiles highly", () => {
    const a = resolved({
      politicianId: "a",
      positions: { ISS_WELFARE: 0.8, ISS_LABOR: 0.7 },
      source: "policy_positions",
    });
    const b = resolved({
      politicianId: "b",
      positions: { ISS_WELFARE: 0.75, ISS_LABOR: 0.65 },
      source: "policy_positions",
    });
    const c = compareResolvedIdeologyCompatibility(a, b);
    expect(c?.mode).toBe("issues");
    expect(c!.compatibility).toBeGreaterThan(0.9);
  });

  it("scores opposed ISS_* profiles low", () => {
    const a = resolved({
      politicianId: "a",
      positions: { ISS_WELFARE: 1 },
      source: "policy_positions",
    });
    const b = resolved({
      politicianId: "b",
      isNpc: true,
      positions: { ISS_WELFARE: -1 },
      source: "policy_positions",
    });
    const c = compareResolvedIdeologyCompatibility(a, b);
    expect(c?.compatibility).toBe(0);
  });

  it("falls back to axes when ISS_* do not overlap (human vs canon NPC)", () => {
    const human = resolved({
      politicianId: "human",
      positions: { ISS_WELFARE: 0.9, ISS_LABOR: 0.8 },
      axes: { economic: 0.85, social: 0.2 },
      source: "policy_positions",
    });
    const npc = resolved({
      politicianId: "npc",
      isNpc: true,
      positions: {},
      axes: { economic: 0.8, social: 0.15, authority: -0.2 },
      source: "npc_traits",
    });
    const c = compareResolvedIdeologyCompatibility(human, npc);
    expect(c?.mode).toBe("axes");
    expect(c!.compatibility).toBeGreaterThan(0.85);
  });

  it("returns null when unset — does not invent centrism", () => {
    const empty = resolved({ politicianId: "e", source: "empty" });
    const other = resolved({
      politicianId: "o",
      positions: { ISS_WELFARE: 0.5 },
      axes: {},
      source: "policy_positions",
    });
    expect(compareResolvedIdeologyCompatibility(empty, other)).toBeNull();
    expect(compareIdeologyCompatibility({}, { ISS_WELFARE: 0 })).toBeNull();
  });

  it("changing human positions changes compatibility vs fixed NPC", () => {
    const npc = resolved({
      politicianId: "npc",
      isNpc: true,
      axes: { economic: -0.8, social: -0.5 },
      source: "npc_traits",
    });
    const aligned = resolved({
      politicianId: "h",
      axes: { economic: -0.75, social: -0.4 },
      source: "policy_positions",
    });
    const opposed = resolved({
      politicianId: "h",
      axes: { economic: 0.9, social: 0.7 },
      source: "policy_positions",
    });
    const a = compareResolvedIdeologyCompatibility(aligned, npc)!;
    const o = compareResolvedIdeologyCompatibility(opposed, npc)!;
    expect(a.compatibility).toBeGreaterThan(o.compatibility);
  });
});
