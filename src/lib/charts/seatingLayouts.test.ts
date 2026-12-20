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
});

describe("hemicycleChartGeometry", () => {
  it("returns total seats and the shared viewBox", () => {
    const geometry = hemicycleChartGeometry(420);
    expect(geometry.pts).toHaveLength(420);
    expect(geometry.vb).toEqual([-1.1, -1.12, 2.2, 1.24]);
    expect(geometry.seatR).toBeGreaterThan(0);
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
