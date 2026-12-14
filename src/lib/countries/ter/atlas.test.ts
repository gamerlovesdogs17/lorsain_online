import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TER_ATLAS } from "./atlas";
import geography from "./data/terena_geography.json";
import { buildReferenceAtlas } from "@/lib/maps/rules/referenceAtlas";
import {
  hasReferenceAtlas,
  isReferenceAtlasRoute,
  loadReferenceAtlas,
} from "@/lib/maps/referenceAtlases";

describe("Terena reference atlas", () => {
  it("reconciles both population layers and all Assembly seats to canon", () => {
    expect(TER_ATLAS.provinces).toHaveLength(21);
    expect(TER_ATLAS.constituencies).toHaveLength(48);
    expect(TER_ATLAS.cities).toHaveLength(18);
    expect(TER_ATLAS.totals).toEqual({
      provincePopulation: 72_000_000,
      constituencyPopulation: 72_000_000,
      assemblySeats: 420,
    });
    expect(TER_ATLAS.cities.find((city) => city.capital)).toMatchObject({
      name: "Valen",
      provinceId: "FDV",
    });
  });

  it("keeps cross-border constituencies separate from province seat allocations", () => {
    const district = TER_ATLAS.constituencies.find((row) => row.id === "C001");
    expect(district?.provinceIds).toEqual(["P12", "P18"]);
    expect(district?.seats).toBe(9);
    expect(TER_ATLAS.provinces.every((row) => !("seats" in row))).toBe(true);
    expect(TER_ATLAS.constituencies.every((row) => !/[\u2013\u2014]/.test(row.name))).toBe(true);
  });

  it("uses the authoritative GeoJSON populations, seats and associations", () => {
    for (const layer of ["provinces", "constituencies"] as const) {
      const source = JSON.parse(
        readFileSync(`src/lib/countries/ter/data/terena_${layer}.geojson`, "utf8")
      );
      const asset = JSON.parse(readFileSync(`public/maps/ter-${layer}.json`, "utf8"));
      expect(asset.features.map((feature: { id: string }) => feature.id)).toEqual(
        TER_ATLAS[layer].map((row) => row.id)
      );
      for (const [index, feature] of source.features.entries()) {
        const row = TER_ATLAS[layer].find((entry) => entry.id === feature.id);
        expect(row?.population).toBe(feature.properties.population);
        expect(asset.features[index].geometry).toEqual(feature.geometry);
        if (layer === "constituencies") {
          const district = TER_ATLAS.constituencies.find((entry) => entry.id === feature.id);
          expect(district?.seats).toBe(feature.properties.seats);
          expect(district?.provinceIds).toEqual(
            feature.properties.province_population_shares.map(
              (province: { province_id: string }) => province.province_id
            )
          );
        }
      }
    }
    expect(geography.constituencies).toHaveLength(48);
  });

  it("rejects totals that drift instead of silently displaying conflicting numbers", () => {
    expect(() => buildReferenceAtlas({ ...TER_ATLAS, population: 71_000_000 })).toThrow(
      /reconcile/
    );
    expect(() => buildReferenceAtlas({ ...TER_ATLAS, assemblySeats: 419 })).toThrow(/reconcile/);
    expect(() =>
      buildReferenceAtlas({
        ...TER_ATLAS,
        cities: [{ ...TER_ATLAS.cities[0], provinceId: "missing" }],
      })
    ).toThrow(/associations/);
    expect(() =>
      buildReferenceAtlas({
        ...TER_ATLAS,
        provinces: [...TER_ATLAS.provinces, TER_ATLAS.provinces[0]],
      })
    ).toThrow(/unique/);
  });

  it("loads registered atlases without giving unknown countries an atlas", async () => {
    expect(hasReferenceAtlas("ter")).toBe(true);
    expect(await loadReferenceAtlas("ter")).toBe(TER_ATLAS);
    expect(await loadReferenceAtlas("US")).toBeNull();
    expect(await loadReferenceAtlas("toString")).toBeNull();
  });

  it("recognizes only the exact registered reference route outside a running world", () => {
    expect(isReferenceAtlasRoute("TER", "/country/ter/map/")).toBe(true);
    for (const path of [
      null,
      "/country/ter",
      "/country/ter/legislature",
      "/country/ter/map/results",
      "/country/ter/map-other",
    ])
      expect(isReferenceAtlasRoute("TER", path)).toBe(false);
    expect(isReferenceAtlasRoute("US", "/country/us/map")).toBe(false);
  });
});
