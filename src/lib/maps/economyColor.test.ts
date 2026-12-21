import { describe, expect, it } from "vitest";
import { ECONOMY_LEGEND_GRADIENT, economyColor } from "./economyColor";

describe("economyColor", () => {
  it("uses warm colours below baseline and green colours above baseline", () => {
    expect(economyColor(92)).toBe("hsl(18 68% 58%)");
    expect(economyColor(100)).toBe("hsl(45 68% 50%)");
    expect(economyColor(106)).toBe("hsl(164 58% 38%)");
    expect(economyColor(96)).toMatch(/^hsl\(3[0-9] 68%/);
    expect(economyColor(103)).toMatch(/^hsl\(16[0-4] /);
  });

  it("returns the unavailable colour for missing values and matches the legend endpoints", () => {
    expect(economyColor(null)).toBe("var(--lr-surface-muted, #2b3035)");
    expect(economyColor(Number.NaN)).toBe("var(--lr-surface-muted, #2b3035)");
    expect(ECONOMY_LEGEND_GRADIENT).toContain(economyColor(92));
    expect(ECONOMY_LEGEND_GRADIENT).toContain(economyColor(100));
    expect(ECONOMY_LEGEND_GRADIENT).toContain(economyColor(106));
  });
});
