import { describe, expect, it } from "vitest";
import {
  fittedNationalViewBox,
  paddedViewBox,
  pathApproxBounds,
  unionPathBounds,
} from "./map-bounds";

describe("map-bounds", () => {
  it("computes approximate bounds from path data", () => {
    const b = pathApproxBounds("M10 20 L30 40 L10 40 Z");
    expect(b).toEqual({ minX: 10, minY: 20, maxX: 30, maxY: 40 });
  });

  it("pads viewBox with proportional margins", () => {
    const vb = paddedViewBox({ minX: 0, minY: 0, maxX: 100, maxY: 50 }, 0.1);
    expect(vb).toBe("-10 -5 120 60");
  });

  it("unions path bounds and fits a national viewBox", () => {
    const union = unionPathBounds([
      { d: "M0 0 L10 0 L10 10 Z" },
      { d: "M90 40 L100 40 L100 50 Z" },
    ]);
    expect(union).toEqual({ minX: 0, minY: 0, maxX: 100, maxY: 50 });
    const fitted = fittedNationalViewBox(
      [
        { d: "M0 0 L10 0 L10 10 Z" },
        { d: "M90 40 L100 40 L100 50 Z" },
      ],
      0,
      2,
    );
    // Force 2:1 aspect around 100×50 content → already 2:1, no pad → "0 0 100 50"
    expect(fitted).toBe("0 0 100 50");
  });
});
