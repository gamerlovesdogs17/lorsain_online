import type { CentralBank } from "@/lib/db/types/centralBank";
import type { ExchangeRate } from "@/lib/db/types/exchangeRate";

export function buildTerenaMonetarySeed(
  input: {
    exchangeQuote: { trnPerUsd: number; usdPerTrn: number };
    openingPolicyRate: number;
    monetaryBaseline: { targetInflation: number };
  },
  now: Date
) {
  if (
    !Number.isFinite(now.getTime()) ||
    !Number.isFinite(input.exchangeQuote.trnPerUsd) ||
    input.exchangeQuote.trnPerUsd <= 0 ||
    !Number.isFinite(input.exchangeQuote.usdPerTrn) ||
    Math.abs(input.exchangeQuote.trnPerUsd * input.exchangeQuote.usdPerTrn - 1) > 1e-12 ||
    !Number.isFinite(input.openingPolicyRate) ||
    input.openingPolicyRate < 0 ||
    !Number.isFinite(input.monetaryBaseline.targetInflation)
  )
    throw new Error("Invalid Terena monetary calibration");
  const rates: ExchangeRate = {
    _id: "TER",
    countryId: "TER",
    currencyCode: "TRN",
    rate: input.exchangeQuote.trnPerUsd,
    baseRate: input.exchangeQuote.trnPerUsd,
    macroTarget: input.exchangeQuote.trnPerUsd,
    rateHistory: [],
    buyVolume24: 0,
    sellVolume24: 0,
    updatedAt: now,
  };
  const bank: CentralBank = {
    _id: "TER",
    countryId: "TER",
    chairCharacterId: null,
    chairCharacterName: null,
    chairAppointedAt: null,
    chairAppointedBy: null,
    primeRate: input.openingPolicyRate,
    targetInflationOverride: input.monetaryBaseline.targetInflation,
    rateHistory: [],
    forexRevenue: 0,
    tradeGrowth: 0,
    chairInfamy: 0,
    chairTermExpiresAtTurn: null,
    nominations: [],
    lobbyingPool: [],
    interestRateHistory: [],
    inflationHistory: [],
    gdpGrowthHistory: [],
    createdAt: now,
    updatedAt: now,
  };
  return { rates, bank };
}
