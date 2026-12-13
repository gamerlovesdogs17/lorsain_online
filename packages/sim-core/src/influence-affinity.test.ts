import { describe, expect, it } from "vitest";
import { applyAffinityDelta, INTERACTION_DELTAS } from "./influence-affinity";

describe("influence affinity", () => {
  it("clamps affinity and trust", () => {
    const next = applyAffinityDelta({ affinity: 0.95, trust: 0.9 }, 0.5, 0.5);
    expect(next.affinity).toBe(1);
    expect(next.trust).toBe(1);
  });

  it("applies endorsement deltas", () => {
    const d = INTERACTION_DELTAS.endorsement_given;
    const next = applyAffinityDelta({ affinity: 0, trust: 0 }, d.affinity, d.trust);
    expect(next.affinity).toBeCloseTo(0.15);
    expect(next.trust).toBeCloseTo(0.05);
  });
});
