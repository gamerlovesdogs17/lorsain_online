import { describe, expect, it } from "vitest";
import { HEMICYCLE_ROWS, buildSeatDots, HEMICYCLE_PARTY_ORDER } from "./hemicycle";

const FULL = [
  { id: "LAB", color: "#c94b4b", seats: 128 },
  { id: "NU", color: "#496f9d", seats: 110 },
  { id: "CR", color: "#d2a845", seats: 69 },
  { id: "GRN", color: "#5e9c68", seats: 41 },
  { id: "RL", color: "#8b7655", seats: 35 },
  { id: "PM", color: "#86639a", seats: 29 },
  { id: "IND", color: "#777777", seats: 8 },
];

describe("hemicycle", () => {
  it("rows sum to 420", () => {
    expect(HEMICYCLE_ROWS.reduce((s, r) => s + r.count, 0)).toBe(420);
    expect(HEMICYCLE_ROWS).toHaveLength(10);
  });

  it("emits exactly 420 dots matching live party seats", () => {
    const { dots, totalSeats } = buildSeatDots(FULL);
    expect(totalSeats).toBe(420);
    expect(dots).toHaveLength(420);
    for (const p of FULL) {
      expect(dots.filter((d) => d.partyId === p.id)).toHaveLength(p.seats);
    }
    expect(dots.filter((d) => d.partyId === "empty")).toHaveLength(0);
  });

  it("pads vacancies when seats are missing", () => {
    const { dots } = buildSeatDots([{ id: "LAB", color: "#c94b4b", seats: 100 }]);
    expect(dots).toHaveLength(420);
    expect(dots.filter((d) => d.partyId === "empty")).toHaveLength(320);
  });

  it("forms contiguous radial wedges (angular spans do not interleave)", () => {
    const { dots } = buildSeatDots(FULL);
    // For each party, the set of angles should be a contiguous block in left→right order
    const byParty = new Map<string, number[]>();
    for (const d of dots) {
      if (d.partyId === "empty") continue;
      const arr = byParty.get(d.partyId) ?? [];
      arr.push(d.angle);
      byParty.set(d.partyId, arr);
    }
    const spans = HEMICYCLE_PARTY_ORDER.filter((id) => byParty.has(id)).map((id) => {
      const angles = byParty.get(id)!;
      return { id, min: Math.min(...angles), max: Math.max(...angles) };
    });
    // Spans should be non-overlapping when ordered by max angle descending (left→right)
    const ordered = [...spans].sort((a, b) => b.max - a.max);
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i]!.max).toBeLessThanOrEqual(ordered[i - 1]!.min + 1e-9);
    }
  });
});
