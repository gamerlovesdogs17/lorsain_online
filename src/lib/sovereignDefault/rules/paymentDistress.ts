/**
 * Pure rules for lawful sovereign payment distress.
 *
 * A payment default is an accounting and legal state, not a broken turn:
 * - Liabilities stay on the bond and its holders. Nothing is forgiven here.
 * - Cash already reserved in a native maturity escrow is a partial repayment.
 * - Unpaid principal and unpaid interest are recorded separately.
 * - Existing contract escrow is applied first. After that, this provisional
 *   policy treats unsecured principal and interest claims pro rata, with no
 *   arbitrary preference between creditors. Changing that priority, or using
 *   emergency monetary financing or repudiation as the default response,
 *   requires stakeholder approval because the existing constitution and
 *   documentation do not establish it.
 * - A recorded default fires the native sovereign crisis decision and
 *   legislative ratification path. It never suppresses unrelated turns.
 */

import type { CreditRating, SovereignPaymentDistressItem } from "@/lib/db/types/budget";
import {
  PAYMENT_ARREARS_CREDIT_RATING,
  PAYMENT_DEFAULT_CREDIT_RATING,
  PAYMENT_DEFAULT_INVESTOR_CONFIDENCE_HIT,
  PAYMENT_DISTRESS_TOLERANCE_LOCAL,
} from "../constants";

export const SOVEREIGN_PAYMENT_DISTRESS_POLICY = {
  id: "TER-DEV-PAYMENT-DISTRESS-1",
  status: "provisional-development-policy",
  repaymentPriority: [
    "Apply cash already reserved in the native maturity escrow to that claim first.",
    "Apply a ratified resolution's terms to the affected instruments.",
    "Treat remaining unsecured principal and interest claims pro rata; no creditor preference without enacted law.",
    "Do not forgive principal or interest, invent liquidity, or mark an unfunded payment settled.",
  ],
  restructuringAuthority:
    "The existing executive proposal and Assembly ratification path decides restructuring. The constitution gives the Assembly appropriation and borrowing authority, so this policy records a default and uses that native path rather than automatic forgiveness.",
  stakeholderApprovalRequired: [
    "A statutory creditor priority order and explicit partial-payment waterfall.",
    "Authority for emergency monetary financing or repudiation as a default response.",
    "Any change to the native 40% haircut and 60-turn maturity extension defaults.",
  ],
} as const;

export type SovereignPaymentDistressStatus = "current" | "arrears" | "default";

export interface SovereignPaymentDueInput {
  principal: Array<{
    bondId: string;
    dueTurn: number;
    faceDueLocal: number;
    escrowLocal: number;
  }>;
  interest: Array<{
    claimId: string;
    dueTurn: number;
    amountDueLocal: number;
  }>;
}

export interface SovereignPaymentDistressAssessment {
  status: SovereignPaymentDistressStatus;
  items: SovereignPaymentDistressItem[];
  unpaidPrincipalLocal: number;
  unpaidInterestLocal: number;
  totalUnpaidLocal: number;
  partialRepaymentLocal: number;
  overdueCount: number;
}

function positiveFinite(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Assess due sovereign principal and open coupon claims without changing state. */
export function assessSovereignPaymentDistress(
  input: SovereignPaymentDueInput
): SovereignPaymentDistressAssessment {
  const items: SovereignPaymentDistressItem[] = [];
  let unpaidPrincipalLocal = 0;
  let unpaidInterestLocal = 0;
  let partialRepaymentLocal = 0;

  for (const row of input.principal) {
    const amountDueLocal = positiveFinite(row.faceDueLocal);
    const escrowLocal = Math.min(amountDueLocal, positiveFinite(row.escrowLocal));
    const unpaidLocal = Math.max(0, amountDueLocal - escrowLocal);
    if (escrowLocal > 0) partialRepaymentLocal += escrowLocal;
    if (unpaidLocal <= PAYMENT_DISTRESS_TOLERANCE_LOCAL) continue;
    unpaidPrincipalLocal += unpaidLocal;
    items.push({
      sourceId: row.bondId,
      kind: "principal",
      dueTurn: row.dueTurn,
      amountDueLocal,
      escrowLocal,
      unpaidLocal,
    });
  }

  for (const row of input.interest) {
    const unpaidLocal = positiveFinite(row.amountDueLocal);
    if (unpaidLocal <= PAYMENT_DISTRESS_TOLERANCE_LOCAL) continue;
    unpaidInterestLocal += unpaidLocal;
    items.push({
      sourceId: row.claimId,
      kind: "interest",
      dueTurn: row.dueTurn,
      amountDueLocal: unpaidLocal,
      escrowLocal: 0,
      unpaidLocal,
    });
  }

  const status: SovereignPaymentDistressStatus =
    unpaidPrincipalLocal > PAYMENT_DISTRESS_TOLERANCE_LOCAL
      ? "default"
      : unpaidInterestLocal > PAYMENT_DISTRESS_TOLERANCE_LOCAL
        ? "arrears"
        : "current";

  return {
    status,
    items,
    unpaidPrincipalLocal,
    unpaidInterestLocal,
    totalUnpaidLocal: unpaidPrincipalLocal + unpaidInterestLocal,
    partialRepaymentLocal,
    overdueCount: items.length,
  };
}

/**
 * True when a recorded distress ledger lawfully covers overdue instruments:
 * every overdue bond appears as an unpaid principal item with a positive
 * unpaid amount. An overdue bond that is simply missing from the ledger stays
 * a qualification gap.
 */
export function paymentDistressCoversOverdueBonds(
  assessmentItems: readonly Pick<
    SovereignPaymentDistressItem,
    "sourceId" | "kind" | "unpaidLocal"
  >[],
  overdueBondIds: readonly string[]
): boolean {
  if (overdueBondIds.length === 0) return true;
  const covered = new Set(
    assessmentItems
      .filter(
        (item) => item.kind === "principal" && item.unpaidLocal > PAYMENT_DISTRESS_TOLERANCE_LOCAL
      )
      .map((item) => item.sourceId)
  );
  return overdueBondIds.every((id) => covered.has(id));
}

export function paymentDistressCreditRating(
  status: SovereignPaymentDistressStatus
): CreditRating | null {
  if (status === "default") return PAYMENT_DEFAULT_CREDIT_RATING;
  if (status === "arrears") return PAYMENT_ARREARS_CREDIT_RATING;
  return null;
}

/** A default lowers investor confidence without inventing a new index. */
export function adjustedInvestorConfidenceForPaymentDistress(
  current: number | undefined,
  status: SovereignPaymentDistressStatus
): number | undefined {
  if (typeof current !== "number" || !Number.isFinite(current)) return current;
  if (status === "current") return current;
  const hit = status === "default" ? PAYMENT_DEFAULT_INVESTOR_CONFIDENCE_HIT : 10;
  return Math.max(0, Math.min(100, current - hit));
}
