import { terenaCensus2028 } from "./population";
import type { CountryGeography } from "../contract";
import { terenaOpeningRegions } from "./openingRegions";
import { terRegions } from "./data/terRegions";
import {
  TER_ADJACENCY_MAP,
  TER_CONTINENT,
  TER_ISO_NUMERIC,
  TER_MAP_REGISTRY,
  TER_NPP_CAPITAL_STATE,
  TER_UN_MEMBER_SINCE,
  TER_WORLD_REGION,
} from "./geographyFacts";

/**
 * Terena geography. Heavy: imports region data as values.
 * For a single string, import geographyFacts instead.
 */

const regionNames: Record<string, string> = Object.fromEntries(
  terRegions.map((region) => [region._id, region.name])
);

const regionBundles = {
  "2028-default": terenaOpeningRegions(),
};

export const TER_GEOGRAPHY: CountryGeography = {
  continent: TER_CONTINENT,
  isoNumeric: TER_ISO_NUMERIC,
  unMemberSince: TER_UN_MEMBER_SINCE,
  worldRegion: TER_WORLD_REGION,
  nppCapitalState: TER_NPP_CAPITAL_STATE,
  adjacency: TER_ADJACENCY_MAP,
  regionNames,
  censusBundles: { "2028-default": terenaCensus2028 },
  populationAnchors: {},
  metricPresets: {},
  regionBundles,
  rawMetrics: [],
  mapRegistry: TER_MAP_REGISTRY,
};
