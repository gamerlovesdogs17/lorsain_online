import { describe, expect, it } from "vitest";
import {
  boundedViewport,
  clientDeltaToViewBox,
  clientToViewBox,
  fitViewportToBounds,
  panViewport,
  wheelZoomFactor,
  zoomViewportAt,
} from "./mapViewport";

const BOX = { width: 720, height: 520 };

describe("mapViewport", () => {
  it("keeps the map covering the viewBox and clamps zoom", () => {
    const zoomed = boundedViewport({ scale: 2, x: 100, y: 50 }, BOX);
    expect(zoomed).toEqual({ scale: 2, x: 0, y: 0 });
    expect(boundedViewport({ scale: 99, x: 0, y: 0 }, BOX).scale).toBe(6);
    expect(boundedViewport({ scale: 0.1, x: 0, y: 0 }, BOX).scale).toBe(1);
    expect(panViewport({ scale: 2, x: 0, y: 0 }, -1000, 1000, BOX)).toEqual({
      scale: 2,
      x: -720,
      y: 0,
    });
  });

  it("zooms at the cursor without moving the point under it", () => {
    const anchor = { x: 200, y: 150 };
    const before = { scale: 2, x: -100, y: -80 };
    const basePoint = (anchor.x - before.x) / before.scale;
    const basePointY = (anchor.y - before.y) / before.scale;
    const after = zoomViewportAt(before, 4, anchor, BOX);
    expect(after.x + basePoint * after.scale).toBeCloseTo(anchor.x, 6);
    expect(after.y + basePointY * after.scale).toBeCloseTo(anchor.y, 6);
  });

  it("fits a bounds box with padding and respects maxZoom", () => {
    const fit = fitViewportToBounds(
      [
        [300, 200],
        [360, 260],
      ],
      40,
      { ...BOX, maxZoom: 4 }
    );
    expect(fit.scale).toBe(4);
    expect(fit.x + 330 * fit.scale).toBeCloseTo(360, 6);
    expect(fit.y + 230 * fit.scale).toBeCloseTo(260, 6);
  });

  it("converts client points through letterboxed preserveAspectRatio meet", () => {
    const rect = { left: 10, top: 20, width: 1440, height: 1040 };
    const point = clientToViewBox(10 + 720, 20 + 520, rect, 720, 520);
    expect(point.x).toBeCloseTo(360, 6);
    expect(point.y).toBeCloseTo(260, 6);
    expect(clientDeltaToViewBox(20, 10, rect, 720, 520)).toEqual({ x: 10, y: 5 });
    const wide = { left: 0, top: 0, width: 1440, height: 800 };
    const offset = clientToViewBox(720, 400, wide, 720, 520);
    expect(offset.x).toBeCloseTo(360, 6);
    expect(offset.y).toBeCloseTo(260, 6);
  });

  it("turns wheel direction into zoom in and out factors", () => {
    expect(wheelZoomFactor(-100)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100)).toBeLessThan(1);
    expect(wheelZoomFactor(0)).toBe(1);
  });
});
