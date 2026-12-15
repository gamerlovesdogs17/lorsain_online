import { planOpeningSovereignMaturityCohorts } from "@/lib/bonds/rules/openingMaturity";
import { calculateBondMarketPrice } from "@/lib/constants/bonds";
import { BOND_UNIT_FACE_VALUE } from "@/lib/db/types/bond";
import { sovereignCouponBook } from "@/lib/budget/rules/sovereignDebtService";
import { validateTerenaMonetaryOpening } from "./monetaryOpening";
import type monetaryShape from "../data/terena_monetary_opening_2028.json";
import assumptions from "../data/terena_sovereign_opening_2028.json";
import {
  calculateSovereignCouponRate,
  sovereignCreditSpreadPp,
} from "@/lib/bonds/rules/sovereignCreditSpread";

/** Opening stock cohorts use native tenor weights; issue offsets are contractual modelling assumptions. */
export function terenaSovereignOpening(input: typeof monetaryShape, openingTurn: number) {
  validateTerenaMonetaryOpening(input);
  if (!Number.isSafeInteger(openingTurn) || openingTurn < 0 || openingTurn > 1)
    throw new Error("Sovereign opening requires turn zero or one");
  const owners = [
    { owner: "central-bank", face: input.centralBank.sovereignAssetsTrn },
    { owner: "institutional-pool", face: input.backgroundCommercialBanks.sovereignAssetsTrn },
  ] as const;
  const rows = owners.flatMap(({ owner, face }) =>
    planOpeningSovereignMaturityCohorts({
      totalFace: face,
      faceValue: BOND_UNIT_FACE_VALUE,
      distribution: assumptions.tenorWeights,
    }).map((cohort) => ({
      key: `${owner}:${cohort.maturityTurns}:${cohort.maturityOffset}`,
      issuerType: "sovereign" as const,
      countryId: "TER" as const,
      currencyCode: "TRN" as const,
      issuerName: "Treasury of Terena",
      faceValue: BOND_UNIT_FACE_VALUE,
      couponRate: input.government.annualCouponPercent,
      maturityTurns: cohort.maturityTurns,
      issuedAtTurn: openingTurn + cohort.issuedAtOffset,
      maturityTurn: openingTurn + cohort.maturityOffset,
      marketPrice: calculateBondMarketPrice(
        input.government.annualCouponPercent,
        calculateSovereignCouponRate({
          primeRate: 4.5,
          issuerRiskSpreadPp: sovereignCreditSpreadPp("A"),
          termPremiumPp: 0,
        }),
        cohort.maturityOffset,
        false
      ),
      totalIssued: cohort.amount,
      publicFloat: owner === "institutional-pool" ? cohort.amount / BOND_UNIT_FACE_VALUE : 0,
      centralBankHoldings: owner === "central-bank" ? cohort.amount / BOND_UNIT_FACE_VALUE : 0,
      holders: [],
      defaulted: false,
      defaultedAtTurn: null,
      matured: false,
      restructureHaircutPercent: null,
      restructureExtendedMaturityTurn: null,
      originalMaturityTurn: null,
      originalTotalIssued: null,
      reconcile: true,
    }))
  );
  const book = sovereignCouponBook(rows);
  if (
    book.face !== input.government.debtPrincipalTrn ||
    book.annualCoupon !== 84_240_000_000 ||
    rows.some(
      (row) => row.totalIssued !== (row.publicFloat + row.centralBankHoldings) * row.faceValue
    )
  )
    throw new Error("Opening sovereign claims do not reconcile");
  return rows;
}
