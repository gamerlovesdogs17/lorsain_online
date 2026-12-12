import { describe, expect, it } from "vitest";
import { applyProvisionsToPolicyState, billPassedAssembly } from "./legislature";

describe("legislature policy helpers", () => {
  it("applies structured provisions only", () => {
    const next = applyProvisionsToPolicyState(
      { welfare: 1 },
      [
        { lever: "welfare", delta: 0.5 },
        { lever: "tax", delta: -0.2 },
      ],
    );
    expect(next).toEqual({ welfare: 1.5, tax: -0.2 });
  });

  it("requires yes >= threshold and yes > no", () => {
    expect(billPassedAssembly(211, 200, 211)).toBe(true);
    expect(billPassedAssembly(210, 200, 211)).toBe(false);
    expect(billPassedAssembly(211, 211, 211)).toBe(false);
  });
});
