import { describe, it, expect } from "vitest";
import {
  hemicycleLayout,
  hemicycleChartGeometry,
  assignHemicycleSeats,
  benchLayout,
  horseshoeLayout,
} from "./seatingLayouts";

describe("hemicycleLayout", () => {
  it("returns exactly `total` seats for realistic chambers", () => {
    for (const total of [100, 435, 630, 650]) {
      expect(hemicycleLayout(total).pts).toHaveLength(total);
    }
  });

  it("does not hang and returns ≤ total seats for degenerate sizes", () => {
    // Regression: total < 3 previously wedged the down-adjust loop forever.
    for (const total of [0, 1, 2]) {
      const { pts } = hemicycleLayout(total);
      expect(pts.length).toBeLessThanOrEqual(total);
    }
    expect(hemicycleLayout(0).pts).toHaveLength(0);
  });

  it("seatR is positive", () => {
    expect(hemicycleLayout(435).seatR).toBeGreaterThan(0);
  });

  it("returns exactly the requested seats for the 420-seat Assembly and other realistic chambers", () => {
    for (const total of [420, 435, 630, 650]) {
      expect(hemicycleLayout(total).pts).toHaveLength(total);
    }
  });

  it("emits seats in angular left-to-right order with symmetric ends inside the semicircle", () => {
    const { pts } = hemicycleLayout(420);
    const angles = pts.map((point) => Math.atan2(-point.y, point.x));
    for (let index = 1; index < angles.length; index += 1) {
      expect(angles[index]!).toBeLessThanOrEqual(angles[index - 1]! + 1e-12);
    }
    expect(angles[0]!).toBeGreaterThan(Math.PI - 0.06);
    expect(angles[angles.length - 1]!).toBeLessThan(0.06);
    expect(pts[0]!.x).toBeLessThan(-0.5);
    expect(pts[pts.length - 1]!.x).toBeGreaterThan(0.5);
    expect(Math.min(...pts.map((point) => point.x))).toBeLessThan(-0.95);
    expect(Math.max(...pts.map((point) => point.x))).toBeGreaterThan(0.95);
    expect(Math.min(...pts.map((point) => point.y))).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...pts.map((point) => point.y))).toBeLessThanOrEqual(0);
  });

  it("allocates seats across rings in proportion to ring circumference", () => {
    const { pts } = hemicycleLayout(420);
    const rings = new Map<string, { radius: number; count: number; angles: number[] }>();
    for (const point of pts) {
      const radius = Math.hypot(point.x, point.y);
      const key = radius.toFixed(4);
      const ring = rings.get(key) ?? { radius, count: 0, angles: [] };
      ring.count += 1;
      ring.angles.push(Math.atan2(-point.y, point.x));
      rings.set(key, ring);
    }
    const sorted = [...rings.values()].sort((a, b) => a.radius - b.radius);
    expect(sorted.length).toBeGreaterThanOrEqual(8);
    expect(sorted.reduce((sum, ring) => sum + ring.count, 0)).toBe(420);
    const density = sorted.map((ring) => ring.count / ring.radius);
    expect(Math.max(...density) / Math.min(...density)).toBeLessThan(1.08);

    // Alternate rows use a half-step stagger while every row stays complete and
    // symmetric, so the inner and outer arcs remain smooth.
    sorted.forEach((ring, index) => {
      const edgeGap = Math.PI - Math.max(...ring.angles);
      if (index % 2 === 0) expect(edgeGap).toBeGreaterThan(0.015);
      else expect(edgeGap).toBeLessThan(0.015);
      const symmetric = ring.angles.map((angle) => Math.PI - angle);
      for (const angle of ring.angles) {
        expect(symmetric.some((other) => Math.abs(other - angle) < 1e-9)).toBe(true);
      }
    });
  });

  it("keeps neighbour spacing uniform across radial and arc directions without overlaps", () => {
    const { pts, seatR } = hemicycleLayout(420);
    const nearest: number[] = [];
    let minimum = Number.POSITIVE_INFINITY;
    for (let index = 0; index < pts.length; index += 1) {
      let best = Number.POSITIVE_INFINITY;
      for (let other = 0; other < pts.length; other += 1) {
        if (index === other) continue;
        const distance = Math.hypot(pts[index]!.x - pts[other]!.x, pts[index]!.y - pts[other]!.y);
        if (distance < best) best = distance;
      }
      nearest.push(best);
      if (best < minimum) minimum = best;
    }
    const mean = nearest.reduce((sum, distance) => sum + distance, 0) / nearest.length;
    const spread = Math.sqrt(
      nearest.reduce((sum, distance) => sum + (distance - mean) ** 2, 0) / nearest.length
    );
    expect(spread / mean).toBeLessThan(0.1);
    expect(minimum).toBeGreaterThan(seatR * 2);
  });
});

