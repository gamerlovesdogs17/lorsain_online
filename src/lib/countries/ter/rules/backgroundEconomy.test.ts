import { describe, expect, it } from "vitest";
import {
  TERENA_BACKGROUND_RULES,
  allocateInteger,
  applyTerenaBackgroundCycle,
  buildTerenaBackgroundBook,
  buildTerenaBackgroundOpening,
  openingReconciliation,
  type TerenaNativeOpeningFacts,
} from "./backgroundEconomy";
import type {
  TerenaBackgroundBookDoc,
  TerenaBackgroundSectorDoc,
} from "@/lib/db/types/backgroundEconomy";
import monetary from "../data/terena_monetary_opening_2028.json";
import snapshot from "../data/terena_provisional_economy_2028.json";

function nativeFacts(overrides: Partial<TerenaNativeOpeningFacts> = {}): TerenaNativeOpeningFacts {
  return {
    externalBroadMoneyLocal: monetary.nativeProjection.externalBroadMoneyTrn,
    treasuryCashLocal: monetary.government.openingCashTrn,
    centralBankSovereignHoldingsLocal: monetary.centralBank.sovereignAssetsTrn,
    institutionalSovereignCustodyLocal: monetary.backgroundCommercialBanks.sovereignAssetsTrn,
    governmentDebtPrincipalLocal: monetary.government.debtPrincipalTrn,
    policyRatePercent: snapshot.currency.policyRatePercent,
    openingTurn: 0,
    ...overrides,
  };
}

function openingBook(explicit: Record<string, number> = {}) {
  const opening = buildTerenaBackgroundOpening(explicit, 0);
  return { opening, ...buildTerenaBackgroundBook(opening, nativeFacts()) };
}

function balanceCheck(book: TerenaBackgroundBookDoc) {
  const b = book.bank;
  const assets =
    b.reservesLocal +
    b.householdLoansLocal +
    b.businessLoansLocal -
    b.loanLossAllowanceLocal +
    b.sovereignHoldingsLocal;
  const claims =
    b.householdDepositsLocal +
    b.businessDepositsLocal +
    b.centralBankBorrowingLocal +
    b.equityLocal;
  void claims;
  expect(Math.abs(assets - claims)).toBeLessThan(Math.max(0.05, Math.abs(assets) * 1e-12));
}

function runCycle(
  state: { book: TerenaBackgroundBookDoc; sectors: TerenaBackgroundSectorDoc[] },
  turn: number,
  options: {
    policyRatePercent?: number;
    nativeTaxLocal?: number;
    nativePrimarySpentLocal?: number;
    nativeDiscretionarySpendingLocal?: number;
    nativeInstitutionalCustodyLocal?: number;
    nativeSovereignCouponReceiptsLocal?: number;
    nativeSovereignPrincipalReceiptsLocal?: number;
    observedDeltaLocal?: number;
    insolventDepositorRecapitalizationAuthorized?: boolean;
  } = {}
) {
  const tax = options.nativeTaxLocal ?? 0;
  const primary = options.nativePrimarySpentLocal ?? 0;
  const discretionary = options.nativeDiscretionarySpendingLocal ?? 0;
  const observed =
    state.book.lastObservedExternalBroadMoneyLocal +
    (options.observedDeltaLocal ?? -tax + primary + discretionary);
  return applyTerenaBackgroundCycle({
    turn,
    book: state.book,
    sectors: state.sectors,
    policyRatePercent: options.policyRatePercent ?? snapshot.currency.policyRatePercent,
    nativeTaxLocal: tax,
    nativePrimarySpentLocal: primary,
    nativeDiscretionarySpendingLocal: discretionary,
    observedExternalBroadMoneyLocal: observed,
    nativeInstitutionalCustodyLocal:
      options.nativeInstitutionalCustodyLocal ?? state.book.bank.sovereignHoldingsLocal,
    nativeSovereignCouponReceiptsLocal: options.nativeSovereignCouponReceiptsLocal ?? 0,
    nativeSovereignPrincipalReceiptsLocal: options.nativeSovereignPrincipalReceiptsLocal ?? 0,
    insolventDepositorRecapitalizationAuthorized:
      options.insolventDepositorRecapitalizationAuthorized,
  });
}

