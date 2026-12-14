import { describe, expect, it } from "vitest";
import { ideologyCompatibility, ideologyDistanceOverlapping } from "./ideology-distance";

describe("ideologyDistanceOverlapping", () => {
  it("ignores unset issues instead of treating them as zero", () => {
    const a = { ISS_WELFARE: 0.8 };
    const b = { ISS_WELFARE: -0.8, ISS_LABOR: 1 };
    const d = ideologyDistanceOverlapping(a, b);
    expect(d?.comparedIssues).toBe(1);
    // |0.8 - (-0.8)| = 1.6 → normalised /2 → 0.8
    expect(d?.distance).toBeCloseTo(0.8);
  });

  it("returns null when no overlap", () => {
    expect(ideologyDistanceOverlapping({ ISS_A: 1 }, { ISS_B: 1 })).toBeNull();
  });

  it("scores aligned profiles as high compatibility", () => {
    const c = ideologyCompatibility(
      { ISS_WELFARE: 0.5, ISS_LABOR: 0.4 },
      { ISS_WELFARE: 0.55, ISS_LABOR: 0.35 },
    );
    expect(c).not.toBeNull();
    expect(c!.compatibility).toBeGreaterThan(0.9);
  });
});
