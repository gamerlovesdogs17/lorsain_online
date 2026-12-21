import type { Bill } from "@/lib/db/types/legislation";
import type { SovereignPaymentDistressRecord } from "@/lib/db/types/budget";
import { paymentDistressCoversOverdueBonds } from "@/lib/sovereignDefault/rules/paymentDistress";
import { terenaCashPlanProblem } from "./fiscalAuthority";
import { TERENA_INSTITUTIONAL_OPENING_ALLOCATION } from "./institutionalLiquidity";

/** This reviewed window covers two ordinary fiscal years and the first presidential assumption. */
export const TERENA_FISCAL_CONTINUATION_THROUGH = 97;

function isTerenaApprovedFiscalProposal(
  bill: Pick<
    Bill,
    | "countryId"
    | "category"
    | "originChamber"
    | "currentChamber"
    | "supplyPlan"
    | "provisions"
    | "status"
    | "supplyOutcome"
  >,
  periodStart: 1 | 40 | 88
) {
  const plan = bill.supplyPlan;
  return (
    bill.countryId === "TER" &&
    bill.category === "appropriations" &&
    bill.originChamber === "terAssembly" &&
    bill.currentChamber === "terAssembly" &&
    ["proposed", "active", "enrolled", "signed"].includes(bill.status) &&
    (bill.status !== "signed" || bill.supplyOutcome === "enacted") &&
    !bill.provisions?.length &&
    !!plan &&
    plan.kind === "annual" &&
    plan.periodStart === periodStart &&
    !plan.packageId &&
    !terenaCashPlanProblem(plan) &&
    plan.lines.every((line) => line.percent === 100)
  );
}

export function isTerenaOpeningFiscalProposal(
  bill: Parameters<typeof isTerenaApprovedFiscalProposal>[0]
) {
  return isTerenaApprovedFiscalProposal(bill, 1);
}

export function isTerenaAnnualRenewalProposal(
  bill: Parameters<typeof isTerenaApprovedFiscalProposal>[0]
) {
  return isTerenaApprovedFiscalProposal(bill, 40) || isTerenaApprovedFiscalProposal(bill, 88);
}

export function terenaApprovedRenewalFilingPeriods(
  docket: { periodStart: number; nextPeriodStart: number },
  laterApproved: boolean
) {
  return [40, ...(laterApproved ? [88] : [])].filter(
    (period) => period === docket.periodStart || period === docket.nextPeriodStart
  );
}

export function hasUniqueApprovedTerenaFiscalProposals(
  bills: readonly Parameters<typeof isTerenaApprovedFiscalProposal>[0][]
) {
  return (
    bills.every(
      (bill) => isTerenaOpeningFiscalProposal(bill) || isTerenaAnnualRenewalProposal(bill)
    ) &&
    bills.filter(isTerenaOpeningFiscalProposal).length === 1 &&
    [40, 88].every(
      (periodStart) =>
        bills.filter(
          (bill) =>
            isTerenaAnnualRenewalProposal(bill) && bill.supplyPlan?.periodStart === periodStart
        ).length <= 1
    )
  );
}

export interface TerenaFiscalContinuationFacts {
  openingAllocation: number;
  allocationApplied: boolean;
  treasuryCash: number;
  backgroundCash: number;
  dealerCash: number;
  overdueInstruments: number;
  /** Ids of the overdue bonds, so only a recorded claim can qualify them. */
  overdueInstrumentIds?: readonly string[];
  /**
   * Objective facts on each overdue bond at a checkpoint. A frozen native
   * claim whose uncovered cash exceeds available Treasury and dealer cash can
   * be qualified before the next bond phase records the default; a missing or
   * inconsistent claim stays a gap.
   */
  overdueInstrumentClaims?: readonly {
    bondId: string;
    dueTurn: number;
    claimAmountLocal: number;
    escrowLocal: number;
    holderLegsTotalLocal: number;
    claimMatchesBond: boolean;
    faceDueLocal: number;
  }[];
  /** Lawful adverse payment state recorded by the native bond phase. */
  recordedPaymentDistress?: SovereignPaymentDistressRecord | null;
  regionalOrganizations: number;
  approvedNativeBill: boolean;
  priorCashRequired: boolean;
  priorCashReceipts: number;
}

export function terenaFiscalContinuationGaps(facts: TerenaFiscalContinuationFacts) {
  const gaps: string[] = [];
  if (
    !facts.allocationApplied ||
    facts.openingAllocation !== TERENA_INSTITUTIONAL_OPENING_ALLOCATION
  )
    gaps.push("The conserved finite institutional opening allocation is required");
  if (
    ![facts.treasuryCash, facts.backgroundCash, facts.dealerCash].every(
      (value) => Number.isFinite(value) && value >= 0
    )
  )
    gaps.push("Native fiscal counterparties require finite nonnegative resources");
  if (facts.overdueInstruments !== 0) {
    const record = facts.recordedPaymentDistress;
    const activeDistress =
      record?.status === "default" ||
      record?.status === "arrears" ||
      record?.status === "restructuring";
    const ids = facts.overdueInstrumentIds ?? [];
    const covered =
      activeDistress === true &&
      ids.length === facts.overdueInstruments &&
      paymentDistressCoversOverdueBonds(record?.items ?? [], ids);
    const claims = facts.overdueInstrumentClaims ?? [];
    const availableCash = Math.max(0, facts.treasuryCash) + Math.max(0, facts.dealerCash);
    const frozenUnfunded =
      claims.length === facts.overdueInstruments &&
      claims.length > 0 &&
      ids.length === claims.length &&
      claims.every(
        (claim) =>
          ids.includes(claim.bondId) &&
          claim.claimMatchesBond &&
          Number.isFinite(claim.claimAmountLocal) &&
          claim.claimAmountLocal > 0 &&
          Number.isFinite(claim.escrowLocal) &&
          claim.escrowLocal >= 0 &&
          claim.escrowLocal < claim.claimAmountLocal &&
          claim.holderLegsTotalLocal > 0 &&
          claim.claimAmountLocal - claim.escrowLocal > 0 &&
          claim.faceDueLocal > 0
      ) &&
      claims.reduce(
        (sum, claim) => sum + Math.max(0, claim.claimAmountLocal - claim.escrowLocal),
        0
      ) > availableCash;
    const recordExplains = record ? covered : frozenUnfunded;
    if (!recordExplains)
      gaps.push("Unsettled due sovereign instruments require a recorded payment-distress claim");
  }
  if (facts.regionalOrganizations !== 126)
    gaps.push("Native regional political organizations are incomplete");
  if (!facts.approvedNativeBill)
    gaps.push("The approved proposal must use the actual native legislative lifecycle");
  if (facts.priorCashRequired && facts.priorCashReceipts !== 4)
    gaps.push("The preceding cash-authorized turn requires all four applied fiscal receipts");
  return gaps;
}
