/**
 * buildNominalRegionEconomy translates explicit annual currency amounts into native GDP units.
 * Every province must reconcile to the supplied national total; indices supply no money.
 */
import type { State } from "@/lib/db/types/state";

export interface NominalEconomyInput {
  unit: "TRN/year";
  nationalGdp: number;
  provinces: readonly { id: string; gdp: number }[];
  provenance: { source: string; status: "canonical" | "provisional" };
}

export function buildNominalRegionEconomy(
  regions: readonly { id: string; population: number }[],
  input: NominalEconomyInput
) {
  const positiveMoney = (n: number) => Number.isSafeInteger(n) && n > 0;
  if (input.unit !== "TRN/year" || !positiveMoney(input.nationalGdp))
    throw new Error("GDP requires explicit positive annual TRN amounts, not reference indices");
  if (
    !input.provenance.source.trim() ||
    !["canonical", "provisional"].includes(input.provenance.status)
  )
    throw new Error("Nominal assumptions require labelled provenance");
  const expected = new Set(regions.map((region) => region.id));
  const money = new Map(input.provinces.map((row) => [row.id, row.gdp]));
  if (
    !expected.size ||
    expected.size !== regions.length ||
    money.size !== input.provinces.length ||
    money.size !== expected.size ||
    [...money.keys()].some((id) => !expected.has(id))
  )
    throw new Error("Nominal geography must cover every canonical province exactly once");
  if (
    regions.some((row) => !Number.isSafeInteger(row.population) || row.population <= 0) ||
    [...money.values()].some((gdp) => !positiveMoney(gdp))
  )
    throw new Error("Population and nominal GDP must be positive safe integers");
  const total = input.provinces.reduce((sum, row) => sum + row.gdp, 0);
  const population = regions.reduce((sum, row) => sum + row.population, 0);
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(population) ||
    total !== input.nationalGdp
  )
    throw new Error("Provincial GDP does not reconcile to the national annual total");
  const rows: Pick<State, "_id" | "countryId" | "population" | "gdp">[] = regions.map((region) => ({
    _id: region.id,
    countryId: "TER",
    population: region.population,
    gdp: money.get(region.id)! / 1_000_000,
  }));
  return {
    rows,
    repEcon: { gdp: input.nationalGdp, population },
    reconciliation: {
      inputUnit: input.unit,
      regionUnit: "million TRN/year" as const,
      nationalUnit: "TRN/year" as const,
      provinceTotal: total,
      nationalTotal: input.nationalGdp,
    },
    provenance: { ...input.provenance },
  };
}
