import { describe, expect, it } from "vitest";
import {
  autonomyAllows,
  categoriesForLevel,
  npcAutonomyFromWorldMeta,
  parseNpcAutonomyConfig,
} from "./npc-autonomy";

describe("npc autonomy", () => {
  it("off disables every category", () => {
    const cfg = parseNpcAutonomyConfig({ level: "off", categories: { career: true } });
    expect(cfg.level).toBe("off");
    expect(cfg.categories.career).toBe(false);
    expect(autonomyAllows(cfg, "legislative")).toBe(false);
  });

  it("minimal keeps institutional votes but not career farming", () => {
    const cats = categoriesForLevel("minimal");
    expect(cats.legislative).toBe(true);
    expect(cats.executive).toBe(true);
    expect(cats.career).toBe(false);
    expect(cats.campaign).toBe(false);
  });

  it("reads from world metadata with category overlays", () => {
    const cfg = npcAutonomyFromWorldMeta({
      npcAutonomy: { level: "standard", categories: { news: true } },
    });
    expect(cfg.level).toBe("standard");
    expect(cfg.categories.news).toBe(true);
    expect(cfg.categories.career).toBe(true);
  });
});
