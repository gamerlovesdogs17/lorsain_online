import { describe, expect, it } from "vitest";
import type { Bill } from "@/lib/db/types/legislation";
import {
  isTerenaOpeningFiscalProposal,
  isTerenaAnnualRenewalProposal,
  hasUniqueApprovedTerenaFiscalProposals,
  terenaApprovedRenewalFilingPeriods,
  terenaFiscalContinuationGaps,
  type TerenaFiscalContinuationFacts,
} from "./fiscalContinuation";

const continuationFacts: TerenaFiscalContinuationFacts = {
  openingAllocation: 369_900_000_000,
  allocationApplied: true,
  treasuryCash: 50_000_000_000,
  backgroundCash: 3_236_100_000_000,
  dealerCash: 369_900_000_000,
  overdueInstruments: 0,
  regionalOrganizations: 126,
  approvedNativeBill: true,
  priorCashRequired: false,
  priorCashReceipts: 0,
};

describe("bounded native fiscal continuation", () => {
  it("defers later approved decisions until the native filing window opens", () => {
    expect(
      terenaApprovedRenewalFilingPeriods({ periodStart: 1, nextPeriodStart: 40 }, true)
    ).toEqual([40]);
    expect(
      terenaApprovedRenewalFilingPeriods({ periodStart: 40, nextPeriodStart: 88 }, true)
    ).toEqual([40, 88]);
    expect(
      terenaApprovedRenewalFilingPeriods({ periodStart: 40, nextPeriodStart: 88 }, false)
    ).toEqual([40]);
    expect(
      terenaApprovedRenewalFilingPeriods({ periodStart: 88, nextPeriodStart: 136 }, true)
    ).toEqual([88]);
  });
  it("requires conserved resources and actual current receipts without promising future solvency", () => {
    expect(terenaFiscalContinuationGaps(continuationFacts)).toEqual([]);
    expect(terenaFiscalContinuationGaps({ ...continuationFacts, dealerCash: 0 })).toEqual([]);
    for (const patch of [
      { allocationApplied: false },
      { openingAllocation: 1 },
      { treasuryCash: -1 },
      { backgroundCash: Number.NaN },
      { overdueInstruments: 1 },
      { regionalOrganizations: 125 },
      { approvedNativeBill: false },
      { priorCashRequired: true, priorCashReceipts: 3 },
    ])
      expect(
        terenaFiscalContinuationGaps({ ...continuationFacts, ...patch }).length
      ).toBeGreaterThan(0);
    expect(
      terenaFiscalContinuationGaps({
        ...continuationFacts,
        priorCashRequired: true,
        priorCashReceipts: 4,
      })
    ).toEqual([]);
  });
  it("qualifies only the approved opening proposal and never unrelated institutional business", () => {
    const bill: Pick<
      Bill,
      | "countryId"
      | "category"
      | "originChamber"
      | "currentChamber"
      | "supplyPlan"
      | "provisions"
      | "status"
    > = {
      countryId: "TER",
      category: "appropriations",
      originChamber: "terAssembly",
      currentChamber: "terAssembly",
      status: "proposed",
      provisions: [],
      supplyPlan: {
        kind: "annual",
        periodStart: 1,
        lines: [],
        terenaCashPolicy: "TER-DEV-FISCAL-1",
      },
    };
    expect(isTerenaOpeningFiscalProposal(bill)).toBe(true);
    const renewal = { ...bill, supplyPlan: { ...bill.supplyPlan!, periodStart: 40 } };
    expect(isTerenaAnnualRenewalProposal(renewal)).toBe(true);
    expect(
      isTerenaAnnualRenewalProposal({ ...renewal, status: "signed", supplyOutcome: "ineligible" })
    ).toBe(false);
    expect(
      isTerenaAnnualRenewalProposal({ ...renewal, status: "signed", supplyOutcome: "enacted" })
    ).toBe(true);
    expect(isTerenaOpeningFiscalProposal(renewal)).toBe(false);
    expect(isTerenaAnnualRenewalProposal(bill)).toBe(false);
    const later = { ...renewal, supplyPlan: { ...renewal.supplyPlan, periodStart: 88 } };
    expect(isTerenaAnnualRenewalProposal(later)).toBe(true);
    expect(
      isTerenaAnnualRenewalProposal({
        ...later,
        supplyPlan: { ...later.supplyPlan, periodStart: 136 },
      })
    ).toBe(false);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, renewal, later])).toBe(true);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, renewal, renewal])).toBe(false);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, later, later])).toBe(false);
    expect(isTerenaOpeningFiscalProposal({ ...bill, category: "custom" })).toBe(false);
    expect(isTerenaOpeningFiscalProposal({ ...bill, status: "vetoed" })).toBe(false);
    expect(
      isTerenaOpeningFiscalProposal({
        ...bill,
        supplyPlan: { ...bill.supplyPlan!, lines: [{ programId: "healthcare", percent: 50 }] },
      })
    ).toBe(false);
  });
});