describe("hemicycleChartGeometry", () => {
  it("returns total seats and the shared viewBox", () => {
    const geometry = hemicycleChartGeometry(420);
    expect(geometry.pts).toHaveLength(420);
    expect(geometry.vb).toEqual([-1.1, -1.12, 2.2, 1.24]);
    expect(geometry.seatR).toBeGreaterThan(0);
  });

  it("assigns contiguous left-to-right party blocks against angular seat order", () => {
    const geometry = hemicycleChartGeometry(420);
    const result = assignHemicycleSeats(420, [
      { id: "left", seats: 180 },
      { id: "centre", seats: 120 },
      { id: "right", seats: 120 },
    ]);
    expect(result.assignments).toHaveLength(420);
    expect(result.received).toEqual({ left: 180, centre: 120, right: 120 });
    expect(result.vacant).toBe(0);
    expect(result.assignments.slice(0, 180).every((id) => id === "left")).toBe(true);
    expect(result.assignments.slice(180, 300).every((id) => id === "centre")).toBe(true);
    expect(result.assignments.slice(300).every((id) => id === "right")).toBe(true);
    const meanX = (ids: string[]) => {
      const xs = geometry.pts
        .filter((_, index) => ids.includes(result.assignments[index]!))
        .map((point) => point.x);
      return xs.reduce((sum, value) => sum + value, 0) / xs.length;
    };
    expect(meanX(["left"])).toBeLessThan(meanX(["centre"]));
    expect(meanX(["centre"])).toBeLessThan(meanX(["right"]));
  });
});

describe("assignHemicycleSeats", () => {
  it("assigns contiguous left-to-right blocks and puts vacancies on the right", () => {
    const result = assignHemicycleSeats(20, [
      { id: "left", seats: 7 },
      { id: "centre", seats: 5 },
      { id: "right", seats: 3 },
    ]);
    expect(result.assignments).toEqual([
      ...Array(7).fill("left"),
      ...Array(5).fill("centre"),
      ...Array(3).fill("right"),
    ]);
    expect(result.vacant).toBe(5);
    expect(result.received).toEqual({ left: 7, centre: 5, right: 3 });
  });

  it("keeps another party's block between non-adjacent groups without horizontal arcs", () => {
    const result = assignHemicycleSeats(12, [
      { id: "a", seats: 4 },
      { id: "b", seats: 4 },
      { id: "c", seats: 4 },
    ]);
    expect(result.assignments.slice(0, 4).every((id) => id === "a")).toBe(true);
    expect(result.assignments.slice(4, 8).every((id) => id === "b")).toBe(true);
    expect(result.assignments.slice(8).every((id) => id === "c")).toBe(true);
    expect(result.vacant).toBe(0);
  });

  it("reduces overflowing groups proportionally without losing seats", () => {
    const result = assignHemicycleSeats(10, [
      { id: "a", seats: 8 },
      { id: "b", seats: 4 },
    ]);
    expect(result.assignments).toHaveLength(10);
    expect(result.received.a + result.received.b).toBe(10);
    expect(result.vacant).toBe(0);
    expect(result.received.a).toBeGreaterThan(result.received.b);
  });

  it("handles an empty chamber", () => {
    const result = assignHemicycleSeats(0, [{ id: "a", seats: 4 }]);
    expect(result.assignments).toEqual([]);
    expect(result.vacant).toBe(0);
  });
});

describe("benchLayout", () => {
  it("returns exactly `total` seats", () => {
    for (const total of [120, 650]) {
      expect(benchLayout(total).pts).toHaveLength(total);
    }
  });

  it("handles zero seats without error", () => {
    expect(benchLayout(0).pts).toHaveLength(0);
  });
});

describe("horseshoeLayout", () => {
  it("produces exactly `total` seat points", () => {
    for (const total of [40, 100, 174, 250]) {
      expect(horseshoeLayout(total).pts).toHaveLength(total);
    }
  });

  it("returns a viewBox of [x, y, w, h] and a chairY inside it", () => {
    const { vb, chairY } = horseshoeLayout(174);
    expect(vb).toHaveLength(4);
    const vy = vb[1];
    const vh = vb[3];
    expect(chairY).toBeGreaterThan(vy);
    expect(chairY).toBeLessThan(vy + vh);
  });

  it("is symmetric: left-leg and right-leg seats mirror across x=0", () => {
    const { pts } = horseshoeLayout(120);
    const left = pts.filter((p) => p.x < -0.01).length;
    const right = pts.filter((p) => p.x > 0.01).length;
    expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
  });

  it("seatR is positive and small", () => {
    const { seatR } = horseshoeLayout(174);
    expect(seatR).toBeGreaterThan(0);
    expect(seatR).toBeLessThan(0.2);
  });
});
