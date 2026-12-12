import { describe, expect, it } from "vitest";
import { blendHistoryTowardTerminal } from "./statistics-authoritative";

describe("blendHistoryTowardTerminal", () => {
  it("converges the final point to the terminal baseline value", () => {
    const points = [
      { gameDate: "2025-01-01", value: 10 },
      { gameDate: "2025-02-01", value: 12 },
      { gameDate: "2025-03-01", value: 14 },
      { gameDate: "2025-04-01", value: 16 },
      { gameDate: "2025-05-01", value: 18 },
      { gameDate: "2025-06-01", value: 20 },
    ];
    const blended = blendHistoryTowardTerminal(points, 5.8, 6);
    expect(blended.at(-1)!.value).toBeCloseTo(5.8, 4);
    expect(blended[0]!.value).not.toBeCloseTo(5.8, 1);
  });

  it("leaves early points unchanged when blend window is shorter than series", () => {
    const points = Array.from({ length: 10 }, (_, i) => ({
      gameDate: `2025-${String(i + 1).padStart(2, "0")}-01`,
      value: 100 + i,
    }));
    const blended = blendHistoryTowardTerminal(points, 50, 3);
    expect(blended[0]!.value).toBe(100);
    expect(blended[6]!.value).toBe(106);
    expect(blended.at(-1)!.value).toBeCloseTo(50, 4);
  });
});
