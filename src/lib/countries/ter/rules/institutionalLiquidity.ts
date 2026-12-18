import type { BankingTransition } from "@/lib/banking/rules/boundary";

export const TERENA_DEVELOPMENT_FISCAL_POLICY = "TER-DEV-FISCAL-1";
export const TERENA_INSTITUTIONAL_OPENING_ALLOCATION = 369_900_000_000;

/** The approved dealer allocation consumes existing monetary stock once. */
export function terenaInstitutionalAllocation(input: {
  worldEpoch: string;
  turn: number;
  backgroundCash: number;
  poolCash: number;
  localPerAnchor: number;
}): BankingTransition {
  const amount = TERENA_INSTITUTIONAL_OPENING_ALLOCATION;
  if (
    !input.worldEpoch ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 0 ||
    input.turn > 1 ||
    !Number.isFinite(input.backgroundCash) ||
    input.backgroundCash < amount ||
    !Number.isFinite(input.poolCash) ||
    input.poolCash < 0 ||
    !Number.isFinite(input.localPerAnchor) ||
    input.localPerAnchor <= 0
  )
    throw new Error("Institutional allocation requires a funded native opening");
  const valuation = { currencyCode: "TRN", localPerAnchor: input.localPerAnchor };
  return {
    key: `terena-institutional-allocation:${input.worldEpoch}`,
    kind: "terena_institutional_opening_allocation",
    turn: input.turn,
    currency: "TRN",
    event: {
      kind: "monetary.executed",
      command: "terena.institutionalOpeningAllocation",
      subjectType: "country",
      subjectId: "TER",
      amount,
      meta: { policyId: TERENA_DEVELOPMENT_FISCAL_POLICY },
    },
    legs: [
      {
        kind: "debit",
        amount,
        valuation,
        collection: "centralBanks",
        filter: { _id: "TER", countryId: "TER", externalBroadMoney: input.backgroundCash },
        path: "externalBroadMoney",
        note: "Existing background savings fund the dealer portfolio",
      },
      {
        kind: "credit",
        amount,
        valuation,
        collection: "bondMarketPools",
        filter: {
          _id: "TRN",
          cashLocal: input.poolCash,
          "lifetime.openingAllocationIn": { $exists: false },
        },
        path: "cashLocal",
        inc: { "lifetime.openingAllocationIn": amount },
        note: "Conserved opening institutional allocation with native observed-money witness",
      },
    ],
    projections: [],
  };
}
