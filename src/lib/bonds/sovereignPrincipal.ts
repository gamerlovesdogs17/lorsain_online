import type { CreditRating, SovereignRiskAnchor } from "@/lib/db/types/budget";
import {
  calculateCreditRating,
  calculateInterestRate,
  getSovereignConfidencePremium,
  capSovereignRecoveryRating,
  MAX_SOVEREIGN_RATE,
  type SovereignRecoveryRatingContext,
} from "@/lib/budget/rules/sovereignRate";
import {
  PAYMENT_ARREARS_RATE_PREMIUM,
  PAYMENT_DEFAULT_RATE_PREMIUM,
  PAYMENT_DISTRESS_RATE_CAP,
} from "@/lib/sovereignDefault/constants";

export {
  isOutstandingSovereignBond,
  sovereignBondOutstanding,
  sumOutstandingSovereignPrincipal,
  type SovereignPrincipalBond,
} from "./sovereignBondPrincipal";

export interface SovereignDebtTerms {
  interestRate: number;
  debtToGdpRatio: number;
  creditRating: CreditRating;
}

/** Apply the sovereign interest and credit ladders to the outstanding principal. */
export function sovereignDebtTerms(
  principal: number,
  input: SovereignRecoveryRatingContext & {
    gdp: number;
    gdpSmoothed?: number;
    investorConfidence?: number;
    imfBailoutActive?: boolean;
    sovereignRiskAnchor?: SovereignRiskAnchor;
  },
  turn?: number
): SovereignDebtTerms {
  const stock = Math.max(0, principal);
  const ratioGdp = input.gdpSmoothed && input.gdpSmoothed > 0 ? input.gdpSmoothed : input.gdp;
  const debtToGdpRatio = ratioGdp > 0 ? stock / ratioGdp : 0;
  const distressPremium =
    input.sovereignPaymentDistress?.status === "default"
      ? PAYMENT_DEFAULT_RATE_PREMIUM
      : input.sovereignPaymentDistress?.status === "arrears"
        ? PAYMENT_ARREARS_RATE_PREMIUM
        : 0;
  const recovery = input.sovereignPaymentDistress?.recovery;
  const recoveryPremium =
    turn !== undefined && recovery && turn <= recovery.untilTurn ? recovery.premium : 0;
  const appliedPremium = Math.max(distressPremium, recoveryPremium);
  const baseRate =
    calculateInterestRate(debtToGdpRatio, input.imfBailoutActive, input.sovereignRiskAnchor) +
    getSovereignConfidencePremium(input.investorConfidence) +
    appliedPremium;
  return {
    interestRate:
      appliedPremium > 0
        ? Math.min(PAYMENT_DISTRESS_RATE_CAP, baseRate)
        : Math.min(MAX_SOVEREIGN_RATE, baseRate),
    debtToGdpRatio,
    creditRating: capSovereignRecoveryRating(
      calculateCreditRating(debtToGdpRatio, input.sovereignRiskAnchor),
      input,
      turn
    ),
  };
}
