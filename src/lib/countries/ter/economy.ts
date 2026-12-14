import type { CountryEconomy } from "../contract";
import type { CurrencyCode } from "@/lib/constants/currencies";
import type { OperatingSectorType } from "@/lib/constants/corporations";

/**
 * Terena economy (2028 canon baselines, coming-soon).
 * Currency TRN is not forex-active until R4 monetary wiring.
 */

const currencyCode = "TRN" as CurrencyCode;
const nationalPolicyStateId = "ter_national";
const legislationScope = "ter";
const baselineMonetary = {
  targetInflation: 2,
  neutralPrimeRate: 3,
};
const sectorWeightsBase = {
  manufacturing: 18,
  agriculture: 10,
  retail: 10,
  construction: 8,
  energy: 7,
  financial: 7,
  healthcare: 6,
  technology: 6,
  logistics: 6,
  real_estate: 5,
  chemical_industries: 5,
  telecommunications: 4,
  media: 3,
  defense: 3,
  extraction: 2,
};
const strategicSectors = ["manufacturing", "energy"] as OperatingSectorType[];
const treasuryPsRate = {
  national: 50000,
  state: 25000,
};

export const TER_ECONOMY: CountryEconomy = {
  currencyCode,
  sovereignCorpLegalStructure: "generic_corp",
  nationalPolicyStateId,
  legislationScope,
  monetary: {
    baseline: baselineMonetary,
    byEra: {
      "1991": {
        targetInflation: 3,
        neutralPrimeRate: 4,
        trendGdpGrowth: 2.5,
      },
    },
  },
  sectorWeights: {
    base: sectorWeightsBase,
    byEra: {
      "1991": sectorWeightsBase,
    },
  },
  strategicSectors,
  tax: {
    treasuryPsRate,
  },
};
