import { describe, expect, it } from "vitest";
import { CANON_ISSUE_IDS } from "./issues";
import {
  STANCE_OPTIONS,
  deriveBroadOrientations,
  formatSignedDisplay,
  labelForInternal,
  nearestDisplayOption,
  positionsFromBroadPreset,
  toDisplayScale,
  toInternalScale,
} from "./stance-registry";

describe("stance registry", () => {
  it("covers all 16 canonical issues with full −10..+10 menus", () => {
    for (const id of CANON_ISSUE_IDS) {
      const opts = STANCE_OPTIONS[id];
      expect(opts?.length).toBe(11);
      expect(opts![0]!.display).toBe(-10);
      expect(opts![5]!.display).toBe(0);
      expect(opts![10]!.display).toBe(10);
    }
  });

  it("preserves display/internal conversion without inventing precision loss in storage math", () => {
    expect(toDisplayScale(0.72)).toBeCloseTo(7.2, 8);
    expect(toInternalScale(7)).toBeCloseTo(0.7, 8);
    expect(formatSignedDisplay(7.2)).toBe("+7.2");
    expect(formatSignedDisplay(0)).toBe("0");
  });

  it("snaps 0.72 labor to nearest named rung without rewriting stored value", () => {
    const nearest = nearestDisplayOption(0.72, STANCE_OPTIONS.ISS_LABOR!);
    expect(nearest).toBe(8);
    expect(labelForInternal("ISS_LABOR", 0.72)).toMatch(/sectoral|collective/i);
  });

  it("derives broad orientations from detailed positions", () => {
    const o = deriveBroadOrientations({
      ISS_LABOR: 0.7,
      ISS_WELFARE: 0.65,
      ISS_OWNERSHIP: 0.4,
      ISS_TRADE: 0.1,
      ISS_LIBERTY: 0.4,
      ISS_IMMIGRATION: 0.3,
      ISS_POLICING: -0.2,
      ISS_CONCORD: 0.4,
      ISS_VASKARA: -0.1,
      ISS_DEFENSE: 0,
      ISS_DECENT: 0.1,
      ISS_EXEC: -0.2,
      ISS_REFORM: 0.4,
      ISS_COURTS: 0.2,
    });
    const economic = o.find((x) => x.id === "economic")!;
    expect(economic.value).not.toBeNull();
    expect(economic.label.length).toBeGreaterThan(3);
  });

  it("builds preset positions without inventing unrelated issues", () => {
    const filled = positionsFromBroadPreset({ economic: 0.5, social: -0.2, foreign: 0.3, institutional: 0.1 });
    expect(Object.keys(filled).length).toBe(CANON_ISSUE_IDS.length);
  });
});
