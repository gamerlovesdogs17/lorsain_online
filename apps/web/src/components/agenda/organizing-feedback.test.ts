import { describe, expect, it } from "vitest";

/** Mirrors OrganizingPanel percentage-point formatting (0–1 standing units). */
function pp(n: number) {
  return Math.round(Math.max(0, Math.min(1, n)) * 100);
}

function deltaPp(before: number, after: number) {
  const d = pp(after) - pp(before);
  if (d === 0) return null;
  return `${d > 0 ? "+" : ""}${d} pp`;
}

describe("organizing feedback formatting", () => {
  it("does not report recognition as Math.round(0–1 fraction)", () => {
    // Regression: Phase 10 walkthrough showed "Recognition now 0" for ~0.14 standing.
    const recognitionScore = 0.14;
    expect(Math.round(recognitionScore)).toBe(0);
    expect(pp(recognitionScore)).toBe(14);
  });

  it("reports percentage-point deltas from authoritative standing", () => {
    expect(deltaPp(0.12, 0.14)).toBe("+2 pp");
    expect(deltaPp(0.15, 0.2)).toBe("+5 pp");
    expect(deltaPp(0.1, 0.1)).toBeNull();
  });
});