describe("Terena background economy opening", () => {
  it("allocates integer totals exactly", () => {
    const out = allocateInteger(10, [1, 1, 1]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(10);
    expect(out.sort()).toEqual([3, 3, 4]);
    expect(() => allocateInteger(10, [0, 0])).toThrow();
    expect(() => allocateInteger(-1, [1])).toThrow();
  });

  it("reconciles bank, household and sector opening books", () => {
    const { opening, book, sectors } = openingBook({ agriculture: 1200 });
    expect(sectors).toHaveLength(15);
    expect(sectors.reduce((sum, row) => sum + row.employees, 0)).toBe(
      snapshot.national.employed - 1200
    );
    expect(book.opening.explicitCorporateWorkersExcluded).toBe(1200);
    expect(book.opening.backgroundEmployed).toBe(snapshot.national.employed - 1200);
    const backgroundLabour = sectors.reduce((sum, row) => sum + row.annualLabourIncomeLocal, 0);
    expect(backgroundLabour).toBeLessThan(snapshot.national.gdpTrnPerYear * 0.52);
    expect(snapshot.national.gdpTrnPerYear * 0.52 - backgroundLabour).toBeLessThanOrEqual(
      1200 * Math.max(...snapshot.provinces.map((row) => row.annualMeanGrossWageTrn)) + 1
    );
    expect(
      Math.abs(
        sectors.reduce((sum, row) => sum + row.annualValueAddedLocal, 0) -
          snapshot.national.gdpTrnPerYear
      )
    ).toBeLessThan(0.01);
    expect(
      Math.abs(
        sectors.reduce((sum, row) => sum + row.annualInvestmentLocal, 0) -
          snapshot.expenditureIdentity.grossCapitalFormation
      )
    ).toBeLessThan(0.01);
    expect(sectors.reduce((sum, row) => sum + row.depositsLocal, 0)).toBe(
      monetary.backgroundCommercialBanks.businessDepositLiabilitiesTrn
    );
    expect(sectors.reduce((sum, row) => sum + row.loansLocal, 0)).toBe(
      monetary.backgroundCommercialBanks.businessLoansTrn
    );
    expect(book.households.depositsLocal).toBe(
      monetary.backgroundCommercialBanks.householdDepositLiabilitiesTrn
    );
    expect(book.households.loansLocal).toBe(monetary.backgroundCommercialBanks.householdLoansTrn);
    expect(book.households.byRegion.reduce((sum, row) => sum + row.depositsLocal, 0)).toBe(
      book.households.depositsLocal
    );
    expect(book.households.byRegion.reduce((sum, row) => sum + row.loansLocal, 0)).toBe(
      book.households.loansLocal
    );
    expect(book.households.byRegion.reduce((sum, row) => sum + row.employed, 0)).toBe(
      book.households.employed
    );
    expect(book.households.employed).toBe(book.opening.backgroundEmployed);
    expect(
      Math.abs(
        book.households.byRegion.reduce((sum, row) => sum + row.annualWageBillLocal, 0) -
          book.households.annualWageBillLocal
      )
    ).toBeLessThan(0.01);
    expect(book.households.annualWageBillLocal).toBeCloseTo(backgroundLabour, 3);
    expect(
      sectors.reduce((sum, row) => sum + row.regions.reduce((s, r) => s + r.depositsLocal, 0), 0)
    ).toBe(book.bank.businessDepositsLocal);
    expect(book.opening.commercialAssetsLocal).toBe(3_646_000_000_000);
    expect(book.opening.commercialLiabilitiesAndEquityLocal).toBe(3_646_000_000_000);
    expect(
      book.bank.currencyInCirculationLocal +
        book.bank.householdDepositsLocal +
        book.bank.businessDepositsLocal
    ).toBe(book.opening.nativeExternalBroadMoneyLocal);
    expect(book.bank.sovereignHoldingsLocal).toBe(book.opening.institutionalSovereignCustodyLocal);
    expect(opening.sectors.every((row) => row.depositsLocal >= 0 && row.loansLocal >= 0)).toBe(
      true
    );
    balanceCheck(book);
  });

  it("refuses duplicated broad money, deposits or sovereign holdings", () => {
    expect(() =>
      openingReconciliation(nativeFacts({ externalBroadMoneyLocal: 3_606_000_000_001 }))
    ).toThrow(/externalBroadMoney/);
    expect(() =>
      openingReconciliation(nativeFacts({ institutionalSovereignCustodyLocal: 1_566_000_000_001 }))
    ).toThrow(/sovereign holdings/);
    expect(() =>
      openingReconciliation(nativeFacts({ treasuryCashLocal: 100_000_000_000 }))
    ).toThrow(/Treasury cash/);
    expect(() =>
      openingReconciliation(nativeFacts({ centralBankSovereignHoldingsLocal: 500_000_000_000 }))
    ).toThrow(/sovereign holdings/);
  });

  it("keeps background payroll and mixed income within native calibration", () => {
    const { sectors } = openingBook();
    const annualLabour = sectors.reduce((sum, row) => sum + row.annualLabourIncomeLocal, 0);
    expect(annualLabour / snapshot.national.gdpTrnPerYear).toBeCloseTo(0.52, 6);
    for (const sector of sectors) {
      expect(sector.annualOperatingSurplusLocal).toBeGreaterThanOrEqual(-1e-6);
      expect(
        sector.riskTier === "low" || sector.riskTier === "medium" || sector.riskTier === "high"
      ).toBe(true);
    }
  });
});

describe("Terena background recurring cycle", () => {
  it("processes payroll, consumption, taxes, debt service and credit within a balanced bank", () => {
    const state = openingBook();
    const tax = 1_101_600_000_000 / 48;
    const primary = 1_114_560_000_000 / 48;
    const beforeExt = state.book.lastObservedExternalBroadMoneyLocal;
    const result = runCycle(state, 1, { nativeTaxLocal: tax, nativePrimarySpentLocal: primary });
    const summary = result.summary;
    expect(summary.payrollPaidLocal).toBeGreaterThan(30_000_000_000);
    expect(summary.consumptionLocal).toBeGreaterThan(15_000_000_000);
    expect(summary.consumptionLocal).toBeLessThan(
      summary.payrollPaidLocal + summary.householdBenefitsLocal
    );
    expect(summary.householdInterestPaidLocal).toBeGreaterThan(0);
    expect(summary.businessInterestPaidLocal).toBeGreaterThan(0);
    expect(summary.provisionsLocal).toBeGreaterThan(0);
    expect(summary.businessOriginationLocal).toBeGreaterThan(0);
    expect(summary.householdOriginationLocal).toBeGreaterThan(0);
    expect(summary.interestIncomeLocal).toBeCloseTo(
      summary.householdInterestPaidLocal + summary.businessInterestPaidLocal,
      6
    );
    expect(
      Math.abs(
        result.nextExternalBroadMoneyLocal -
          (beforeExt -
            tax +
            primary +
            summary.businessOriginationLocal +
            summary.householdOriginationLocal +
            summary.depositInterestLocal -
            summary.businessPrincipalPaidLocal -
            summary.householdPrincipalPaidLocal -
            summary.interestIncomeLocal)
      )
    ).toBeLessThan(0.01);
    expect(result.nextExternalBroadMoneyLocal).toBeCloseTo(
      result.book.bank.currencyInCirculationLocal +
        result.book.bank.householdDepositsLocal +
        result.book.bank.businessDepositsLocal,
      4
    );
    expect(result.nextExternalBroadMoneyLocal).toBeCloseTo(
      result.summary.externalBroadMoneyLocal,
      4
    );
    expect(result.sectors.reduce((sum, row) => sum + row.depositsLocal, 0)).toBeCloseTo(
      result.book.bank.businessDepositsLocal,
      4
    );
    expect(result.sectors.reduce((sum, row) => sum + row.loansLocal, 0)).toBeCloseTo(
      result.book.bank.businessLoansLocal,
      4
    );
    expect(result.book.households.depositsLocal).toBeCloseTo(
      result.book.bank.householdDepositsLocal,
      4
    );
    expect(result.book.households.loansLocal).toBeCloseTo(result.book.bank.householdLoansLocal, 4);
    expect(result.sectors.every((row) => row.lastProcessedTurn === 1)).toBe(true);
    expect(result.book.cycleSequence).toBe(1);
    expect(result.book.lastCycle?.turn).toBe(1);
    expect(result.book.recentCycles).toHaveLength(1);
    for (const sector of result.sectors) {
      expect(sector.depositsLocal).toBeGreaterThanOrEqual(0);
      expect(sector.loansLocal).toBeGreaterThanOrEqual(0);
      expect(sector.revenueLastTurnLocal).toBeCloseTo(
        sector.consumptionSalesLastTurnLocal +
          sector.procurementSalesLastTurnLocal +
          sector.investmentSalesLastTurnLocal,
        6
      );
      expect(sector.operatingExpensesLastTurnLocal).toBeCloseTo(
        sector.payrollLastTurnLocal +
          (sector.intermediateConsumptionLastTurnLocal ?? 0) +
          sector.taxesLastTurnLocal +
          sector.interestLastTurnLocal,
        6
      );
      expect(sector.grossOutputLastTurnLocal ?? 0).toBeCloseTo(
        sector.revenueLastTurnLocal + (sector.intermediateSalesLastTurnLocal ?? 0),
        6
      );
      expect(sector.investmentLastTurnLocal).toBeGreaterThan(0);
    }
    balanceCheck(result.book);
    expect(result.book.bank.reservesLocal).toBeGreaterThanOrEqual(0);
    expect(result.book.bank.liquidity.capitalRatio).toBeGreaterThan(0.08);
    expect(result.book.bank.capitalStanding).toBe("adequate");
  });

  it("refuses a broken opening identity and duplicate turn processing", () => {
    const state = openingBook();
    const broken = structuredClone(state.book);
    broken.bank.reservesLocal += 1_000_000_000;
    expect(() =>
      applyTerenaBackgroundCycle({
        turn: 1,
        book: broken,
        sectors: state.sectors,
        policyRatePercent: 4.5,
        nativeTaxLocal: 0,
        nativePrimarySpentLocal: 0,
        observedExternalBroadMoneyLocal: state.book.lastObservedExternalBroadMoneyLocal,
        nativeInstitutionalCustodyLocal: state.book.bank.sovereignHoldingsLocal,
      })
    ).toThrow(/identity/);
    const first = runCycle(state, 1);
    expect(() => runCycle({ book: first.book, sectors: first.sectors }, 1)).toThrow(
      /already processed/
    );
  });

  it("recognizes sovereign restructuring losses and recaps the restricted bank from depositors", () => {
    const state = openingBook();
    const custody = 1_367_570_307_000;
    const result = runCycle(state, 1, { nativeInstitutionalCustodyLocal: custody });
    expect(result.summary.sovereignWriteDownLocal).toBeCloseTo(1_566_000_000_000 - custody, 3);
    expect(result.book.bank.sovereignHoldingsLocal).toBe(custody);
    expect(result.book.bank.income.sovereignWriteDownLastTurnLocal).toBeCloseTo(
      1_566_000_000_000 - custody,
      3
    );
    expect(result.summary.privateRecapitalizationLocal ?? 0).toBeGreaterThan(0);
    expect(result.book.bank.equityLocal).toBeLessThan(
      state.book.bank.equityLocal -
        198_000_000_000 +
        (result.summary.privateRecapitalizationLocal ?? 0)
    );
    expect(result.book.bank.capitalStanding).toBe("adequate");
    expect(result.book.bank.householdBankEquityLocal ?? 0).toBeCloseTo(
      result.summary.privateRecapitalizationLocal ?? 0,
      3
    );
    expect(result.book.bank.originationsLastTurnLocal.businessLocal).toBe(0);
    balanceCheck(result.book);
  });

  it("books coupon income, principal receipts and purchases without counting maturity as a loss", () => {
    const opening = openingBook();
    const coupon = 1_304_000_000;
    const base = runCycle(opening, 1);
    const withCoupon = runCycle(opening, 1, { nativeSovereignCouponReceiptsLocal: coupon });
    expect(withCoupon.summary.sovereignCouponIncomeLocal).toBeCloseTo(coupon, 3);
    expect(withCoupon.summary.sovereignWriteDownLocal).toBe(0);
    expect(withCoupon.book.bank.income.sovereignCouponIncomeLastTurnLocal).toBeCloseTo(coupon, 3);
    expect(withCoupon.book.bank.equityLocal - base.book.bank.equityLocal).toBeCloseTo(coupon, 3);
    expect(withCoupon.book.bank.reservesLocal - base.book.bank.reservesLocal).toBeCloseTo(
      coupon,
      3
    );
    expect(withCoupon.book.bank.sovereignHoldingsLocal).toBe(
      opening.book.bank.sovereignHoldingsLocal
    );
    balanceCheck(withCoupon.book);

    const principal = 200_000_000_000;
    const afterMaturity = opening.book.bank.sovereignHoldingsLocal - principal;
    const withPrincipal = runCycle(opening, 1, {
      nativeInstitutionalCustodyLocal: afterMaturity,
      nativeSovereignPrincipalReceiptsLocal: principal,
    });
    expect(withPrincipal.summary.sovereignPrincipalReceiptsLocal).toBeCloseTo(principal, 3);
    expect(withPrincipal.summary.sovereignWriteDownLocal).toBe(0);
    expect(withPrincipal.book.bank.sovereignHoldingsLocal).toBe(afterMaturity);
    expect(withPrincipal.book.bank.equityLocal).toBeCloseTo(base.book.bank.equityLocal, 3);
    expect(withPrincipal.book.bank.reservesLocal).toBeCloseTo(
      base.book.bank.reservesLocal + principal,
      3
    );
    balanceCheck(withPrincipal.book);

    const purchase = 9_000_000_000;
    const withPurchase = runCycle(opening, 1, {
      nativeInstitutionalCustodyLocal: opening.book.bank.sovereignHoldingsLocal + purchase,
    });
    expect(withPurchase.summary.sovereignPurchasesLocal).toBeCloseTo(purchase, 3);
    expect(withPurchase.summary.sovereignWriteDownLocal).toBe(0);
    expect(withPurchase.book.bank.sovereignHoldingsLocal).toBe(
      opening.book.bank.sovereignHoldingsLocal + purchase
    );
    expect(withPurchase.book.bank.reservesLocal).toBeCloseTo(
      base.book.bank.reservesLocal - purchase,
      3
    );
    expect(withPurchase.book.bank.equityLocal).toBeCloseTo(base.book.bank.equityLocal, 3);
    balanceCheck(withPurchase.book);
  });

  it("carries missed payments into arrears and cures them only after collection", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors).map((sector) => ({
      ...sector,
      depositsLocal: 0,
      regions: sector.regions.map((row) => ({ ...row, depositsLocal: 0 })),
    }));
    book.bank.reservesLocal = 0;
    book.bank.businessDepositsLocal = 0;
    book.bank.equityLocal =
      book.bank.householdLoansLocal +
      book.bank.businessLoansLocal +
      book.bank.sovereignHoldingsLocal -
      book.bank.householdDepositsLocal -
      book.bank.centralBankBorrowingLocal;
    book.lastObservedExternalBroadMoneyLocal =
      book.bank.currencyInCirculationLocal +
      book.bank.householdDepositsLocal +
      book.bank.businessDepositsLocal;
    balanceCheck(book);
    const turn1 = runCycle({ book, sectors }, 1);
    const delinquent = turn1.sectors.find(
      (row) => row.arrearsPrincipalLocal + row.arrearsInterestLocal > 0
    );
    expect(delinquent).toBeDefined();
    expect(delinquent!.loanStatus).toBe("delinquent");
    expect(delinquent!.arrearsTurns).toBe(1);
    balanceCheck(turn1.book);

    const state2Book = structuredClone(turn1.book);
    const state2Sectors = structuredClone(turn1.sectors);
    const target2 = state2Sectors.find((row) => row.sectorType === delinquent!.sectorType)!;
    const arrears = target2.arrearsPrincipalLocal + target2.arrearsInterestLocal;
    const scheduled =
      target2.loansLocal / TERENA_BACKGROUND_RULES.businessTermTurns +
      (target2.loansLocal * (target2.loanRatePercent / 100)) / TERENA_BACKGROUND_RULES.turnsPerYear;
    const topUp =
      arrears +
      scheduled +
      target2.annualLabourIncomeLocal / TERENA_BACKGROUND_RULES.turnsPerYear +
      target2.wageArrearsLocal +
      3_000_000_000;
    target2.depositsLocal += topUp;
    target2.regions = target2.regions.map((row, index) =>
      index === 0 ? { ...row, depositsLocal: row.depositsLocal + topUp } : row
    );
    state2Book.bank.businessDepositsLocal += topUp;
    state2Book.bank.reservesLocal += topUp;
    state2Book.lastObservedExternalBroadMoneyLocal += topUp;
    balanceCheck(state2Book);
    const turn2 = runCycle({ book: state2Book, sectors: state2Sectors }, 2);
    const after2 = turn2.sectors.find((row) => row.sectorType === target2.sectorType)!;
    expect(after2.arrearsPrincipalLocal + after2.arrearsInterestLocal).toBeLessThan(0.01);
    expect(after2.arrearsTurns).toBe(0);
    expect(after2.loanStatus).toBe("performing");
    expect(after2.loansLocal).toBeLessThan(delinquent!.loansLocal);
    balanceCheck(turn2.book);
  });

  it("conserves broad money when tax exceeds available deposits", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors);
    const hhScale = 3_000_000_000 / book.bank.householdDepositsLocal;
    const bizScale = 346_000_000 / book.bank.businessDepositsLocal;
    book.bank.householdDepositsLocal *= hhScale;
    book.households.depositsLocal *= hhScale;
    book.households.loansLocal *= hhScale;
    book.households.byRegion = book.households.byRegion.map((row) => ({
      ...row,
      depositsLocal: row.depositsLocal * hhScale,
      loansLocal: row.loansLocal * hhScale,
    }));
    book.bank.householdLoansLocal *= hhScale;
    book.bank.businessDepositsLocal *= bizScale;
    book.bank.businessLoansLocal *= bizScale;
    for (const sector of sectors) {
      sector.depositsLocal *= bizScale;
      sector.loansLocal *= bizScale;
      sector.regions = sector.regions.map((row) => ({
        ...row,
        depositsLocal: row.depositsLocal * bizScale,
        loansLocal: row.loansLocal * bizScale,
      }));
    }
    book.bank.reservesLocal = 0;
    const assets =
      book.bank.householdLoansLocal +
      book.bank.businessLoansLocal +
      book.bank.sovereignHoldingsLocal;
    book.bank.equityLocal =
      assets - book.bank.householdDepositsLocal - book.bank.businessDepositsLocal;
    balanceCheck(book);
    const depositsBefore = book.bank.householdDepositsLocal + book.bank.businessDepositsLocal;
    const currencyBefore = book.bank.currencyInCirculationLocal;
    book.lastObservedExternalBroadMoneyLocal = currencyBefore + depositsBefore;
    const tax = 10_000_000_000;
    const result = runCycle({ book, sectors }, 1, { nativeTaxLocal: tax });
    expect(result.book.bank.householdDepositsLocal).toBe(0);
    expect(result.book.bank.businessDepositsLocal).toBe(0);
    expect(result.book.households.unpaidTaxesLocal).toBeGreaterThan(0);
    expect(result.book.bank.currencyInCirculationLocal).toBeCloseTo(
      currencyBefore - (tax - depositsBefore),
      3
    );
    expect(result.nextExternalBroadMoneyLocal).toBeCloseTo(
      currencyBefore + depositsBefore - tax,
      3
    );
    expect(result.nextExternalBroadMoneyLocal).toBeCloseTo(
      result.book.bank.currencyInCirculationLocal +
        result.book.bank.householdDepositsLocal +
        result.book.bank.businessDepositsLocal -
        (result.book.bank.unresolvedNativeDrainLocal ?? 0),
      3
    );
    balanceCheck(result.book);
  });

  it("balances when an unmodelled native drain exceeds a sector tax share", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors);
    const tax = 5_000_000_000;
    const result = runCycle({ book, sectors }, 1, {
      nativeTaxLocal: tax,
      nativePrimarySpentLocal: 4_000_000_000,
      observedDeltaLocal: -3_600_000_000_000,
    });
    expect(result.book.bank.householdDepositsLocal).toBeLessThan(
      opening.book.bank.householdDepositsLocal
    );
    expect(result.book.bank.businessDepositsLocal).toBeLessThan(
      opening.book.bank.businessDepositsLocal
    );
    for (const sector of result.sectors) {
      expect(sector.depositsLocal).toBeGreaterThanOrEqual(0);
      expect(sector.unpaidTaxLocal).toBeGreaterThanOrEqual(0);
      expect(sector.taxesLastTurnLocal).toBeGreaterThanOrEqual(0);
    }
    expect(result.book.households.unpaidTaxesLocal).toBeGreaterThan(0);
    expect(result.sectors.reduce((sum, sector) => sum + sector.unpaidTaxLocal, 0)).toBeGreaterThan(
      0
    );
    expect(result.book.bank.reservesLocal).toBeGreaterThanOrEqual(0);
    expect(result.book.bank.unresolvedNativeDrainLocal ?? 0).toBeGreaterThan(0);
    balanceCheck(result.book);
  });

  it("transmits policy rates gradually to lending, deposit returns, borrowing and consumption", () => {
    const baseState = openingBook();
    const tightState = openingBook();
    const base = runCycle(baseState, 1, { policyRatePercent: 4.5 });
    const tight = runCycle(tightState, 1, { policyRatePercent: 8.5 });
    const baseRate =
      base.sectors.reduce((sum, row) => sum + row.loanRatePercent, 0) / base.sectors.length;
    const tightRate =
      tight.sectors.reduce((sum, row) => sum + row.loanRatePercent, 0) / tight.sectors.length;
    expect(tightRate).toBeGreaterThan(baseRate);
    expect(tightRate).toBeLessThan(baseRate + 4);
    expect(tight.book.bank.rates.householdRatePercent).toBeGreaterThan(
      base.book.bank.rates.householdRatePercent
    );
    expect(tight.book.bank.rates.householdRatePercent).toBeLessThan(
      tight.book.bank.rates.targetHouseholdRatePercent
    );
    expect(tight.book.bank.rates.depositRatePercent).toBeGreaterThan(
      base.book.bank.rates.depositRatePercent
    );
    expect(tight.summary.businessOriginationLocal).toBeLessThan(
      base.summary.businessOriginationLocal
    );
    expect(tight.summary.householdOriginationLocal).toBeLessThan(
      base.summary.householdOriginationLocal
    );
    expect(tight.summary.consumptionLocal).toBeLessThan(base.summary.consumptionLocal);
    const tightInvestment = tight.sectors.reduce(
      (sum, row) => sum + row.investmentLastTurnLocal,
      0
    );
    const baseInvestment = base.sectors.reduce((sum, row) => sum + row.investmentLastTurnLocal, 0);
    expect(tightInvestment).toBeLessThan(baseInvestment);
  });

  it("records default, write-off, layoffs and insolvency when sectors cannot service debt", () => {
    const opening = openingBook();
    const depletedDeposits = 166_000_000_000;
    const openingSectorDeposits = opening.sectors.reduce((sum, row) => sum + row.depositsLocal, 0);
    const scale = depletedDeposits / openingSectorDeposits;
    const distressedBook: TerenaBackgroundBookDoc = structuredClone(opening.book);
    const distressedSectors: TerenaBackgroundSectorDoc[] = structuredClone(opening.sectors).map(
      (sector) => ({
        ...sector,
        depositsLocal: sector.depositsLocal * scale,
        regions: sector.regions.map((region) => ({
          ...region,
          depositsLocal: region.depositsLocal * scale,
        })),
      })
    );
    distressedBook.bank.reservesLocal -= 180_000_000_000;
    distressedBook.bank.businessDepositsLocal = depletedDeposits;
    distressedBook.lastObservedExternalBroadMoneyLocal =
      distressedBook.bank.currencyInCirculationLocal +
      distressedBook.bank.householdDepositsLocal +
      distressedBook.bank.businessDepositsLocal;
    balanceCheck(distressedBook);
    let state = { book: distressedBook, sectors: distressedSectors };
    let last = runCycle(state, 1);
    state = { book: last.book, sectors: last.sectors };
    balanceCheck(last.book);
    let defaults = 0;
    let writeOffs = 0;
    let forgiveness = 0;
    let restructurings = 0;
    let exits = 0;
    for (let turn = 2; turn <= 20; turn += 1) {
      last = runCycle(state, turn);
      state = { book: last.book, sectors: last.sectors };
      balanceCheck(last.book);
      defaults += last.summary.defaultedSectors.length;
      writeOffs += last.summary.writeOffsLocal;
      forgiveness += last.summary.legalForgivenessLocal ?? 0;
      restructurings += last.summary.restructuringsLocal ?? 0;
      exits += last.summary.businessExitsLocal ?? 0;
      if (defaults > 0 && forgiveness > 0 && last.summary.capitalStanding === "insolvent") break;
    }
    expect(defaults).toBeGreaterThan(0);
    expect(writeOffs).toBeGreaterThan(0);
    expect(forgiveness).toBeGreaterThan(0);
    expect(restructurings).toBeGreaterThan(0);
    expect(exits).toBeGreaterThan(0);
    const distressed = state.sectors.filter(
      (row) =>
        row.realizedLossesLocal > 0 &&
        ((row.writtenOffClaimsLocal ?? 0) > 0 || (row.legalForgivenessLocal ?? 0) > 0)
    );
    expect(distressed.length).toBeGreaterThan(0);
    for (const sector of distressed) {
      expect(sector.loansLocal).toBeGreaterThanOrEqual(0);
      expect(sector.employees).toBeLessThan(sector.openingEmployees);
      expect(
        (sector.performingLoansLocal ?? 0) +
          (sector.delinquentLoansLocal ?? 0) +
          (sector.impairedLoansLocal ?? 0) +
          (sector.recoveringLoansLocal ?? 0)
      ).toBeCloseTo(sector.loansLocal, 2);
    }
    expect(last.summary.capitalStanding).toBe("insolvent");
    expect(last.book.bank.equityLocal).toBeLessThan(0);
    expect(last.book.bank.originationsLastTurnLocal).toEqual({
      businessLocal: 0,
      householdLocal: 0,
    });
    expect(last.book.bank.liquidity.capitalRatio).toBeLessThan(
      TERENA_BACKGROUND_RULES.minimumCapitalRatio
    );
  });

  it("reconciles B2B intermediate flows, gross output and value added", () => {
    const state = openingBook();
    const tax = 1_101_600_000_000 / 48;
    const primary = 1_114_560_000_000 / 48;
    const result = runCycle(state, 1, { nativeTaxLocal: tax, nativePrimarySpentLocal: primary });
    let intermediateSales = 0;
    let intermediateConsumption = 0;
    let finalSales = 0;
    let grossValueAdded = 0;
    for (const sector of result.sectors) {
      const sales =
        sector.consumptionSalesLastTurnLocal +
        sector.procurementSalesLastTurnLocal +
        sector.investmentSalesLastTurnLocal;
      const grossOutput = sales + (sector.intermediateSalesLastTurnLocal ?? 0);
      expect(sector.finalSalesLastTurnLocal).toBeCloseTo(sales, 6);
      expect(sector.grossOutputLastTurnLocal).toBeCloseTo(grossOutput, 6);
      expect(sector.grossValueAddedLastTurnLocal).toBeCloseTo(
        grossOutput - (sector.intermediateConsumptionLastTurnLocal ?? 0),
        6
      );
      expect(sector.intermediateConsumptionLastTurnLocal ?? 0).toBeGreaterThan(0);
      expect(sector.intermediateSalesLastTurnLocal ?? 0).toBeGreaterThan(0);
      intermediateSales += sector.intermediateSalesLastTurnLocal ?? 0;
      intermediateConsumption += sector.intermediateConsumptionLastTurnLocal ?? 0;
      finalSales += sales;
      grossValueAdded += sector.grossValueAddedLastTurnLocal ?? 0;
    }
    expect(intermediateSales).toBeCloseTo(intermediateConsumption, 4);
    expect(grossValueAdded).toBeCloseTo(finalSales, 4);
    expect(result.summary.intermediateSalesLocal ?? 0).toBeCloseTo(intermediateSales, 4);
    expect(result.summary.intermediateConsumptionLocal ?? 0).toBeCloseTo(
      intermediateConsumption,
      4
    );
    expect(result.summary.grossOutputLocal ?? 0).toBeGreaterThan(finalSales);
    expect(result.summary.grossValueAddedLocal ?? 0).toBeCloseTo(finalSales, 4);
    balanceCheck(result.book);
  });

  it("counts discretionary fiscal spending as business procurement", () => {
    const state = openingBook();
    const tax = 1_101_600_000_000 / 48;
    const primary = 1_114_560_000_000 / 48;
    const discretionary = 5_000_000_000;
    const base = runCycle(state, 1, {
      nativeTaxLocal: tax,
      nativePrimarySpentLocal: primary,
    });
    const withDiscretionary = runCycle(state, 1, {
      nativeTaxLocal: tax,
      nativePrimarySpentLocal: primary,
      nativeDiscretionarySpendingLocal: discretionary,
    });
    expect(withDiscretionary.summary.discretionarySpendingLocal).toBeCloseTo(discretionary, 4);
    expect(withDiscretionary.summary.businessProcurementLocal).toBeCloseTo(
      base.summary.businessProcurementLocal + discretionary,
      4
    );
    expect(withDiscretionary.summary.householdBenefitsLocal).toBeCloseTo(
      base.summary.householdBenefitsLocal,
      4
    );
    expect(withDiscretionary.book.bank.businessDepositsLocal).toBeGreaterThan(
      base.book.bank.businessDepositsLocal
    );
    balanceCheck(withDiscretionary.book);
  });

  it("recovers written-off claims separately from new credit and bank income", () => {
    const opening = openingBook();
    const base = runCycle(opening, 1);
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors);
    const target = sectors.find((row) => row.sectorType === "manufacturing")!;
    target.writtenOffClaimsLocal = 50_000_000_000;
    target.recoveriesCumulativeLocal = 0;
    const result = runCycle({ book, sectors }, 1);
    const after = result.sectors.find((row) => row.sectorType === "manufacturing")!;
    const recovery = result.summary.recoveriesLocal ?? 0;
    expect(recovery).toBeGreaterThan(0);
    expect(after.recoveriesLastTurnLocal ?? 0).toBeCloseTo(recovery, 4);
    expect(after.recoveriesCumulativeLocal ?? 0).toBeCloseTo(recovery, 4);
    expect(after.writtenOffClaimsLocal ?? 0).toBeCloseTo(50_000_000_000 - recovery, 4);
    expect(result.book.bank.recoveryIncomeLastTurnLocal ?? 0).toBeCloseTo(recovery, 4);
    const equityGain = result.book.bank.equityLocal - base.book.bank.equityLocal;
    expect(equityGain).toBeGreaterThanOrEqual(recovery - 1);
    expect(equityGain).toBeLessThan(recovery + 5_000_000);
    expect(
      result.book.households.depositsLocal +
        result.sectors.reduce((sum, row) => sum + row.depositsLocal, 0) -
        (base.book.households.depositsLocal +
          base.sectors.reduce((sum, row) => sum + row.depositsLocal, 0))
    ).toBeLessThan(0);
    balanceCheck(result.book);
  });

  it("restores exited capacity through new entry only when credit is renewed", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors);
    const target = sectors.find((row) => row.sectorType === "manufacturing")!;
    const removedCapacity = target.annualCapacityLocal * 0.05;
    target.annualCapacityLocal -= removedCapacity;
    target.exitedCapacityLocal = removedCapacity;
    const result = runCycle({ book, sectors }, 1);
    const after = result.sectors.find((row) => row.sectorType === "manufacturing")!;
    expect(result.summary.businessEntriesLocal ?? 0).toBeGreaterThan(0);
    expect(after.businessEntriesLastTurnLocal ?? 0).toBeGreaterThan(0);
    expect(after.exitedCapacityLocal ?? 0).toBeLessThan(removedCapacity);
    expect(after.annualCapacityLocal).toBeGreaterThan(target.annualCapacityLocal);
    expect(after.originationsLastTurnLocal).toBeGreaterThan(0);
    balanceCheck(result.book);
  });

  it("originates renewed credit to a performing sector with no loans", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors);
    const target = sectors.find((row) => row.sectorType === "healthcare")!;
    const removedLoans = target.loansLocal;
    target.loansLocal = 0;
    target.performingLoansLocal = 0;
    target.delinquentLoansLocal = 0;
    target.impairedLoansLocal = 0;
    target.recoveringLoansLocal = 0;
    target.regions = target.regions.map((row) => ({ ...row, loansLocal: 0 }));
    book.bank.businessLoansLocal -= removedLoans;
    book.bank.equityLocal -= removedLoans;
    balanceCheck(book);
    const result = runCycle({ book, sectors }, 1);
    const after = result.sectors.find((row) => row.sectorType === "healthcare")!;
    expect(after.originationsLastTurnLocal).toBeGreaterThan(0);
    expect(after.loansLocal).toBeGreaterThan(0);
    expect(after.performingLoansLocal ?? 0).toBeCloseTo(after.loansLocal, 4);
    expect(after.loanStatus).toBe("performing");
    balanceCheck(result.book);
  });

  it("converts depositor equity for restricted banks and gates insolvent depositor recapitalization", () => {
    const opening = openingBook();
    const restrictedBook = structuredClone(opening.book);
    const restrictedSectors = structuredClone(opening.sectors);
    const equityDrop = restrictedBook.bank.equityLocal - 20_000_000_000;
    restrictedBook.bank.equityLocal -= equityDrop;
    restrictedBook.bank.centralBankBorrowingLocal += equityDrop;
    balanceCheck(restrictedBook);
    const recapitalized = runCycle({ book: restrictedBook, sectors: restrictedSectors }, 1);
    const recap = recapitalized.summary.privateRecapitalizationLocal ?? 0;
    expect(recap).toBeGreaterThan(0);
    expect(recapitalized.book.bank.privateRecapitalizationLastTurnLocal ?? 0).toBeCloseTo(recap, 4);
    expect(recapitalized.book.bank.householdBankEquityLocal ?? 0).toBeCloseTo(recap, 4);
    expect(
      recapitalized.book.bank.paidInEquityLocal - opening.book.bank.paidInEquityLocal
    ).toBeCloseTo(recap, 4);
    const preRecapDeposits = recapitalized.book.households.depositsLocal + recap;
    expect(recap).toBeLessThanOrEqual(
      preRecapDeposits * TERENA_BACKGROUND_RULES.privateRecapitalizationSharePerTurn + 1
    );
    expect(recapitalized.book.bank.capitalStanding).not.toBe("insolvent");
    balanceCheck(recapitalized.book);

    const insolventBook = structuredClone(opening.book);
    const insolventSectors = structuredClone(opening.sectors);
    const insolventDrop = insolventBook.bank.equityLocal + 1_000_000_000;
    insolventBook.bank.equityLocal -= insolventDrop;
    insolventBook.bank.centralBankBorrowingLocal += insolventDrop;
    balanceCheck(insolventBook);
    const noRecap = runCycle({ book: insolventBook, sectors: insolventSectors }, 1);
    expect(noRecap.summary.privateRecapitalizationLocal ?? 0).toBe(0);
    expect(noRecap.book.bank.capitalStanding).toBe("insolvent");
    expect(noRecap.book.bank.originationsLastTurnLocal).toEqual({
      businessLocal: 0,
      householdLocal: 0,
    });
    balanceCheck(noRecap.book);

    const unauthorized = runCycle(
      { book: structuredClone(insolventBook), sectors: structuredClone(insolventSectors) },
      1,
      { insolventDepositorRecapitalizationAuthorized: false }
    );
    expect(unauthorized.summary.privateRecapitalizationLocal ?? 0).toBe(0);
    expect(unauthorized.book.bank.capitalStanding).toBe("insolvent");
    balanceCheck(unauthorized.book);

    const authorized = runCycle(
      { book: structuredClone(insolventBook), sectors: structuredClone(insolventSectors) },
      1,
      { insolventDepositorRecapitalizationAuthorized: true }
    );
    const authorizedRecap = authorized.summary.privateRecapitalizationLocal ?? 0;
    expect(authorizedRecap).toBeGreaterThan(0);
    expect(authorizedRecap).toBeLessThanOrEqual(
      (authorized.book.households.depositsLocal + authorizedRecap) *
        TERENA_BACKGROUND_RULES.insolventRecapitalizationSharePerTurn +
        1
    );
    expect(authorized.book.bank.equityLocal).toBeCloseTo(
      unauthorized.book.bank.equityLocal + authorizedRecap,
      3
    );
    expect(
      authorized.book.bank.paidInEquityLocal - unauthorized.book.bank.paidInEquityLocal
    ).toBeCloseTo(authorizedRecap, 3);
    expect(
      (authorized.book.bank.householdBankEquityLocal ?? 0) -
        (unauthorized.book.bank.householdBankEquityLocal ?? 0)
    ).toBeCloseTo(authorizedRecap, 3);
    expect(
      unauthorized.book.households.depositsLocal - authorized.book.households.depositsLocal
    ).toBeCloseTo(authorizedRecap, 1);
    expect(authorized.book.bank.businessLoansLocal).toBeCloseTo(
      unauthorized.book.bank.businessLoansLocal,
      3
    );
    expect(
      unauthorized.nextExternalBroadMoneyLocal - authorized.nextExternalBroadMoneyLocal
    ).toBeCloseTo(authorizedRecap, 1);
    balanceCheck(authorized.book);

    let recoveredState = { book: authorized.book, sectors: authorized.sectors };
    let recoveredOrigininated = 0;
    for (let turn = 2; turn <= 16; turn += 1) {
      const step = runCycle(recoveredState, turn, {
        insolventDepositorRecapitalizationAuthorized: true,
      });
      recoveredState = { book: step.book, sectors: step.sectors };
      balanceCheck(step.book);
      recoveredOrigininated += step.book.bank.originationsLastTurnLocal.businessLocal;
      if (
        step.book.bank.capitalStanding === "adequate" &&
        step.book.bank.originationsLastTurnLocal.businessLocal > 0
      )
        break;
    }
    expect(recoveredState.book.bank.equityLocal).toBeGreaterThan(0);
    expect(recoveredState.book.bank.capitalStanding).not.toBe("insolvent");
    expect(recoveredOrigininated).toBeGreaterThan(0);
  });

  it("aligns stale legacy regional cells to sector totals before processing", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors);
    const target = sectors.find((row) => row.sectorType === "agriculture")!;
    const removedLoans = target.loansLocal;
    target.loansLocal = 0;
    target.performingLoansLocal = 0;
    target.delinquentLoansLocal = 0;
    target.impairedLoansLocal = 0;
    target.recoveringLoansLocal = 0;
    target.loanStatus = "defaulted";
    target.regions = target.regions.map((row) => ({
      ...row,
      depositsLocal: row.depositsLocal * 0.5,
    }));
    book.bank.businessLoansLocal -= removedLoans;
    book.bank.equityLocal -= removedLoans;
    balanceCheck(book);
    const result = runCycle({ book, sectors }, 1);
    const after = result.sectors.find((row) => row.sectorType === "agriculture")!;
    const regionLoans = after.regions.reduce((sum, row) => sum + row.loansLocal, 0);
    const regionDeposits = after.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    expect(regionLoans).toBeCloseTo(after.loansLocal, 4);
    expect(regionDeposits).toBeCloseTo(after.depositsLocal, 4);
    expect(after.loansLocal).toBeLessThan(1_000_000_000);
    balanceCheck(result.book);
  });

  it("reconciles regional flows and conditions with every national total", () => {
    const state = openingBook();
    const tax = 1_101_600_000_000 / 48;
    const primary = 1_114_560_000_000 / 48;
    const result = runCycle(state, 1, { nativeTaxLocal: tax, nativePrimarySpentLocal: primary });
    const hhRegions = result.book.households.byRegion;
    expect(hhRegions.reduce((sum, row) => sum + row.depositsLocal, 0)).toBeCloseTo(
      result.book.households.depositsLocal,
      4
    );
    expect(hhRegions.reduce((sum, row) => sum + row.loansLocal, 0)).toBeCloseTo(
      result.book.households.loansLocal,
      4
    );
    expect(hhRegions.reduce((sum, row) => sum + (row.lastConsumptionLocal ?? 0), 0)).toBeCloseTo(
      result.summary.consumptionLocal,
      4
    );
    expect(hhRegions.reduce((sum, row) => sum + (row.lastPayrollLocal ?? 0), 0)).toBeCloseTo(
      result.summary.payrollPaidLocal,
      4
    );
    expect(hhRegions.reduce((sum, row) => sum + row.employed, 0)).toBe(
      result.book.households.employed
    );
    expect(hhRegions.every((row) => typeof row.conditionsIndex === "number")).toBe(true);
    expect(hhRegions.every((row) => row.depositsLocal >= 0 && row.loansLocal >= 0)).toBe(true);
    for (const sector of result.sectors) {
      expect(sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0)).toBeCloseTo(
        sector.depositsLocal,
        4
      );
      expect(sector.regions.reduce((sum, row) => sum + row.loansLocal, 0)).toBeCloseTo(
        sector.loansLocal,
        4
      );
      expect(
        sector.regions.reduce((sum, row) => sum + (row.payrollPaidLastTurnLocal ?? 0), 0)
      ).toBeCloseTo(sector.payrollLastTurnLocal, 4);
      expect(
        sector.regions.reduce((sum, row) => sum + (row.consumptionSalesLastTurnLocal ?? 0), 0)
      ).toBeCloseTo(sector.consumptionSalesLastTurnLocal, 4);
      expect(
        sector.regions.reduce((sum, row) => sum + (row.procurementSalesLastTurnLocal ?? 0), 0)
      ).toBeCloseTo(sector.procurementSalesLastTurnLocal, 4);
      expect(
        sector.regions.reduce((sum, row) => sum + (row.investmentSalesLastTurnLocal ?? 0), 0)
      ).toBeCloseTo(sector.investmentSalesLastTurnLocal, 4);
      expect(
        sector.regions.reduce((sum, row) => sum + (row.investmentFundedLastTurnLocal ?? 0), 0)
      ).toBeCloseTo(sector.investmentLastTurnLocal, 4);
      expect(
        sector.regions.reduce((sum, row) => sum + (row.originationsLastTurnLocal ?? 0), 0)
      ).toBeCloseTo(sector.originationsLastTurnLocal, 4);
      expect(sector.pricingPosture ?? 0).toBeGreaterThanOrEqual(
        -TERENA_BACKGROUND_RULES.managerMaxPricePosture
      );
      expect(sector.pricingPosture ?? 0).toBeLessThanOrEqual(
        TERENA_BACKGROUND_RULES.managerMaxPricePosture
      );
    }
    balanceCheck(result.book);
  });

  it("lets regional liquidity and conditions change local credit access", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    book.households.byRegion = book.households.byRegion.map((row, index) =>
      index === 0
        ? {
            ...row,
            depositsLocal: book.households.depositsLocal,
            loansLocal: row.loansLocal,
          }
        : { ...row, depositsLocal: 0 }
    );
    balanceCheck(book);
    const result = runCycle({ book, sectors: opening.sectors }, 1);
    const regions = result.book.households.byRegion;
    const rich = regions[0];
    const drained = regions[regions.length - 1];
    expect(rich.conditionsIndex!).toBeGreaterThan(drained.conditionsIndex!);
    expect(drained.conditionsIndex!).toBeLessThan(100);
    const perWorker = (row: (typeof regions)[number]) =>
      (row.originationsLastTurnLocal ?? 0) / Math.max(1, row.employed);
    expect(perWorker(rich)).toBeGreaterThan(perWorker(drained));
    expect(regions.reduce((sum, row) => sum + (row.originationsLastTurnLocal ?? 0), 0)).toBeCloseTo(
      result.summary.householdOriginationLocal,
      4
    );
    balanceCheck(result.book);
  });

  it("has sector managers cut staff and raise prices under liquidity stress", () => {
    const opening = openingBook();
    const book = structuredClone(opening.book);
    const sectors = structuredClone(opening.sectors);
    const target = sectors.find((row) => row.sectorType === "retail")!;
    const removed = target.depositsLocal;
    for (const row of target.regions) row.depositsLocal = 0;
    target.depositsLocal = 0;
    book.bank.businessDepositsLocal -= removed;
    book.bank.reservesLocal -= removed;
    book.lastObservedExternalBroadMoneyLocal =
      book.bank.currencyInCirculationLocal +
      book.bank.householdDepositsLocal +
      book.bank.businessDepositsLocal;
    balanceCheck(book);
    const beforeEmployees = target.employees;
    let state = { book, sectors };
    let after = target;
    for (let turn = 1; turn <= 8; turn += 1) {
      const result = runCycle(state, turn);
      state = { book: result.book, sectors: result.sectors };
      after = result.sectors.find((row) => row.sectorType === "retail")!;
      if (turn === 1) {
        expect(after.wageArrearsLocal).toBeGreaterThan(0);
        expect(after.employees).toBe(beforeEmployees);
      }
      if (after.employees < beforeEmployees && (after.pricingPosture ?? 0) > 0) break;
    }
    expect(after.employees).toBeLessThan(beforeEmployees);
    expect(after.pricingPosture ?? 0).toBeGreaterThan(0);
    expect(after.staffingStressStreak ?? 0).toBe(0);
    expect(after.capacityUtilizationLastTurn ?? 0).toBeGreaterThanOrEqual(0);
    expect(after.regions.reduce((sum, row) => sum + row.employees, 0)).toBe(after.employees);
    expect(after.annualLabourIncomeLocal).toBeCloseTo(
      after.regions.reduce((sum, row) => sum + row.annualLabourIncomeLocal, 0),
      3
    );
    balanceCheck(state.book);
  });

  it("runs 48 turns with reconciled regional books and active manager decisions", () => {
    let state = openingBook();
    const tax = 1_101_600_000_000 / 48;
    const primary = 1_114_560_000_000 / 48;
    const openingEmployees = new Map(state.sectors.map((row) => [row.sectorType, row.employees]));
    let turnsWithStaffChange = 0;
    let maxAbsPosture = 0;
    for (let turn = 1; turn <= 48; turn += 1) {
      const result = runCycle(state, turn, {
        nativeTaxLocal: tax,
        nativePrimarySpentLocal: primary,
      });
      state = { ...state, book: result.book, sectors: result.sectors };
      balanceCheck(state.book);
      const hhRegions = state.book.households.byRegion;
      expect(hhRegions.reduce((sum, row) => sum + row.depositsLocal, 0)).toBeCloseTo(
        state.book.households.depositsLocal,
        3
      );
      expect(hhRegions.reduce((sum, row) => sum + row.loansLocal, 0)).toBeCloseTo(
        state.book.households.loansLocal,
        3
      );
      expect(hhRegions.reduce((sum, row) => sum + row.employed, 0)).toBe(
        state.book.households.employed
      );
      expect(hhRegions.every((row) => Number.isFinite(row.conditionsIndex ?? 100))).toBe(true);
      for (const sector of state.sectors) {
        expect(sector.regions.reduce((sum, row) => sum + row.employees, 0)).toBe(sector.employees);
        expect(sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0)).toBeCloseTo(
          sector.depositsLocal,
          3
        );
        expect(sector.regions.reduce((sum, row) => sum + row.loansLocal, 0)).toBeCloseTo(
          sector.loansLocal,
          3
        );
        const posture = sector.pricingPosture ?? 0;
        expect(Number.isFinite(posture)).toBe(true);
        expect(Math.abs(posture)).toBeLessThanOrEqual(
          TERENA_BACKGROUND_RULES.managerMaxPricePosture + 1e-9
        );
        maxAbsPosture = Math.max(maxAbsPosture, Math.abs(posture));
      }
      if (state.sectors.some((row) => row.employees !== openingEmployees.get(row.sectorType))) {
        turnsWithStaffChange += 1;
      }
    }
    expect(turnsWithStaffChange).toBeGreaterThan(0);
    expect(maxAbsPosture).toBeLessThanOrEqual(TERENA_BACKGROUND_RULES.managerMaxPricePosture);
    expect(state.book.households.byRegion.some((row) => (row.conditionsIndex ?? 100) !== 100)).toBe(
      true
    );
  });
});
