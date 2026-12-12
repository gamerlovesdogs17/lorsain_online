import { describe, expect, it } from "vitest";
import { paddedViewBox, pathApproxBounds } from "./map-bounds";

describe("map-bounds", () => {
  it("computes approximate bounds from path data", () => {
    const b = pathApproxBounds("M10 20 L30 40 L10 40 Z");
    expect(b).toEqual({ minX: 10, minY: 20, maxX: 30, maxY: 40 });
  });

  it("pads viewBox while preserving aspect", () => {
    const vb = paddedViewBox({ minX: 0, minY: 0, maxX: 100, maxY: 50 }, 0.1);
    expect(vb).toBe("-10 -5 120 60");
  });
});
