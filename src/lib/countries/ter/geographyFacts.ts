import type { AdjacencyMap } from "@/lib/constants/stateAdjacency";
import type { CountryMapConfig } from "@/lib/commodity-map/commodityMapRegistry";
import type { Continent } from "@/lib/constants/countryContinents";
import type { WorldEntityRegion } from "@/lib/world/worldEntityManifest";

/**
 * Terena geography facts. Keep free of value imports.
 * Fictional sovereign: no ISO-3166 numeric; capital Valen (FDV).
 */

/** Bump when generated Terena map assets change so browsers refetch geometry. */
export const TER_MAP_ASSET_VERSION = "3";

export const TER_CONTINENT: Continent = "Europe";

/** No Natural Earth feature; empty like BAL until a world map entity lands. */
export const TER_ISO_NUMERIC = "";

export const TER_UN_MEMBER_SINCE = 1971;

export const TER_WORLD_REGION: WorldEntityRegion = "europe";

/** Where an NPP corporation is seated when it has no other home. */
export const TER_NPP_CAPITAL_STATE = "FDV";

/** Map centring placeholder (Valen / fictional). */
export const TER_MAP_ANCHOR: [number, number] = [12.5, 48.2];

/**
 * Province adjacency stub: capital district linked to nearby populous provinces.
 * Full land borders land with geo pipeline (R3+).
 */
export const TER_ADJACENCY_MAP: AdjacencyMap = {
  FDV: ["P01", "P02", "P06"],
  P01: ["FDV", "P02", "P03", "P08"],
  P02: ["FDV", "P01", "P03", "P06", "P07"],
  P03: ["P01", "P02", "P04", "P07"],
  P04: ["P03", "P05", "P07", "P09"],
  P05: ["P04", "P09", "P11", "P12"],
  P06: ["FDV", "P02", "P07", "P10"],
  P07: ["P02", "P03", "P04", "P06", "P09", "P10"],
  P08: ["P01", "P11", "P13"],
  P09: ["P04", "P05", "P07", "P10", "P12"],
  P10: ["P06", "P07", "P09", "P14", "P15"],
  P11: ["P05", "P08", "P12", "P13"],
  P12: ["P05", "P09", "P11", "P16"],
  P13: ["P08", "P11", "P17"],
  P14: ["P10", "P15", "P18"],
  P15: ["P10", "P14", "P16", "P18"],
  P16: ["P12", "P15", "P17", "P19"],
  P17: ["P13", "P16", "P19", "P20"],
  P18: ["P14", "P15", "P19"],
  P19: ["P16", "P17", "P18", "P20"],
  P20: ["P17", "P19"],
};

export const TER_MAP_REGISTRY: CountryMapConfig = {
  countryId: "TER",
  name: "Republic of Terena",
  overviewPath: "/country/ter",
  mapPath: "/country/ter/map",
  hasRegionMap: true,
  geoUrl: `/maps/ter-provinces.json?v=${TER_MAP_ASSET_VERSION}`,
  projection: "mercator",
  projectionCenter: [-17.1768, 8.9615],
  projectionScale: 850,
};
