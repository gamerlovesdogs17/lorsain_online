import { describe, expect, it } from "vitest";
import { WORLD_CONFIG, describeTimeMapping } from "./world-config";

describe("WORLD_CONFIG provisional defaults", () => {
  it("keeps communication realtime and independent of ticks", () => {
    expect(WORLD_CONFIG.communication.mode).toBe("realtime");
  });

  it("uses a 7-day campaign window under the fast term mapping", () => {
    // 7/48 ≈ 15% of a presidential term — short but multi-timezone viable
    expect(WORLD_CONFIG.institutions.campaignWindowRealDays).toBe(7);
    expect(WORLD_CONFIG.institutions.openVoteWindowRealHours).toBeGreaterThanOrEqual(24);
  });

  it("anchors presidential assumption on January 20 with a two-term limit", () => {
    expect(WORLD_CONFIG.institutions.presidentialAssumptionMonth).toBe(1);
    expect(WORLD_CONFIG.institutions.presidentialAssumptionDay).toBe(20);
    expect(WORLD_CONFIG.institutions.presidentialTermLimit).toBe(2);
  });

  it("describes the mapping for operators", () => {
    expect(describeTimeMapping()).toMatch(/48 real days/);
  });
});
