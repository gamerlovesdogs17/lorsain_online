import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CrisisKind } from "@/lib/crises/rules/boardView";
import { CRISIS_IMAGE_KEYS, crisisImageKey, crisisImageUrl } from "./crisisImages";

const subject = (templateKey: string, kind: CrisisKind = "disaster") => ({
  name: templateKey,
  kind,
  templateKey,
});

describe("crisisImageKey", () => {
  it.each([
    ["winter_storm", "disaster", "winter"],
    ["grid_failure", "disaster", "blackout"],
    ["bank_run", "economic", "bank"],
    ["trade_war", "economic", "shipping"],
    ["cyber_attack", "disaster", "cyber"],
    ["refugee_crisis", "disaster", "refugees"],
    ["coup_attempt", "political", "coup"],
  ] as const)("maps %s (%s) to %s", (key, kind, expected) => {
    expect(crisisImageKey(subject(key, kind))).toBe(expected);
  });

  it("has a local asset path for every key", () => {
    for (const key of CRISIS_IMAGE_KEYS) {
      expect(existsSync(join(process.cwd(), "public/crises", `${key}.svg`))).toBe(true);
    }
  });

  it("uses a kind fallback for an unknown name", () => {
    expect(crisisImageKey({ name: "Zzyzx", kind: "war" })).toBe("war");
    expect(crisisImageKey({ name: "Zzyzx", kind: "political" })).toBe("government");
  });

  it("maps an opportunity to the globe", () => {
    expect(crisisImageKey({ name: "Olympic Hosting Bid", kind: "opportunity" })).toBe("globe");
  });
});

describe("crisisImageUrl", () => {
  it("returns a local deterministic svg path", () => {
    const url = crisisImageUrl({ name: "Wildfire", kind: "disaster" }, 960);
    expect(url).toBe("/crises/wildfire.svg");
  });

  it("keeps every key local and not remote", () => {
    for (const key of CRISIS_IMAGE_KEYS) {
      expect(crisisImageKey({ name: key, kind: "disaster", templateKey: key })).toBeTruthy();
      expect(key).not.toMatch(/^https?:/);
    }
    expect(crisisImageUrl({ name: "Wildfire", kind: "disaster" })).not.toMatch(/^https?:/);
  });
});
