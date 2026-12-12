import { describe, expect, it } from "vitest";
import { HEMICYCLE_ROWS, buildSeatDots } from "./hemicycle";

describe("hemicycle", () => {
  it("rows sum to 420", () => {
    expect(HEMICYCLE_ROWS.reduce((s, r) => s + r.count, 0)).toBe(420);
  });

  it("emits 420 dots for full chamber", () => {
    const { dots } = buildSeatDots([
      { id: "LAB", color: "#c94b4b", seats: 128 },
      { id: "NU", color: "#496f9d", seats: 110 },
      { id: "CR", color: "#d2a845", seats: 69 },
      { id: "GRN", color: "#5e9c68", seats: 41 },
      { id: "RL", color: "#8b7655", seats: 35 },
      { id: "PM", color: "#86639a", seats: 29 },
      { id: "IND", color: "#777777", seats: 8 },
    ]);
    expect(dots).toHaveLength(420);
  });
});
