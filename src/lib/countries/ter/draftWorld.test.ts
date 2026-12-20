import { describe, expect, it } from "vitest";
import {
  getWorldEntityPresetManifest,
  WORLD_ENTITY_MANIFESTS,
} from "@/lib/world/worldEntityManifest";
import { isShippingPreset } from "@/lib/world/eraRoster";
import { checkSeedContract } from "@/lib/seeds/contract/checkSeedContract";
import {
  assessCountryReadiness,
  assessInternalAlphaPlayerQualification,
  assertCanEnableCountryEconomyPreview,
  assertCanOpenCountryToPlayers,
} from "@/lib/world/countryReadinessContract";

describe("native draft Terena world manifest", () => {
  it("declares only the fictional domestic country without adding a shipping preset", () => {
    const manifest = getWorldEntityPresetManifest("2028-default");
    expect(manifest.entries.map((entry) => entry.entityId)).toEqual(["TER"]);
    expect(manifest.entries[0]).toMatchObject({
      countryId: "TER",
      simulationTier: "full-autonomous",
      legacyAccess: "hidden",
      legacyStatus: "coming-soon",
      readiness: { autonomous: "blocked", player: "blocked" },
    });
    expect(manifest.developmentQualification?.status).toBe("internal-alpha");
    expect(manifest.developmentQualification?.blockers.length).toBeGreaterThan(0);
    expect(isShippingPreset("2028-default")).toBe(false);
    expect(WORLD_ENTITY_MANIFESTS["2028-default"]).toBeUndefined();
    expect(checkSeedContract("2028-default")).toEqual([
      { dataset: "preset", detail: '"2028-default" is not a shipping preset' },
    ]);
  });

  it("keeps native autonomous and player gates closed despite registered subsystem phases", () => {
    const report = assessCountryReadiness("TER", "2028-default");
    expect(report.autonomous).toBe("blocked");
    expect(report.player).toBe("blocked");
    expect(report.hardBlockers.some((row) => row.capabilityId === "fullAutonomousTier")).toBe(true);
    expect(() => assertCanEnableCountryEconomyPreview("TER", "2028-default")).toThrow();
    expect(() => assertCanOpenCountryToPlayers("TER", "2028-default")).toThrow();
    const internalAlpha = assessInternalAlphaPlayerQualification("TER", "2028-default");
    expect(internalAlpha.eligible).toBe(true);
    expect(internalAlpha.report.autonomous).toBe("blocked");
    expect(internalAlpha.report.player).toBe("blocked");
  });

  it("preserves the shipping fallback manifest and unknown-preset rejection", () => {
    expect(
      getWorldEntityPresetManifest("2027-default").entries.find((row) => row.entityId === "TER")
    ).toMatchObject({ readiness: { autonomous: "blocked", player: "blocked" } });
    expect(getWorldEntityPresetManifest("2027-default").developmentQualification).toBeUndefined();
    expect(() => getWorldEntityPresetManifest("2031-default")).toThrow(/No world entity manifest/);
  });
});
