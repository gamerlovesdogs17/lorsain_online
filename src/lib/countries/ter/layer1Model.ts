import type { CountryLayer1Model } from "@/lib/seeds/international/types";
import assumptions from "./data/terena_electorate_assumptions_2028.json";
import { terenaCensus2028 } from "./population";

const dimensions = assumptions.dimensions;
const dims = Object.keys(dimensions);
const positions = Object.fromEntries(
  Object.entries(dimensions).map(([dim, buckets]) => [
    dim,
    Object.fromEntries(
      Object.entries(buckets).map(([key, row]) => [
        key,
        { economicLean: row.economicLean, socialLean: row.socialLean },
      ])
    ),
  ])
);
const turnoutRates = Object.fromEntries(
  Object.entries(dimensions).map(([dim, buckets]) => [
    dim,
    Object.fromEntries(Object.entries(buckets).map(([key, row]) => [key, row.turnout])),
  ])
);

/** Fictional census evidence must never be back-projected into historical AHD eras. */
export function getTerModelForYear(year: number): CountryLayer1Model | null {
  if (!Number.isFinite(year) || year < 2028) return null;
  const groupIds = Object.keys(dimensions.age);
  return {
    countryId: "TER",
    categoryId: "age",
    groupIds,
    dims,
    positions,
    turnoutRates,
    census: Object.fromEntries(
      Object.entries(terenaCensus2028).map(([id, census]) => [
        id,
        Object.fromEntries(dims.map((dim) => [dim, census[dim as keyof typeof census]])),
      ])
    ),
    composition: Object.fromEntries(
      groupIds.map((key) => [key, { weights: [{ dim: "age", key, w: 1 }] }])
    ),
    defaultLeans: Object.fromEntries(groupIds.map((key) => [key, positions.age[key]])),
  };
}
