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
    ).toEqual([88, 136]);
    expect(
      terenaApprovedRenewalFilingPeriods({ periodStart: 88, nextPeriodStart: 136 }, false)
    ).toEqual([88]);
    expect(
      terenaApprovedRenewalFilingPeriods({ periodStart: 136, nextPeriodStart: 184 }, true)
    ).toEqual([136, 184]);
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
  it("qualifies a genuinely unfunded frozen overdue claim and rejects a corrupt claim", () => {
    const overdue = {
      ...continuationFacts,
      treasuryCash: 2_945_008_911,
      dealerCash: 21_428_320,
      overdueInstruments: 1,
      overdueInstrumentIds: ["bond-1"],
      overdueInstrumentClaims: [
        {
          bondId: "bond-1",
          dueTurn: 96,
          claimAmountLocal: 10_800_000_000,
          escrowLocal: 70_758_000,
          holderLegsTotalLocal: 10_800_000_000,
          claimMatchesBond: true,
          faceDueLocal: 10_800_000_000,
        },
      ],
    };
    expect(terenaFiscalContinuationGaps(overdue)).toEqual([]);
    expect(
      terenaFiscalContinuationGaps({
        ...overdue,
        overdueInstrumentClaims: [
          { ...overdue.overdueInstrumentClaims[0]!, claimMatchesBond: false },
        ],
      }).length
    ).toBeGreaterThan(0);
    expect(
      terenaFiscalContinuationGaps({ ...overdue, treasuryCash: 20_000_000_000 }).length
    ).toBeGreaterThan(0);
    expect(
      terenaFiscalContinuationGaps({
        ...overdue,
        recordedPaymentDistress: {
          status: "default",
          declaredTurn: 97,
          updatedTurn: 97,
          currencyCode: "TRN",
          items: [
            {
              sourceId: "bond-1",
              kind: "principal",
              dueTurn: 96,
              amountDueLocal: 10_800_000_000,
              escrowLocal: 70_758_000,
              unpaidLocal: 10_729_242_000,
            },
          ],
          unpaidPrincipalLocal: 10_729_242_000,
          unpaidInterestLocal: 0,
          totalUnpaidLocal: 10_729_242_000,
          partialRepaymentLocal: 70_758_000,
        },
      })
    ).toEqual([]);
    expect(
      terenaFiscalContinuationGaps({
        ...overdue,
        recordedPaymentDistress: {
          status: "default",
          declaredTurn: 97,
          updatedTurn: 97,
          currencyCode: "TRN",
          items: [],
          unpaidPrincipalLocal: 0,
          unpaidInterestLocal: 0,
          totalUnpaidLocal: 0,
          partialRepaymentLocal: 0,
        },
      }).length
    ).toBeGreaterThan(0);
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
    const laterStill = {
      ...later,
      supplyPlan: { ...later.supplyPlan, periodStart: 136 },
    };
    expect(isTerenaAnnualRenewalProposal(laterStill)).toBe(true);
    expect(
      isTerenaAnnualRenewalProposal({
        ...later,
        supplyPlan: { ...later.supplyPlan, periodStart: 137 },
      })
    ).toBe(false);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, renewal, later])).toBe(true);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, renewal, later, laterStill])).toBe(true);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, renewal, renewal])).toBe(false);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, later, later])).toBe(false);
    expect(hasUniqueApprovedTerenaFiscalProposals([bill, later, laterStill, laterStill])).toBe(
      false
    );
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
