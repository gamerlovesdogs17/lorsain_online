/**
 * Pure rules for lawful sovereign payment distress: apply contract escrow first,
 * keep unpaid principal and interest as liabilities, and hand default to the
 * native crisis decision. Pro-rata unsecured treatment is provisional policy;
 * creditor priority and emergency financing need stakeholder approval.
 */

import type {
  CreditRating,
  SovereignPaymentDistressEpisode,
  SovereignPaymentDistressItem,
  SovereignPaymentDistressRecord,
  SovereignPaymentDistressRecovery,
} from "@/lib/db/types/budget";
import {
  PAYMENT_ARREARS_CREDIT_RATING,
  PAYMENT_DEFAULT_CREDIT_RATING,
  PAYMENT_DEFAULT_INVESTOR_CONFIDENCE_HIT,
  PAYMENT_DISTRESS_TOLERANCE_LOCAL,
  PAYMENT_RECOVERY_ARREARS_CEILING,
  PAYMENT_RECOVERY_ARREARS_PREMIUM,
  PAYMENT_RECOVERY_ARREARS_WINDOW_TURNS,
  PAYMENT_RECOVERY_DEFAULT_CEILINGS,
  PAYMENT_RECOVERY_DEFAULT_PREMIUM,
  PAYMENT_RECOVERY_DEFAULT_PREMIUM_CAP,
  PAYMENT_RECOVERY_DEFAULT_PREMIUM_STEP,
  PAYMENT_RECOVERY_DEFAULT_WINDOW_TURNS,
  PAYMENT_RECOVERY_LOOKBACK_TURNS,
  PAYMENT_RECOVERY_MAX_EPISODES,
  PAYMENT_RECOVERY_MAX_WINDOW_TURNS,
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

/** Only active, still-unpaid distress belongs in a player-facing unpaid report. */
export function activePaymentDistressForReport<
  T extends { status: string; unpaidPrincipalLocal: number; unpaidInterestLocal: number },
>(record: T | null | undefined): (T & { status: "default" | "arrears" }) | null {
  if (!record || (record.status !== "default" && record.status !== "arrears")) return null;
  if (
    !(record.unpaidPrincipalLocal + record.unpaidInterestLocal > PAYMENT_DISTRESS_TOLERANCE_LOCAL)
  )
    return null;
  return record as T & { status: "default" | "arrears" };
}

/**
 * After a cure, keep a bounded history and a graded credit-recovery window.
 * Repeated defaults within the lookback raise the rating ceiling, lengthen
 * recovery and keep a modest premium until the window expires.
 */
export function buildPaymentDistressRecovery(input: {
  priorHistory?: readonly SovereignPaymentDistressEpisode[];
  kind: "default" | "arrears";
  declaredTurn: number;
  resolvedTurn: number;
  peakUnpaidLocal: number;
  outcome?: SovereignPaymentDistressEpisode["outcome"];
}): {
  history: SovereignPaymentDistressEpisode[];
  recovery: SovereignPaymentDistressRecovery;
} {
  const episode: SovereignPaymentDistressEpisode = {
    kind: input.kind,
    declaredTurn: input.declaredTurn,
    resolvedTurn: input.resolvedTurn,
    outcome: input.outcome ?? "cured",
    peakUnpaidLocal: Math.max(0, input.peakUnpaidLocal),
  };
  const history = [...(input.priorHistory ?? []), episode].slice(-PAYMENT_RECOVERY_MAX_EPISODES);
  const since = input.resolvedTurn - PAYMENT_RECOVERY_LOOKBACK_TURNS;
  const recent = history.filter((row) => row.resolvedTurn >= since);
  const defaultsInWindow = recent.filter((row) => row.kind === "default").length;
  if (defaultsInWindow > 0) {
    const step = Math.min(PAYMENT_RECOVERY_DEFAULT_CEILINGS.length - 1, defaultsInWindow - 1);
    return {
      history,
      recovery: {
        sinceTurn: input.resolvedTurn,
        untilTurn:
          input.resolvedTurn +
          Math.min(
            PAYMENT_RECOVERY_MAX_WINDOW_TURNS,
            PAYMENT_RECOVERY_DEFAULT_WINDOW_TURNS * defaultsInWindow
          ),
        ceiling: PAYMENT_RECOVERY_DEFAULT_CEILINGS[step]!,
        premium: Math.min(
          PAYMENT_RECOVERY_DEFAULT_PREMIUM_CAP,
          PAYMENT_RECOVERY_DEFAULT_PREMIUM +
            PAYMENT_RECOVERY_DEFAULT_PREMIUM_STEP * (defaultsInWindow - 1)
        ),
        defaultsInWindow,
      },
    };
  }
  return {
    history,
    recovery: {
      sinceTurn: input.resolvedTurn,
      untilTurn: input.resolvedTurn + PAYMENT_RECOVERY_ARREARS_WINDOW_TURNS,
      ceiling: PAYMENT_RECOVERY_ARREARS_CEILING,
      premium: PAYMENT_RECOVERY_ARREARS_PREMIUM,
      defaultsInWindow: 0,
    },
  };
}

/**
 * Close an active distress ledger when a resolution is ratified. The resolved
 * claims live on their bonds or claim records, so the ledger keeps the episode
 * in bounded history and no longer reports the closed amounts as unpaid.
 */
export function resolvePaymentDistressRecord(
  record: SovereignPaymentDistressRecord,
  resolution: "restructure" | "repudiate",
  currentTurn: number
): SovereignPaymentDistressRecord {
  const active = record.status === "default" || record.status === "arrears";
  const closed = active
    ? buildPaymentDistressRecovery({
        priorHistory: record.history,
        kind: record.status === "arrears" ? "arrears" : "default",
        declaredTurn: record.declaredTurn,
        resolvedTurn: currentTurn,
        peakUnpaidLocal: record.totalUnpaidLocal,
        outcome: resolution === "restructure" ? "restructured" : "repudiated",
      })
    : { history: record.history ?? [], recovery: record.recovery ?? null };
  return {
    ...record,
    status: resolution === "restructure" ? "restructuring" : "repudiated",
    updatedTurn: currentTurn,
    resolvedTurn: currentTurn,
    resolution,
    items: [],
    unpaidPrincipalLocal: 0,
    unpaidInterestLocal: 0,
    totalUnpaidLocal: 0,
    partialRepaymentLocal: 0,
    history: closed.history,
    recovery: closed.recovery,
  };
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
