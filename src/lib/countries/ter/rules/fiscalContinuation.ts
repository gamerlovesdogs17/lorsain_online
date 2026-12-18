import type { Bill } from "@/lib/db/types/legislation";
import { terenaCashPlanProblem } from "./fiscalAuthority";
import { TERENA_INSTITUTIONAL_OPENING_ALLOCATION } from "./institutionalLiquidity";

/** This window ends before the unqualified autumn nomination and fiscal renewal hosts. */
export const TERENA_FISCAL_CONTINUATION_THROUGH = 29;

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
  >,
  periodStart: 1 | 40
) {
  const plan = bill.supplyPlan;
  return (
    bill.countryId === "TER" &&
    bill.category === "appropriations" &&
    bill.originChamber === "terAssembly" &&
    bill.currentChamber === "terAssembly" &&
    ["proposed", "active", "enrolled", "signed"].includes(bill.status) &&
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
  return isTerenaApprovedFiscalProposal(bill, 40);
}

export interface TerenaFiscalContinuationFacts {
  openingAllocation: number;
  allocationApplied: boolean;
  treasuryCash: number;
  backgroundCash: number;
  dealerCash: number;
  overdueInstruments: number;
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
  if (facts.overdueInstruments !== 0)
    gaps.push("Unsettled due sovereign instruments require investigation");
  if (facts.regionalOrganizations !== 126)
    gaps.push("Native regional political organizations are incomplete");
  if (!facts.approvedNativeBill)
    gaps.push("The approved proposal must use the actual native legislative lifecycle");
  if (facts.priorCashRequired && facts.priorCashReceipts !== 4)
    gaps.push("The preceding cash-authorized turn requires all four applied fiscal receipts");
  return gaps;
}
