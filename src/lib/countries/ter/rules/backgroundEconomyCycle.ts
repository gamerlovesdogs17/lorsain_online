import type {
  TerenaBackgroundBookDoc,
  TerenaBackgroundCycleSummary,
  TerenaBackgroundHouseholdRegion,
  TerenaBackgroundSectorDoc,
  TerenaBackgroundSectorRegion,
} from "@/lib/db/types/backgroundEconomy";
import snapshot from "../data/terena_provisional_economy_2028.json";
import {
  CAPITAL_GOODS_WEIGHTS,
  INTERMEDIATE_INPUT_MATRIX,
  INTERMEDIATE_INPUT_SHARE,
  RISK,
  TERENA_BACKGROUND_RULES,
  allocateFloat,
  allocateInteger,
  applySignedRegionFlow,
  clamp,
  normalizedWeights,
} from "./backgroundEconomyShared";

export interface TerenaBackgroundCycleInput {
  turn: number;
  book: TerenaBackgroundBookDoc;
  sectors: TerenaBackgroundSectorDoc[];
  policyRatePercent: number;
  nativeTaxLocal: number;
  nativePrimarySpentLocal: number;
  nativeDiscretionarySpendingLocal?: number;
  observedExternalBroadMoneyLocal: number;
  nativeInstitutionalCustodyLocal: number;
  nativeSovereignCouponReceiptsLocal?: number;
  nativeSovereignPrincipalReceiptsLocal?: number;
}

export interface TerenaBackgroundCycleResult {
  book: TerenaBackgroundBookDoc;
  sectors: TerenaBackgroundSectorDoc[];
  summary: TerenaBackgroundCycleSummary;
  nextExternalBroadMoneyLocal: number;
}

function checkFiniteNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0)
    throw new Error(`Background economy ${name} must be finite and nonnegative`);
}

function regionConditionsWeight(regionId: string, conditions: ReadonlyMap<string, number>): number {
  return clamp((conditions.get(regionId) ?? 100) / 100, 0.5, 1.5);
}

function reallocateSectorWorkforce(
  sector: TerenaBackgroundSectorDoc,
  nextEmployees: number,
  weightOf: (region: TerenaBackgroundSectorRegion) => number
): void {
  const regions = sector.regions;
  const totalEmployees = regions.reduce((sum, row) => sum + row.employees, 0);
  if (totalEmployees <= 0 || nextEmployees >= totalEmployees) {
    if (nextEmployees <= totalEmployees) return;
    const weights = normalizedWeights(
      regions.map((row) => (row.employees > 0 ? row.employees : 1) * Math.max(0.05, weightOf(row)))
    );
    const allocated = allocateInteger(nextEmployees, weights);
    const averageWage =
      sector.employees > 0 ? sector.annualLabourIncomeLocal / sector.employees : 0;
    let labourSum = 0;
    for (let index = 0; index < regions.length; index += 1) {
      const region = regions[index];
      const before = region.employees;
      const after = allocated[index];
      region.annualLabourIncomeLocal =
        before > 0 ? region.annualLabourIncomeLocal * (after / before) : averageWage * after;
      region.employees = after;
      labourSum += region.annualLabourIncomeLocal;
    }
    sector.employees = allocated.reduce((sum, value) => sum + value, 0);
    sector.annualLabourIncomeLocal = labourSum;
    return;
  }
  const weights = normalizedWeights(
    regions.map((row) => (row.employees > 0 ? row.employees : 1) * Math.max(0.05, weightOf(row)))
  );
  const allocated = allocateInteger(nextEmployees, weights);
  const averageWage = sector.employees > 0 ? sector.annualLabourIncomeLocal / sector.employees : 0;
  let labourSum = 0;
  for (let index = 0; index < regions.length; index += 1) {
    const region = regions[index];
    const before = region.employees;
    const after = allocated[index];
    region.annualLabourIncomeLocal =
      before > 0 ? region.annualLabourIncomeLocal * (after / before) : averageWage * after;
    region.employees = after;
    labourSum += region.annualLabourIncomeLocal;
  }
  sector.employees = allocated.reduce((sum, value) => sum + value, 0);
  sector.annualLabourIncomeLocal = labourSum;
}

function ensureSectorCreditFields(sector: TerenaBackgroundSectorDoc): void {
  const share = INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25;
  if (!Number.isFinite(sector.annualGrossOutputLocal) || !sector.annualGrossOutputLocal) {
    const gross = sector.annualValueAddedLocal / Math.max(0.1, 1 - share);
    sector.annualGrossOutputLocal = gross;
    sector.annualIntermediateConsumptionLocal = gross * share;
  }
  const legacyDefaulted = sector.loanStatus === "defaulted";
  sector.performingLoansLocal ??= legacyDefaulted ? 0 : Math.max(0, sector.loansLocal);
  sector.delinquentLoansLocal ??= 0;
  sector.impairedLoansLocal ??= legacyDefaulted ? Math.max(0, sector.loansLocal) : 0;
  sector.recoveringLoansLocal ??= 0;
  if (legacyDefaulted && (sector.loansLocal ?? 0) <= 0.01) {
    sector.performingLoansLocal = 0;
    sector.impairedLoansLocal = 0;
  }
  const cohortSum =
    (sector.performingLoansLocal ?? 0) +
    (sector.delinquentLoansLocal ?? 0) +
    (sector.impairedLoansLocal ?? 0) +
    (sector.recoveringLoansLocal ?? 0);
  const gap = (sector.loansLocal ?? 0) - cohortSum;
  if (Math.abs(gap) > 0.01) {
    sector.performingLoansLocal = Math.max(0, (sector.performingLoansLocal ?? 0) + gap);
  }
  if (legacyDefaulted && (sector.loansLocal ?? 0) > 0.01) sector.loanStatus = "impaired";
  sector.writtenOffClaimsLocal ??= 0;
  sector.legalForgivenessLocal ??= 0;
  sector.recoveriesCumulativeLocal ??= 0;
  sector.recoveryCleanTurns ??= 0;
  sector.pricePressureStreak ??= 0;
  sector.priceReliefStreak ??= 0;
  sector.staffingStressStreak ??= 0;
  sector.staffingBoomStreak ??= 0;
  sector.lastStaffingAction ??= null;
  sector.exitedCapacityLocal ??= 0;
}

export function applyTerenaBackgroundCycle(
  input: TerenaBackgroundCycleInput
): TerenaBackgroundCycleResult {
  const rules = TERENA_BACKGROUND_RULES;
  const { book, sectors, turn } = input;
  checkFiniteNonNegative("native tax", input.nativeTaxLocal);
  checkFiniteNonNegative("native primary spending", input.nativePrimarySpentLocal);
  checkFiniteNonNegative("policy rate", input.policyRatePercent);
  checkFiniteNonNegative("native institutional custody", input.nativeInstitutionalCustodyLocal);
  const discretionarySpending = input.nativeDiscretionarySpendingLocal ?? 0;
  checkFiniteNonNegative("native discretionary spending", discretionarySpending);
  const sovereignCouponReceipts = input.nativeSovereignCouponReceiptsLocal ?? 0;
  const sovereignPrincipalReceipts = input.nativeSovereignPrincipalReceiptsLocal ?? 0;
  checkFiniteNonNegative("sovereign coupon receipts", sovereignCouponReceipts);
  checkFiniteNonNegative("sovereign principal receipts", sovereignPrincipalReceipts);
  if (
    !Number.isFinite(input.observedExternalBroadMoneyLocal) ||
    input.observedExternalBroadMoneyLocal < 0
  )
    throw new Error("Observed external broad money is invalid");
  if (sectors.length === 0) throw new Error("Background business sector books are missing");
  if (book.lastProcessedTurn >= turn)
    throw new Error("Background economy turn was already processed");

  const bank = structuredClone(book.bank);
  const households = structuredClone(book.households);
  const nextSectors = structuredClone(sectors);
  const openingBank = book.bank;

  for (const row of households.byRegion) {
    const prior = book.households.byRegion.find((entry) => entry.regionId === row.regionId) ?? row;
    row.openingEmployed ??= prior.openingEmployed ?? row.employed;
    row.openingDepositsLocal ??= prior.openingDepositsLocal ?? row.depositsLocal;
    row.openingLoansLocal ??= prior.openingLoansLocal ?? row.loansLocal;
    row.lastPayrollLocal = 0;
    row.lastBenefitsLocal = 0;
    row.lastTaxesLocal = 0;
    row.lastConsumptionLocal = 0;
    row.lastDepositInterestLocal = 0;
    row.lastInterestPaidLocal = 0;
    row.lastPrincipalPaidLocal = 0;
    row.lastMixedIncomeLocal = 0;
    row.originationsLastTurnLocal = 0;
  }
  for (const sector of nextSectors) {
    ensureSectorCreditFields(sector);
    sector.restructuringLossLastTurnLocal = 0;
    sector.recoveriesLastTurnLocal = 0;
    sector.restructuringsLastTurnLocal = 0;
    sector.businessExitsLastTurnLocal = 0;
    sector.businessEntriesLastTurnLocal = 0;
    sector.mixedIncomePaidLastTurnLocal = 0;
    sector.unpaidInputsLocal = 0;
    sector.intermediateConsumptionLastTurnLocal = 0;
    sector.intermediateSalesLastTurnLocal = 0;
    for (const region of sector.regions) {
      region.payrollPaidLastTurnLocal = 0;
      region.consumptionSalesLastTurnLocal = 0;
      region.procurementSalesLastTurnLocal = 0;
      region.investmentSalesLastTurnLocal = 0;
      region.investmentFundedLastTurnLocal = 0;
      region.originationsLastTurnLocal = 0;
      region.intermediateSalesLastTurnLocal = 0;
    }
  }

  const depositsBefore = openingBank.householdDepositsLocal + openingBank.businessDepositsLocal;
  const assetsBefore =
    openingBank.reservesLocal +
    openingBank.householdLoansLocal +
    openingBank.businessLoansLocal -
    openingBank.loanLossAllowanceLocal +
    openingBank.sovereignHoldingsLocal;
  if (
    Math.abs(
      assetsBefore -
        (depositsBefore + openingBank.centralBankBorrowingLocal + openingBank.equityLocal)
    ) > Math.max(0.05, Math.abs(assetsBefore) * 1e-12)
  )
    throw new Error("Background bank opening identity does not balance");
  const sectorDepositsBefore = nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  const sectorLoansBefore = nextSectors.reduce((sum, row) => sum + row.loansLocal, 0);
  if (
    Math.abs(sectorDepositsBefore - openingBank.businessDepositsLocal) > 0.05 ||
    Math.abs(sectorLoansBefore - openingBank.businessLoansLocal) > 0.05
  )
    throw new Error("Background sector books do not reconcile with the bank");
  if (
    Math.abs(households.depositsLocal - openingBank.householdDepositsLocal) > 0.05 ||
    Math.abs(households.loansLocal - openingBank.householdLoansLocal) > 0.05
  )
    throw new Error("Household books do not reconcile with the bank");
  const regionTolerance = (total: number) => Math.max(0.05, Math.abs(total) * 1e-9);
  if (
    Math.abs(
      households.byRegion.reduce((sum, row) => sum + row.depositsLocal, 0) -
        households.depositsLocal
    ) > regionTolerance(households.depositsLocal) ||
    Math.abs(
      households.byRegion.reduce((sum, row) => sum + row.loansLocal, 0) - households.loansLocal
    ) > regionTolerance(households.loansLocal)
  )
    throw new Error("Household regional books do not reconcile with the household totals");
  for (const sector of nextSectors) {
    const regionDeposits = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    const regionLoans = sector.regions.reduce((sum, row) => sum + row.loansLocal, 0);
    if (
      Math.abs(regionDeposits - sector.depositsLocal) > regionTolerance(sector.depositsLocal) ||
      Math.abs(regionLoans - sector.loansLocal) > regionTolerance(sector.loansLocal)
    )
      throw new Error(`Background sector ${sector.sectorType} regions do not reconcile`);
  }

  const householdRegionById = new Map<string, TerenaBackgroundHouseholdRegion>(
    households.byRegion.map((row) => [row.regionId, row])
  );
  const priorConditions = new Map<string, number>(
    households.byRegion.map((row) => [row.regionId, row.conditionsIndex ?? 100])
  );
  const valueAddedTotal = nextSectors.reduce((sum, row) => sum + row.annualValueAddedLocal, 0);
  const totalCapacityLocal =
    nextSectors.reduce(
      (sum, row) => sum + (row.annualCapacityLocal ?? row.annualValueAddedLocal),
      0
    ) || valueAddedTotal;
  const demandWeights = normalizedWeights(
    nextSectors.map((sector) => {
      const priceFactor = Math.max(
        0.5,
        1 + rules.managerPriceSensitivity * (sector.pricingPosture ?? 0)
      );
      return (
        (0.5 * (sector.annualValueAddedLocal / valueAddedTotal) +
          0.5 *
            ((sector.annualCapacityLocal ?? sector.annualValueAddedLocal) / totalCapacityLocal)) *
        priceFactor
      );
    })
  );

  const policy = input.policyRatePercent;
  bank.rates.policyRatePercent = policy;
  bank.rates.targetHouseholdRatePercent = policy + rules.householdSpreadPp;
  bank.rates.targetDepositRatePercent = Math.max(0, policy - rules.depositSpreadPp);
  const priorHouseholdRate = bank.rates.householdRatePercent;
  bank.rates.householdRatePercent =
    priorHouseholdRate +
    rules.rateAdjustmentPerTurn * (bank.rates.targetHouseholdRatePercent - priorHouseholdRate);
  const priorDepositRate = bank.rates.depositRatePercent;
  bank.rates.depositRatePercent =
    priorDepositRate +
    rules.rateAdjustmentPerTurn * (bank.rates.targetDepositRatePercent - priorDepositRate);

  for (const sector of nextSectors) {
    const risk = RISK[sector.riskTier];
    const target = policy + rules.businessSpreadPp + risk.premiumPp;
    sector.loanRatePercent =
      sector.loanRatePercent + rules.rateAdjustmentPerTurn * (target - sector.loanRatePercent);
  }
  bank.creditLossesLastTurnLocal = { businessLocal: 0, householdLocal: 0 };
  bank.income.sovereignWriteDownLastTurnLocal = 0;
  bank.income.sovereignCouponIncomeLastTurnLocal = 0;
  bank.income.sovereignPurchasesLastTurnLocal = 0;
  bank.income.sovereignPrincipalReceiptsLastTurnLocal = 0;
  let sovereignWriteDown = 0;
  let sovereignPurchases = 0;
  if (sovereignCouponReceipts > 0) {
    bank.reservesLocal += sovereignCouponReceipts;
    bank.equityLocal += sovereignCouponReceipts;
    bank.income.sovereignCouponIncomeLastTurnLocal = sovereignCouponReceipts;
  }
  if (sovereignPrincipalReceipts > 0) {
    bank.reservesLocal += sovereignPrincipalReceipts;
    bank.income.sovereignPrincipalReceiptsLastTurnLocal = sovereignPrincipalReceipts;
  }
  const sovereignExpected = Math.max(0, bank.sovereignHoldingsLocal - sovereignPrincipalReceipts);
  const sovereignDelta = input.nativeInstitutionalCustodyLocal - sovereignExpected;
  const sovereignTolerance = Math.max(0.05, Math.abs(bank.sovereignHoldingsLocal) * 1e-12);
  if (sovereignDelta < -sovereignTolerance) {
    sovereignWriteDown = -sovereignDelta;
    bank.equityLocal -= sovereignWriteDown;
    bank.income.sovereignWriteDownLastTurnLocal = sovereignWriteDown;
  } else if (sovereignDelta > sovereignTolerance) {
    sovereignPurchases = sovereignDelta;
    bank.reservesLocal -= sovereignPurchases;
    bank.income.sovereignPurchasesLastTurnLocal = sovereignPurchases;
  }
  bank.sovereignHoldingsLocal = input.nativeInstitutionalCustodyLocal;

  const nativeDelta =
    input.observedExternalBroadMoneyLocal - book.lastObservedExternalBroadMoneyLocal;
  const businessTax = input.nativeTaxLocal * rules.businessTaxShare;
  const householdTax = input.nativeTaxLocal - businessTax;
  const householdBenefits = input.nativePrimarySpentLocal * rules.householdBenefitsShare;
  const businessProcurement =
    input.nativePrimarySpentLocal - householdBenefits + discretionarySpending;
  const depositShareHousehold =
    depositsBefore > 0 ? openingBank.householdDepositsLocal / depositsBefore : 0.9;
  const householdFixedNative = householdBenefits - householdTax;
  const businessFixedNative = businessProcurement - businessTax;
  const otherNative = nativeDelta - householdFixedNative - businessFixedNative;
  const householdOtherNative = otherNative * depositShareHousehold;
  const businessOtherNative = otherNative - householdOtherNative;

  const householdRegions = households.byRegion;
  const householdBalances = householdRegions.map((row) => row.depositsLocal);
  const employedWeights = normalizedWeights(householdRegions.map((row) => row.employed));
  const depositWeights = normalizedWeights(householdBalances.map((value) => Math.max(0, value)));
  const benefitWeights = normalizedWeights(
    householdRegions.map((_, index) => 0.5 * employedWeights[index] + 0.5 * depositWeights[index])
  );
  const wageWeights = normalizedWeights(householdRegions.map((row) => row.annualWageBillLocal));
  const householdTaxWeights = normalizedWeights(
    householdRegions.map((_, index) => 0.5 * wageWeights[index] + 0.5 * depositWeights[index])
  );
  const benefitAmounts = allocateFloat(householdBenefits, benefitWeights);
  for (let index = 0; index < householdRegions.length; index += 1) {
    householdRegions[index].lastBenefitsLocal = benefitAmounts[index];
    householdBalances[index] += benefitAmounts[index];
  }
  const householdTaxFlow = applySignedRegionFlow(
    householdBalances,
    -householdTax,
    householdTaxWeights
  );
  for (let index = 0; index < householdRegions.length; index += 1) {
    householdRegions[index].lastTaxesLocal = -Math.min(0, householdTaxFlow.applied[index]);
  }
  const householdOtherFlow = applySignedRegionFlow(
    householdBalances,
    householdOtherNative,
    normalizedWeights(householdBalances.map((value) => Math.max(0, value)))
  );
  const householdNativeShortfall = householdTaxFlow.shortfall + householdOtherFlow.shortfall;
  for (let index = 0; index < householdRegions.length; index += 1) {
    householdRegions[index].depositsLocal = Math.max(0, householdBalances[index]);
  }
  households.depositsLocal = householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0);
  households.unpaidTaxesLocal = Math.min(householdTax, householdNativeShortfall);
  households.lastTaxesLocal = householdTax - households.unpaidTaxesLocal;
  households.lastBenefitsLocal = householdBenefits;
  const householdTaxPaidBase = householdRegions.map((row) => Math.max(0, row.lastTaxesLocal ?? 0));
  const householdTaxPaidBaseTotal = householdTaxPaidBase.reduce((sum, value) => sum + value, 0);
  const householdTaxPaidTargets = allocateFloat(
    households.lastTaxesLocal,
    householdTaxPaidBaseTotal > 0 ? householdTaxPaidBase : householdRegions.map(() => 1)
  );
  for (let index = 0; index < householdRegions.length; index += 1) {
    householdRegions[index].lastTaxesLocal =
      householdTaxPaidBaseTotal > 0 ? householdTaxPaidTargets[index] : 0;
  }

  let businessNativeShortfall = 0;
  for (let sectorIndex = 0; sectorIndex < nextSectors.length; sectorIndex += 1) {
    const sector = nextSectors[sectorIndex];
    const procurementSale = businessProcurement * demandWeights[sectorIndex];
    const taxShare = businessTax * (sector.annualValueAddedLocal / valueAddedTotal);
    sector.consumptionSalesLastTurnLocal = 0;
    sector.procurementSalesLastTurnLocal = procurementSale;
    sector.investmentSalesLastTurnLocal = 0;
    sector.investmentLastTurnLocal = 0;
    sector.payrollLastTurnLocal = 0;
    sector.interestLastTurnLocal = 0;
    sector.principalLastTurnLocal = 0;
    sector.originationsLastTurnLocal = 0;
    sector.creditLossesLastTurnLocal = 0;
    const regions = sector.regions;
    const valueWeights = normalizedWeights(regions.map((row) => row.annualValueAddedLocal));
    const balances = regions.map((row) => row.depositsLocal);
    const procurementAmounts = allocateFloat(procurementSale, valueWeights);
    for (let index = 0; index < regions.length; index += 1) {
      balances[index] += procurementAmounts[index];
      regions[index].procurementSalesLastTurnLocal = procurementAmounts[index];
    }
    const taxFlow = applySignedRegionFlow(balances, -taxShare, valueWeights);
    const otherShare = businessOtherNative * (sector.annualValueAddedLocal / valueAddedTotal);
    const otherFlow = applySignedRegionFlow(balances, otherShare, valueWeights);
    const shortfall = taxFlow.shortfall + otherFlow.shortfall;
    for (let index = 0; index < regions.length; index += 1) {
      regions[index].depositsLocal = Math.max(0, balances[index]);
    }
    sector.depositsLocal = regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.unpaidTaxLocal = Math.min(taxShare, shortfall);
    sector.taxesLastTurnLocal = taxShare - sector.unpaidTaxLocal;
    businessNativeShortfall += shortfall;
  }
  const clampedNativeShortfall = householdNativeShortfall + businessNativeShortfall;
  if (clampedNativeShortfall > 0) {
    const currencyReduction = Math.min(bank.currencyInCirculationLocal, clampedNativeShortfall);
    bank.currencyInCirculationLocal -= currencyReduction;
    const unresolved = clampedNativeShortfall - currencyReduction;
    bank.unresolvedNativeDrainLocal = (bank.unresolvedNativeDrainLocal ?? 0) + unresolved;
  }
  bank.reservesLocal += nativeDelta + clampedNativeShortfall;
  let centralBankBorrowingDrawn = 0;
  if (bank.reservesLocal < 0) {
    centralBankBorrowingDrawn = -bank.reservesLocal;
    bank.reservesLocal = 0;
    bank.centralBankBorrowingLocal += centralBankBorrowingDrawn;
  }

  const inputPaidByBuyer = new Map<string, number>();
  for (const sector of nextSectors) {
    const share = INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25;
    const grossOutputAnnual =
      sector.annualGrossOutputLocal ?? sector.annualValueAddedLocal / Math.max(0.1, 1 - share);
    const activity = clamp(sector.capacityUtilizationLastTurn ?? 1, 0.4, 1.15);
    const planned = (grossOutputAnnual / rules.turnsPerYear) * share * activity;
    const available = Math.max(0, sector.depositsLocal);
    const paid = Math.min(planned, available);
    const weights = normalizedWeights(
      sector.regions.map((row) => Math.max(0, row.annualValueAddedLocal))
    );
    const balances = sector.regions.map((row) => row.depositsLocal);
    const flow = applySignedRegionFlow(balances, -paid, weights);
    let actual = 0;
    for (let index = 0; index < sector.regions.length; index += 1) {
      sector.regions[index].depositsLocal = Math.max(0, balances[index]);
      actual += -flow.applied[index];
    }
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.intermediateConsumptionLastTurnLocal = actual;
    sector.unpaidInputsLocal = Math.max(0, planned - actual);
    inputPaidByBuyer.set(sector.sectorType, actual);
  }
  for (const supplier of nextSectors) {
    let sales = 0;
    for (const buyer of nextSectors) {
      const row = INTERMEDIATE_INPUT_MATRIX[buyer.sectorType];
      const weight = row?.[supplier.sectorType] ?? 0;
      if (weight <= 0) continue;
      const rowTotal = Object.values(row ?? {}).reduce((sum, value) => sum + value, 0);
      if (rowTotal <= 0) continue;
      sales += (inputPaidByBuyer.get(buyer.sectorType) ?? 0) * (weight / rowTotal);
    }
    if (sales > 0) {
      const weights = normalizedWeights(
        supplier.regions.map((row) => Math.max(0, row.annualValueAddedLocal))
      );
      const amounts = allocateFloat(sales, weights);
      for (let index = 0; index < supplier.regions.length; index += 1) {
        supplier.regions[index].depositsLocal += amounts[index];
        supplier.regions[index].intermediateSalesLastTurnLocal = amounts[index];
      }
      supplier.depositsLocal = supplier.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    }
    supplier.intermediateSalesLastTurnLocal = sales;
  }

  let payrollPaidTotal = 0;
  let mixedIncomeTotal = 0;
  let operatingSurplusDistributed = 0;
  for (const sector of nextSectors) {
    const wageArrearsBefore = sector.wageArrearsLocal ?? 0;
    const labourDue = sector.annualLabourIncomeLocal / rules.turnsPerYear;
    const totalDue = labourDue + wageArrearsBefore;
    const paidTarget = Math.min(totalDue, sector.depositsLocal);
    const labourWeights = normalizedWeights(
      sector.regions.map((row) =>
        row.annualLabourIncomeLocal > 0 ? row.annualLabourIncomeLocal : row.employees
      )
    );
    const balances = sector.regions.map((row) => row.depositsLocal);
    const payrollFlow = applySignedRegionFlow(balances, -paidTarget, labourWeights);
    let paid = 0;
    for (let index = 0; index < sector.regions.length; index += 1) {
      const region = sector.regions[index];
      const amount = -payrollFlow.applied[index];
      region.depositsLocal = balances[index];
      region.payrollPaidLastTurnLocal = amount;
      paid += amount;
      const householdRegion = householdRegionById.get(region.regionId);
      if (householdRegion) {
        householdRegion.depositsLocal += amount;
        householdRegion.lastPayrollLocal = (householdRegion.lastPayrollLocal ?? 0) + amount;
      }
    }
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.payrollLastTurnLocal = paid;
    const arrearsPaid = Math.min(wageArrearsBefore, paid);
    const currentPaid = paid - arrearsPaid;
    sector.unpaidPayrollLocal = Math.max(0, labourDue - currentPaid);
    sector.wageArrearsLocal = wageArrearsBefore - arrearsPaid + sector.unpaidPayrollLocal;
    payrollPaidTotal += paid;
    const mixedDue =
      Math.max(0, sector.annualLabourIncomeLocal - sector.annualValueAddedLocal) /
      rules.turnsPerYear;
    mixedIncomeTotal += Math.min(currentPaid, mixedDue);
    const gosMonthly =
      Math.max(0, sector.annualValueAddedLocal - sector.annualLabourIncomeLocal) /
      rules.turnsPerYear;
    const activity = clamp(labourDue > 0 ? currentPaid / labourDue : 1, 0.35, 1.1);
    const payoutDue = gosMonthly * rules.operatingSurplusPayoutShare * activity;
    const cashGuard = Math.max(0, sector.depositsLocal - labourDue * 0.25);
    const paidOut = sector.wageArrearsLocal > 0 ? 0 : Math.min(payoutDue, cashGuard);
    if (paidOut > 0) {
      const balancesOut = sector.regions.map((row) => row.depositsLocal);
      const outFlow = applySignedRegionFlow(balancesOut, -paidOut, labourWeights);
      let actualOut = 0;
      for (let index = 0; index < sector.regions.length; index += 1) {
        const region = sector.regions[index];
        region.depositsLocal = Math.max(0, balancesOut[index]);
        const amount = -outFlow.applied[index];
        actualOut += amount;
        const householdRegion = householdRegionById.get(region.regionId);
        if (householdRegion) {
          householdRegion.depositsLocal += amount;
          householdRegion.lastMixedIncomeLocal =
            (householdRegion.lastMixedIncomeLocal ?? 0) + amount;
        }
      }
      sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
      sector.mixedIncomePaidLastTurnLocal = actualOut;
      operatingSurplusDistributed += actualOut;
    }
  }
  households.depositsLocal = householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0);

  const standardPolicy = snapshot.currency.policyRatePercent;
  const standardHouseholdRate = standardPolicy + rules.householdSpreadPp;
  const standardSectorRate = (sector: TerenaBackgroundSectorDoc) =>
    standardPolicy + rules.businessSpreadPp + RISK[sector.riskTier].premiumPp;
  const standardBusinessRate =
    nextSectors.reduce((sum, row) => sum + standardSectorRate(row), 0) / nextSectors.length;
  const consumptionRateAdjustment = Math.min(
    1.02,
    Math.max(
      0.85,
      1 -
        rules.householdConsumptionRateSensitivity *
          (bank.rates.householdRatePercent - standardHouseholdRate)
    )
  );
  const consumptionIncomeBase = Math.max(
    0,
    payrollPaidTotal + householdBenefits + operatingSurplusDistributed - households.lastTaxesLocal
  );
  const plannedConsumption =
    rules.householdConsumptionPropensity * consumptionRateAdjustment * consumptionIncomeBase;
  const regionalConsumptionCapacity = householdRegions.map((row) =>
    Math.max(
      0,
      (row.lastPayrollLocal ?? 0) +
        (row.lastMixedIncomeLocal ?? 0) +
        (row.lastBenefitsLocal ?? 0) -
        (row.lastTaxesLocal ?? 0)
    )
  );
  const regionalCapacityWeights = normalizedWeights(regionalConsumptionCapacity);
  const regionalConsumptionAmounts: number[] = [];
  let consumption = 0;
  for (let index = 0; index < householdRegions.length; index += 1) {
    const region = householdRegions[index];
    const planned = plannedConsumption * regionalCapacityWeights[index];
    const actual = Math.min(planned, Math.max(0, region.depositsLocal));
    region.depositsLocal -= actual;
    region.lastConsumptionLocal = actual;
    regionalConsumptionAmounts.push(actual);
    consumption += actual;
  }
  households.depositsLocal = householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0);
  households.lastConsumptionLocal = consumption;
  const consumptionShareByRegion = new Map<string, number>();
  if (consumption > 0) {
    for (let index = 0; index < householdRegions.length; index += 1) {
      consumptionShareByRegion.set(
        householdRegions[index].regionId,
        regionalConsumptionAmounts[index] / consumption
      );
    }
  } else {
    for (let index = 0; index < householdRegions.length; index += 1) {
      consumptionShareByRegion.set(
        householdRegions[index].regionId,
        employedWeights[index] ?? 1 / householdRegions.length
      );
    }
  }
  for (let sectorIndex = 0; sectorIndex < nextSectors.length; sectorIndex += 1) {
    const sector = nextSectors[sectorIndex];
    const sale = consumption * demandWeights[sectorIndex];
    const valueWeights = normalizedWeights(sector.regions.map((row) => row.annualValueAddedLocal));
    const saleWeights = normalizedWeights(
      sector.regions.map(
        (row, index) =>
          0.5 * valueWeights[index] + 0.5 * (consumptionShareByRegion.get(row.regionId) ?? 0)
      )
    );
    const amounts = allocateFloat(sale, saleWeights);
    for (let index = 0; index < sector.regions.length; index += 1) {
      sector.regions[index].depositsLocal += amounts[index];
      sector.regions[index].consumptionSalesLastTurnLocal = amounts[index];
    }
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.consumptionSalesLastTurnLocal = sale;
  }

  const householdScheduledInterest =
    (households.loansLocal * (bank.rates.householdRatePercent / 100)) / rules.turnsPerYear;
  const householdScheduledPrincipal = households.loansLocal / rules.householdTermTurns;
  let householdInterestPaid = 0;
  let householdPrincipalPaid = 0;
  let householdDefaulted = false;
  if (households.loanStatus !== "defaulted") {
    const loanWeights = normalizedWeights(householdRegions.map((row) => row.loansLocal));
    const interestDueTotal = householdScheduledInterest + households.arrearsInterestLocal;
    const principalDueTotal = Math.min(
      households.loansLocal,
      householdScheduledPrincipal + households.arrearsPrincipalLocal
    );
    let arrearsInterestLeft = 0;
    let arrearsPrincipalLeft = 0;
    for (let index = 0; index < householdRegions.length; index += 1) {
      const region = householdRegions[index];
      const interestDue = interestDueTotal * loanWeights[index];
      const principalDue = Math.min(region.loansLocal, principalDueTotal * loanWeights[index]);
      const interestPaid = Math.min(interestDue, Math.max(0, region.depositsLocal));
      region.depositsLocal -= interestPaid;
      const principalPaid = Math.min(principalDue, Math.max(0, region.depositsLocal));
      region.depositsLocal -= principalPaid;
      region.loansLocal = Math.max(0, region.loansLocal - principalPaid);
      region.lastInterestPaidLocal = interestPaid;
      region.lastPrincipalPaidLocal = principalPaid;
      householdInterestPaid += interestPaid;
      householdPrincipalPaid += principalPaid;
      arrearsInterestLeft += Math.max(0, interestDue - interestPaid);
      arrearsPrincipalLeft += Math.max(0, principalDue - principalPaid);
    }
    households.depositsLocal = householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0);
    households.loansLocal = householdRegions.reduce((sum, row) => sum + row.loansLocal, 0);
    households.arrearsInterestLocal = arrearsInterestLeft;
    households.arrearsPrincipalLocal = arrearsPrincipalLeft;
    if (households.arrearsInterestLocal + households.arrearsPrincipalLocal > 0.01) {
      households.arrearsTurnsLocal += 1;
      households.loanStatus = "delinquent";
    } else {
      households.arrearsTurnsLocal = 0;
      households.loanStatus = "performing";
    }
    if (households.arrearsTurnsLocal >= rules.defaultArrearsTurns && households.loansLocal > 0) {
      const loss = households.loansLocal;
      households.realizedLossesLocal += loss;
      households.loansLocal = 0;
      for (const row of householdRegions) row.loansLocal = 0;
      households.arrearsPrincipalLocal = 0;
      households.arrearsInterestLocal = 0;
      households.loanStatus = "defaulted";
      householdDefaulted = true;
      bank.creditLossesLastTurnLocal.householdLocal = loss;
    }
  } else {
    households.arrearsPrincipalLocal = 0;
    households.arrearsInterestLocal = 0;
  }
  households.lastInterestPaidLocal = householdInterestPaid;
  households.lastPrincipalPaidLocal = householdPrincipalPaid;

  let businessInterestPaid = 0;
  let businessPrincipalPaid = 0;
  let restructuringLossTotal = 0;
  let recoveriesTotal = 0;
  let legalForgivenessTotal = 0;
  let restructuringsTotal = 0;
  let businessExitsTotal = 0;
  const defaultedSectors: string[] = [];
  for (const sector of nextSectors) {
    if ((sector.impairedLoansLocal ?? 0) > 0.01) {
      const impaired = sector.impairedLoansLocal ?? 0;
      const forgiveness = impaired * rules.restructureForgivenessShare;
      const remaining = Math.max(0, impaired - forgiveness);
      sector.impairedLoansLocal = 0;
      sector.delinquentLoansLocal = 0;
      sector.recoveringLoansLocal = (sector.recoveringLoansLocal ?? 0) + remaining;
      const regionalLoanTotal = sector.regions.reduce((sum, row) => sum + row.loansLocal, 0) || 1;
      for (const region of sector.regions) {
        const cut = Math.min(
          region.loansLocal,
          forgiveness * (region.loansLocal / regionalLoanTotal)
        );
        region.loansLocal = Math.max(0, region.loansLocal - cut);
      }
      sector.loansLocal = sector.regions.reduce((sum, row) => sum + row.loansLocal, 0);
      sector.loanStatus = "recovering";
      sector.recoveryCleanTurns = 0;
      sector.legalForgivenessLocal = (sector.legalForgivenessLocal ?? 0) + forgiveness;
      sector.realizedLossesLocal += forgiveness;
      sector.restructuringLossLastTurnLocal =
        (sector.restructuringLossLastTurnLocal ?? 0) + forgiveness;
      sector.restructuringsLastTurnLocal = (sector.restructuringsLastTurnLocal ?? 0) + 1;
      sector.arrearsPrincipalLocal = 0;
      sector.arrearsInterestLocal = 0;
      sector.arrearsTurns = 0;
      restructuringLossTotal += forgiveness;
      legalForgivenessTotal += forgiveness;
      restructuringsTotal += 1;
    }
    const accrualLoans =
      (sector.performingLoansLocal ?? 0) +
      (sector.delinquentLoansLocal ?? 0) +
      (sector.recoveringLoansLocal ?? 0);
    if ((sector.loansLocal ?? 0) <= 0.01 && accrualLoans <= 0.01) {
      sector.loansLocal = 0;
      sector.performingLoansLocal = 0;
      sector.delinquentLoansLocal = 0;
      sector.impairedLoansLocal = 0;
      sector.recoveringLoansLocal = 0;
      sector.interestLastTurnLocal = 0;
      sector.principalLastTurnLocal = 0;
      sector.arrearsPrincipalLocal = 0;
      sector.arrearsInterestLocal = 0;
      sector.loanStatus = "performing";
      continue;
    }
    if ((sector.impairedLoansLocal ?? 0) > 0.01) {
      sector.interestLastTurnLocal = 0;
      sector.principalLastTurnLocal = 0;
      sector.loanStatus = "impaired";
      continue;
    }
    const scheduledInterest = (accrualLoans * (sector.loanRatePercent / 100)) / rules.turnsPerYear;
    const scheduledPrincipal = Math.min(accrualLoans, accrualLoans / rules.businessTermTurns);
    const loanWeights = normalizedWeights(sector.regions.map((row) => row.loansLocal));
    const interestDueTotal = scheduledInterest + sector.arrearsInterestLocal;
    const principalDueTotal = Math.min(
      accrualLoans,
      scheduledPrincipal + sector.arrearsPrincipalLocal
    );
    const sectorBalances = sector.regions.map((row) => row.depositsLocal);
    let sectorCash = sectorBalances.reduce((sum, value) => sum + value, 0);
    const scheduledInterestPaid = Math.min(interestDueTotal, Math.max(0, sectorCash));
    const interestFlow = applySignedRegionFlow(sectorBalances, -scheduledInterestPaid, loanWeights);
    const sectorInterestPaid = -interestFlow.applied.reduce((sum, value) => sum + value, 0);
    sectorCash -= sectorInterestPaid;
    const scheduledPrincipalPaid = Math.min(principalDueTotal, Math.max(0, sectorCash));
    const principalFlow = applySignedRegionFlow(
      sectorBalances,
      -scheduledPrincipalPaid,
      loanWeights
    );
    const sectorPrincipalPaid = -principalFlow.applied.reduce((sum, value) => sum + value, 0);
    const principalByRegion = allocateFloat(sectorPrincipalPaid, loanWeights);
    for (let index = 0; index < sector.regions.length; index += 1) {
      const region = sector.regions[index];
      region.depositsLocal = Math.max(0, sectorBalances[index]);
      region.loansLocal = Math.max(0, region.loansLocal - principalByRegion[index]);
    }
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    const principalRatio = accrualLoans > 0 ? sectorPrincipalPaid / accrualLoans : 0;
    sector.performingLoansLocal = (sector.performingLoansLocal ?? 0) * (1 - principalRatio);
    sector.delinquentLoansLocal = (sector.delinquentLoansLocal ?? 0) * (1 - principalRatio);
    sector.recoveringLoansLocal = (sector.recoveringLoansLocal ?? 0) * (1 - principalRatio);
    const impairedBalance = sector.impairedLoansLocal ?? 0;
    sector.loansLocal =
      (sector.performingLoansLocal ?? 0) +
      (sector.delinquentLoansLocal ?? 0) +
      (sector.recoveringLoansLocal ?? 0) +
      impairedBalance;
    sector.interestLastTurnLocal = sectorInterestPaid;
    sector.principalLastTurnLocal = sectorPrincipalPaid;
    businessInterestPaid += sectorInterestPaid;
    businessPrincipalPaid += sectorPrincipalPaid;
    sector.arrearsInterestLocal = Math.max(0, interestDueTotal - sectorInterestPaid);
    sector.arrearsPrincipalLocal = Math.max(0, principalDueTotal - sectorPrincipalPaid);
    const hasArrears = sector.arrearsInterestLocal + sector.arrearsPrincipalLocal > 0.01;
    if (hasArrears) {
      sector.arrearsTurns += 1;
      sector.delinquentLoansLocal =
        (sector.delinquentLoansLocal ?? 0) +
        (sector.performingLoansLocal ?? 0) +
        (sector.recoveringLoansLocal ?? 0);
      sector.performingLoansLocal = 0;
      sector.recoveringLoansLocal = 0;
      sector.recoveryCleanTurns = 0;
      sector.loanStatus = "delinquent";
      if (sector.arrearsTurns >= rules.defaultArrearsTurns && sector.delinquentLoansLocal > 0.01) {
        const impairedAmount = sector.delinquentLoansLocal;
        sector.delinquentLoansLocal = 0;
        const writeOff = impairedAmount * rules.impairmentLossShare;
        sector.impairedLoansLocal = Math.max(0, impairedAmount - writeOff);
        const loanTotalBefore = sector.regions.reduce((sum, row) => sum + row.loansLocal, 0) || 1;
        let written = 0;
        for (const region of sector.regions) {
          const cut = Math.min(region.loansLocal, writeOff * (region.loansLocal / loanTotalBefore));
          region.loansLocal = Math.max(0, region.loansLocal - cut);
          written += cut;
        }
        sector.loansLocal =
          (sector.impairedLoansLocal ?? 0) +
          (sector.performingLoansLocal ?? 0) +
          (sector.delinquentLoansLocal ?? 0) +
          (sector.recoveringLoansLocal ?? 0);
        sector.writtenOffClaimsLocal = (sector.writtenOffClaimsLocal ?? 0) + written;
        sector.realizedLossesLocal += written;
        sector.creditLossesLastTurnLocal += written;
        bank.creditLossesLastTurnLocal.businessLocal += written;
        sector.loanStatus = "impaired";
        sector.recoveryCleanTurns = 0;
        defaultedSectors.push(sector.sectorType);
        const exit = sector.annualCapacityLocal * rules.businessExitCapacityShare;
        sector.annualCapacityLocal = Math.max(
          sector.annualValueAddedLocal * 0.1,
          sector.annualCapacityLocal - exit
        );
        sector.exitedCapacityLocal = (sector.exitedCapacityLocal ?? 0) + exit;
        sector.businessExitsLastTurnLocal = exit;
        businessExitsTotal += exit;
        const layoffs = Math.floor(sector.employees * rules.defaultLayoffShare);
        if (layoffs > 0) {
          reallocateSectorWorkforce(
            sector,
            Math.max(0, sector.employees - layoffs),
            (region) => 2 - regionConditionsWeight(region.regionId, priorConditions)
          );
        }
        sector.arrearsPrincipalLocal = 0;
        sector.arrearsInterestLocal = 0;
        sector.arrearsTurns = 0;
      }
    } else {
      sector.arrearsTurns = 0;
      if ((sector.recoveringLoansLocal ?? 0) > 0.01) {
        sector.loanStatus = "recovering";
        sector.recoveryCleanTurns = (sector.recoveryCleanTurns ?? 0) + 1;
        if (sector.recoveryCleanTurns >= rules.recoveryGraduationTurns) {
          sector.performingLoansLocal =
            (sector.performingLoansLocal ?? 0) + (sector.recoveringLoansLocal ?? 0);
          sector.recoveringLoansLocal = 0;
          sector.recoveryCleanTurns = 0;
          sector.loanStatus = "performing";
        }
      } else if ((sector.delinquentLoansLocal ?? 0) > 0.01) {
        sector.performingLoansLocal =
          (sector.performingLoansLocal ?? 0) + (sector.delinquentLoansLocal ?? 0);
        sector.delinquentLoansLocal = 0;
        sector.loanStatus = "performing";
      } else {
        sector.loanStatus = "performing";
      }
    }
    const writtenOffClaims = sector.writtenOffClaimsLocal ?? 0;
    if (writtenOffClaims > 0.01 && sector.depositsLocal > 0) {
      const recovery = Math.min(
        writtenOffClaims * rules.recoverySharePerTurn,
        sector.depositsLocal * 0.1
      );
      if (recovery > 0.001) {
        const weights = normalizedWeights(
          sector.regions.map((row) => Math.max(0, row.annualValueAddedLocal))
        );
        const balancesRecover = sector.regions.map((row) => row.depositsLocal);
        const recoveryFlow = applySignedRegionFlow(balancesRecover, -recovery, weights);
        let actual = 0;
        for (let index = 0; index < sector.regions.length; index += 1) {
          sector.regions[index].depositsLocal = Math.max(0, balancesRecover[index]);
          actual += -recoveryFlow.applied[index];
        }
        sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
        sector.writtenOffClaimsLocal = Math.max(0, writtenOffClaims - actual);
        sector.recoveriesLastTurnLocal = actual;
        sector.recoveriesCumulativeLocal = (sector.recoveriesCumulativeLocal ?? 0) + actual;
        recoveriesTotal += actual;
      }
    }
  }
  bank.equityLocal += recoveriesTotal;
  bank.recoveryIncomeLastTurnLocal = recoveriesTotal;
  bank.restructuringLossLastTurnLocal = restructuringLossTotal;

  bank.householdLoansLocal = households.loansLocal;
  bank.businessLoansLocal = nextSectors.reduce((sum, row) => sum + row.loansLocal, 0);
  bank.householdDepositsLocal = households.depositsLocal;
  bank.businessDepositsLocal = nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  bank.principalRepaidLastTurnLocal = {
    businessLocal: businessPrincipalPaid,
    householdLocal: householdPrincipalPaid,
  };

  const realizedThisTurn =
    bank.creditLossesLastTurnLocal.businessLocal + bank.creditLossesLastTurnLocal.householdLocal;
  const allowanceUsed = Math.min(bank.loanLossAllowanceLocal, realizedThisTurn);
  bank.loanLossAllowanceLocal -= allowanceUsed;
  let equity = bank.equityLocal;
  equity -= realizedThisTurn - allowanceUsed;
  equity -= restructuringLossTotal;

  let performingLoans = households.loanStatus === "delinquent" ? 0 : households.loansLocal;
  const householdDelinquentLoans =
    households.loanStatus === "delinquent" ? households.loansLocal : 0;
  let delinquentLoans = householdDelinquentLoans;
  let recoveringLoans = 0;
  let impairedLoans = 0;
  for (const sector of nextSectors) {
    performingLoans += sector.performingLoansLocal ?? 0;
    delinquentLoans += sector.delinquentLoansLocal ?? 0;
    recoveringLoans += sector.recoveringLoansLocal ?? 0;
    impairedLoans += sector.impairedLoansLocal ?? 0;
  }
  performingLoans = Math.max(0, performingLoans);
  const targetAllowance =
    performingLoans * rules.provisionPerformingRate +
    delinquentLoans * rules.provisionDelinquentRate +
    recoveringLoans * rules.provisionRecoveringRate +
    impairedLoans * rules.provisionImpairedRate;
  const provisions =
    Math.max(0, targetAllowance - bank.loanLossAllowanceLocal) * rules.provisionBuildPerTurn;
  bank.loanLossAllowanceLocal += provisions;
  equity -= provisions;

  const householdDepositBase = households.depositsLocal;
  const businessDepositBase = nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  const householdDepositInterest =
    (householdDepositBase * (bank.rates.depositRatePercent / 100)) / rules.turnsPerYear;
  const businessDepositInterest =
    (businessDepositBase * (bank.rates.depositRatePercent / 100)) / rules.turnsPerYear;
  const householdDepositInterestAmounts = allocateFloat(
    householdDepositInterest,
    householdRegions.map((row) => Math.max(0, row.depositsLocal))
  );
  for (let index = 0; index < householdRegions.length; index += 1) {
    householdRegions[index].depositsLocal += householdDepositInterestAmounts[index];
    householdRegions[index].lastDepositInterestLocal = householdDepositInterestAmounts[index];
  }
  households.depositsLocal = householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0);
  households.lastDepositInterestLocal = householdDepositInterest;
  const businessRegionCells: Array<{
    sector: TerenaBackgroundSectorDoc;
    region: TerenaBackgroundSectorRegion;
  }> = [];
  for (const sector of nextSectors) {
    for (const region of sector.regions) businessRegionCells.push({ sector, region });
  }
  const businessDepositInterestAmounts = allocateFloat(
    businessDepositInterest,
    businessRegionCells.map(({ region }) => Math.max(0, region.depositsLocal))
  );
  for (let index = 0; index < businessRegionCells.length; index += 1) {
    businessRegionCells[index].region.depositsLocal += businessDepositInterestAmounts[index];
  }
  for (const sector of nextSectors) {
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
  }
  const depositInterestExpenseTotal = householdDepositInterest + businessDepositInterest;
  equity += householdInterestPaid + businessInterestPaid;
  equity -= depositInterestExpenseTotal;
  bank.income.interestIncomeLastTurnLocal = householdInterestPaid + businessInterestPaid;
  bank.income.interestExpenseLastTurnLocal = depositInterestExpenseTotal;
  bank.income.provisionsLastTurnLocal = provisions;
  bank.income.realizedLossesLastTurnLocal = realizedThisTurn;
  bank.income.netIncomeLastTurnLocal =
    householdInterestPaid +
    businessInterestPaid -
    depositInterestExpenseTotal -
    provisions -
    (realizedThisTurn - allowanceUsed) -
    restructuringLossTotal +
    recoveriesTotal -
    sovereignWriteDown +
    sovereignCouponReceipts;
  bank.income.centralBankBorrowingLastTurnLocal = centralBankBorrowingDrawn;
  if (centralBankBorrowingDrawn > 0) {
    const penalty =
      (centralBankBorrowingDrawn * ((policy + rules.centralBankPenaltySpreadPp) / 100)) /
      rules.turnsPerYear;
    const borrowingInterest = Math.min(penalty, bank.reservesLocal);
    bank.reservesLocal -= borrowingInterest;
    equity -= borrowingInterest;
    bank.income.interestExpenseLastTurnLocal += borrowingInterest;
    bank.income.netIncomeLastTurnLocal -= borrowingInterest;
  }

  households.lastWageIncomeLocal = payrollPaidTotal;
  households.lastMixedIncomeLocal = mixedIncomeTotal + operatingSurplusDistributed;
  households.lastSavingsLocal =
    payrollPaidTotal +
    mixedIncomeTotal +
    operatingSurplusDistributed +
    householdDepositInterest +
    householdBenefits -
    consumption -
    householdTax -
    householdInterestPaid;

  const regionConditions = new Map<string, number>(priorConditions);
  for (const row of householdRegions) {
    const openingEmployed = Math.max(1, row.openingEmployed ?? row.employed);
    const employmentIndex = clamp((100 * row.employed) / openingEmployed, 40, 130);
    const openingDepositsPerWorker =
      (row.openingDepositsLocal ?? row.depositsLocal) / openingEmployed;
    const currentDepositsPerWorker = row.depositsLocal / Math.max(1, row.employed);
    const savingsIndex =
      openingDepositsPerWorker > 0
        ? clamp((100 * currentDepositsPerWorker) / openingDepositsPerWorker, 40, 150)
        : 100;
    row.conditionsIndex = Math.round((0.75 * employmentIndex + 0.25 * savingsIndex) * 100) / 100;
    regionConditions.set(row.regionId, row.conditionsIndex);
  }

  const totalDepositsAfterOps =
    households.depositsLocal + nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  const liquidityHeadroom = bank.reservesLocal / rules.minimumReserveRatio - totalDepositsAfterOps;
  let riskWeightedAssets =
    bank.householdLoansLocal * rules.householdRiskWeight +
    nextSectors.reduce((sum, row) => sum + row.loansLocal * row.riskWeight, 0);
  const healthy = equity > 0 && liquidityHeadroom > 0;
  const liquidityOriginationCap = Math.max(0, liquidityHeadroom);

  let businessOrigination = 0;
  let householdOrigination = 0;
  if (healthy) {
    const averageBusinessRate =
      nextSectors.reduce((sum, row) => sum + row.loanRatePercent, 0) / nextSectors.length;
    const businessMultiplier = Math.min(
      1.15,
      Math.max(
        0.35,
        1 - rules.originationRateSensitivity * (averageBusinessRate - standardBusinessRate)
      )
    );
    const businessTargets = nextSectors.map((sector) => {
      if (sector.loanStatus === "impaired" || (sector.impairedLoansLocal ?? 0) > 0.01) return 0;
      const riskFactor = sector.loanStatus === "recovering" ? 0.6 : 1;
      const accrualLoans =
        (sector.performingLoansLocal ?? 0) +
        (sector.delinquentLoansLocal ?? 0) +
        (sector.recoveringLoansLocal ?? 0);
      const principalDue = accrualLoans / rules.businessTermTurns;
      const shortfall = Math.max(
        0,
        Math.max(sector.unpaidPayrollLocal, sector.wageArrearsLocal ?? 0) +
          sector.unpaidTaxLocal +
          sector.arrearsPrincipalLocal +
          (sector.unpaidInputsLocal ?? 0) * 0.5
      );
      const monthlyInvestment = sector.annualInvestmentLocal / rules.turnsPerYear;
      const baseLoans = Math.max(sector.loansLocal, sector.annualValueAddedLocal * 0.02);
      const cap = baseLoans * rules.businessOriginationCapRate * businessMultiplier;
      if (sector.loansLocal <= 0.01) {
        return Math.max(
          0,
          Math.min(baseLoans * rules.newEntrantOriginationShare, monthlyInvestment * 0.5) *
            businessMultiplier
        );
      }
      return Math.max(
        0,
        Math.min(cap, (principalDue + shortfall + monthlyInvestment) * businessMultiplier) *
          riskFactor
      );
    });
    const businessWanted = businessTargets.reduce((sum, value) => sum + value, 0);
    const capitalHeadroomForBusiness = equity / rules.minimumCapitalRatio - riskWeightedAssets;
    const maxBusinessByCapital =
      capitalHeadroomForBusiness > 0
        ? Math.min(
            ...nextSectors
              .filter((_, index) => businessTargets[index] > 0)
              .map((row) => capitalHeadroomForBusiness / row.riskWeight),
            Number.POSITIVE_INFINITY
          )
        : 0;
    const businessScale =
      businessWanted > 0
        ? Math.min(
            1,
            Number.isFinite(maxBusinessByCapital) ? maxBusinessByCapital / businessWanted : 1,
            liquidityOriginationCap / businessWanted
          )
        : 0;
    for (let index = 0; index < nextSectors.length; index += 1) {
      const sector = nextSectors[index];
      const amount = businessTargets[index] * businessScale;
      if (amount <= 0) continue;
      const regionWeights = normalizedWeights(
        sector.regions.map(
          (region) =>
            (region.annualValueAddedLocal > 0 ? region.annualValueAddedLocal : region.employees) *
            regionConditionsWeight(region.regionId, regionConditions)
        )
      );
      const amounts = allocateFloat(amount, regionWeights);
      for (let regionIndex = 0; regionIndex < sector.regions.length; regionIndex += 1) {
        const region = sector.regions[regionIndex];
        region.loansLocal += amounts[regionIndex];
        region.depositsLocal += amounts[regionIndex];
        region.originationsLastTurnLocal = amounts[regionIndex];
      }
      sector.loansLocal = sector.regions.reduce((sum, row) => sum + row.loansLocal, 0);
      sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
      sector.originationsLastTurnLocal = amount;
      sector.performingLoansLocal = (sector.performingLoansLocal ?? 0) + amount;
      if (sector.loansLocal > 0 && sector.loanStatus === "performing") {
        sector.loanStatus = "performing";
      }
      businessOrigination += amount;
      riskWeightedAssets += amount * sector.riskWeight;
    }
    for (const sector of nextSectors) {
      const exited = sector.exitedCapacityLocal ?? 0;
      if (exited <= 0.01) continue;
      if (sector.loanStatus === "impaired" || (sector.impairedLoansLocal ?? 0) > 0.01) continue;
      if (sector.originationsLastTurnLocal <= 0.001) continue;
      const referenceCapacity = Math.max(sector.annualValueAddedLocal, 1);
      const maxRestore = Math.max(0, referenceCapacity - sector.annualCapacityLocal);
      if (maxRestore <= 0.01) continue;
      const restore = Math.min(
        exited,
        maxRestore,
        referenceCapacity * rules.businessEntryCapacitySharePerTurn * 0.5
      );
      if (restore <= 0.001) continue;
      sector.annualCapacityLocal += restore;
      sector.exitedCapacityLocal = Math.max(0, exited - restore);
      sector.businessEntriesLastTurnLocal = restore;
      const hires = Math.floor((restore / referenceCapacity) * sector.openingEmployees * 0.5);
      if (hires > 0) {
        reallocateSectorWorkforce(sector, sector.employees + hires, (region) =>
          regionConditionsWeight(region.regionId, regionConditions)
        );
      }
    }

    const householdMultiplier = Math.min(
      1.15,
      Math.max(
        0.35,
        1 -
          rules.originationRateSensitivity *
            (bank.rates.householdRatePercent - standardHouseholdRate)
      )
    );
    const capitalHeadroomForHousehold = equity / rules.minimumCapitalRatio - riskWeightedAssets;
    const liquidityRemaining = Math.max(0, liquidityOriginationCap - businessOrigination);
    if (
      households.loanStatus !== "defaulted" &&
      households.loansLocal > 0 &&
      capitalHeadroomForHousehold > 0
    ) {
      const principalDue = households.loansLocal / rules.householdTermTurns;
      const wanted = Math.min(
        households.loansLocal * rules.householdOriginationCapRate * householdMultiplier,
        principalDue * householdMultiplier
      );
      householdOrigination = Math.min(
        wanted,
        liquidityRemaining,
        capitalHeadroomForHousehold / rules.householdRiskWeight
      );
      const regionWeights = normalizedWeights(
        householdRegions.map(
          (region) =>
            (region.employed > 0 ? region.employed : 1) *
            regionConditionsWeight(region.regionId, regionConditions)
        )
      );
      const amounts = allocateFloat(householdOrigination, regionWeights);
      for (let index = 0; index < householdRegions.length; index += 1) {
        householdRegions[index].loansLocal += amounts[index];
        householdRegions[index].depositsLocal += amounts[index];
        householdRegions[index].originationsLastTurnLocal = amounts[index];
      }
      households.loansLocal = householdRegions.reduce((sum, row) => sum + row.loansLocal, 0);
      households.depositsLocal = householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0);
    }
    bank.householdLoansLocal = households.loansLocal;
    bank.businessLoansLocal = nextSectors.reduce((sum, row) => sum + row.loansLocal, 0);
    bank.householdDepositsLocal = households.depositsLocal;
    bank.businessDepositsLocal = nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  }
  households.originationsLastTurnLocal = householdOrigination;
  let privateRecap = 0;
  {
    const rwaNow =
      bank.householdLoansLocal * rules.householdRiskWeight +
      nextSectors.reduce((sum, row) => sum + row.loansLocal * row.riskWeight, 0);
    if (equity > 0 && rwaNow > 0 && equity / rwaNow < rules.minimumCapitalRatio) {
      const needed = rules.minimumCapitalRatio * rwaNow - equity;
      const cap = households.depositsLocal * rules.privateRecapitalizationSharePerTurn;
      let plannedRecap = Math.min(needed, Math.max(0, cap));
      if (plannedRecap > 0.001) {
        const weights = normalizedWeights(
          householdRegions.map((row) => Math.max(0, row.depositsLocal))
        );
        const amounts = allocateFloat(plannedRecap, weights);
        let actual = 0;
        for (let index = 0; index < householdRegions.length; index += 1) {
          const take = Math.min(amounts[index], householdRegions[index].depositsLocal);
          householdRegions[index].depositsLocal -= take;
          actual += take;
        }
        plannedRecap = actual;
        if (actual > 0.001) {
          privateRecap = actual;
          households.depositsLocal = householdRegions.reduce(
            (sum, row) => sum + row.depositsLocal,
            0
          );
          bank.householdDepositsLocal = households.depositsLocal;
          equity += actual;
          bank.paidInEquityLocal += actual;
          bank.householdBankEquityLocal = (bank.householdBankEquityLocal ?? 0) + actual;
          bank.privateRecapitalizationLastTurnLocal = actual;
        }
      }
    }
  }
  if (privateRecap <= 0) bank.privateRecapitalizationLastTurnLocal = 0;
  bank.income.cumulativeNetIncomeLocal = equity - bank.paidInEquityLocal;
  bank.equityLocal = equity;

  const capitalGoodsWeightTotal = Object.values(CAPITAL_GOODS_WEIGHTS).reduce(
    (sum, weight) => sum + weight,
    0
  );
  let investmentFundedTotal = 0;
  for (const sector of nextSectors) {
    const investmentMultiplier = Math.min(
      1.1,
      Math.max(
        0.4,
        1 - rules.investmentRateSensitivity * (sector.loanRatePercent - standardSectorRate(sector))
      )
    );
    const monthlyPayroll = sector.annualLabourIncomeLocal / rules.turnsPerYear;
    const priorUtilization = sector.capacityUtilizationLastTurn || 1;
    let managerFactor = 1;
    if (sector.wageArrearsLocal > 0 || sector.depositsLocal < monthlyPayroll * 0.5) {
      managerFactor = rules.managerInvestmentCut;
    } else if (
      sector.loanStatus === "performing" &&
      priorUtilization > rules.managerHireUtilization &&
      sector.depositsLocal > monthlyPayroll * 2
    ) {
      managerFactor = rules.managerInvestmentBoost;
    }
    const baseline = sector.annualInvestmentLocal / rules.turnsPerYear;
    const funded = Math.min(
      Math.max(0, baseline * investmentMultiplier * managerFactor),
      sector.depositsLocal
    );
    const balances = sector.regions.map((row) => row.depositsLocal);
    const fundingWeights = normalizedWeights(balances.map((value) => Math.max(0, value)));
    const fundingFlow = applySignedRegionFlow(balances, -funded, fundingWeights);
    let fundedActual = 0;
    for (let index = 0; index < sector.regions.length; index += 1) {
      sector.regions[index].depositsLocal = balances[index];
      sector.regions[index].investmentFundedLastTurnLocal = -fundingFlow.applied[index];
      fundedActual += -fundingFlow.applied[index];
    }
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.investmentLastTurnLocal = fundedActual;
    sector.investmentSalesLastTurnLocal = 0;
    investmentFundedTotal += fundedActual;
    sector.annualCapacityLocal = Math.max(
      sector.annualValueAddedLocal * 0.1,
      (sector.annualCapacityLocal ?? sector.annualValueAddedLocal) +
        (fundedActual - baseline) * rules.investmentCapacityYield
    );
  }
  for (const sector of nextSectors) {
    const weight = CAPITAL_GOODS_WEIGHTS[sector.sectorType] ?? 0;
    if (weight <= 0 || investmentFundedTotal <= 0) continue;
    const sale = investmentFundedTotal * (weight / capitalGoodsWeightTotal);
    const valueWeights = normalizedWeights(sector.regions.map((row) => row.annualValueAddedLocal));
    const amounts = allocateFloat(sale, valueWeights);
    for (let index = 0; index < sector.regions.length; index += 1) {
      sector.regions[index].depositsLocal += amounts[index];
      sector.regions[index].investmentSalesLastTurnLocal = amounts[index];
    }
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.investmentSalesLastTurnLocal = sale;
  }

  for (const sector of nextSectors) {
    const finalSales =
      sector.consumptionSalesLastTurnLocal +
      sector.procurementSalesLastTurnLocal +
      sector.investmentSalesLastTurnLocal;
    sector.finalSalesLastTurnLocal = finalSales;
    const grossOutput = finalSales + (sector.intermediateSalesLastTurnLocal ?? 0);
    sector.grossOutputLastTurnLocal = grossOutput;
    sector.revenueLastTurnLocal = finalSales;
    const intermediateConsumption = sector.intermediateConsumptionLastTurnLocal ?? 0;
    const grossValueAdded = grossOutput - intermediateConsumption;
    sector.grossValueAddedLastTurnLocal = grossValueAdded;
    sector.operatingSurplusLastTurnLocal = grossValueAdded - sector.payrollLastTurnLocal;
    sector.operatingExpensesLastTurnLocal =
      sector.payrollLastTurnLocal +
      intermediateConsumption +
      sector.taxesLastTurnLocal +
      sector.interestLastTurnLocal;
    sector.netCashFlowLastTurnLocal =
      grossOutput -
      sector.operatingExpensesLastTurnLocal -
      sector.principalLastTurnLocal -
      sector.investmentLastTurnLocal -
      (sector.mixedIncomePaidLastTurnLocal ?? 0);
    const share = INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25;
    const capacityForUtilization =
      (sector.annualCapacityLocal ?? sector.annualValueAddedLocal) /
      Math.max(0.1, 1 - share) /
      rules.turnsPerYear;
    const utilization = capacityForUtilization > 0 ? grossOutput / capacityForUtilization : 0;
    sector.capacityUtilizationLastTurn = utilization;
    const monthlyPayroll = sector.annualLabourIncomeLocal / rules.turnsPerYear;
    let posture = clamp(
      sector.pricingPosture ?? 0,
      -rules.managerMaxPricePosture,
      rules.managerMaxPricePosture
    );
    const priceStress = sector.wageArrearsLocal > 0 || utilization > rules.managerUtilizationHigh;
    const priceRelief =
      utilization < rules.managerUtilizationLow && sector.depositsLocal > monthlyPayroll;
    if (priceStress) {
      sector.pricePressureStreak = (sector.pricePressureStreak ?? 0) + 1;
      sector.priceReliefStreak = 0;
    } else if (priceRelief) {
      sector.priceReliefStreak = (sector.priceReliefStreak ?? 0) + 1;
      sector.pricePressureStreak = 0;
    } else {
      sector.pricePressureStreak = 0;
      sector.priceReliefStreak = 0;
    }
    const priceCooldownReady =
      sector.lastPriceActionTurn === undefined ||
      turn - sector.lastPriceActionTurn >= rules.managerActionCooldownTurns;
    if (priceCooldownReady && (sector.pricePressureStreak ?? 0) >= rules.managerPriceStreakTurns) {
      posture = Math.min(rules.managerMaxPricePosture, posture + rules.managerPriceStep);
      sector.pricePressureStreak = 0;
      sector.lastPriceActionTurn = turn;
    } else if (
      priceCooldownReady &&
      (sector.priceReliefStreak ?? 0) >= rules.managerPriceStreakTurns
    ) {
      posture = Math.max(-rules.managerMaxPricePosture, posture - rules.managerPriceStep);
      sector.priceReliefStreak = 0;
      sector.lastPriceActionTurn = turn;
    }
    sector.pricingPosture = posture;
    const staffStress = sector.wageArrearsLocal > 0 || sector.depositsLocal < monthlyPayroll * 0.5;
    const canHire =
      (sector.loanStatus === "performing" || sector.loanStatus === "recovering") &&
      utilization > rules.managerHireUtilization &&
      sector.depositsLocal > monthlyPayroll * 2;
    if (staffStress) {
      sector.staffingStressStreak = (sector.staffingStressStreak ?? 0) + 1;
      sector.staffingBoomStreak = 0;
    } else if (canHire) {
      sector.staffingBoomStreak = (sector.staffingBoomStreak ?? 0) + 1;
      sector.staffingStressStreak = 0;
    } else {
      sector.staffingStressStreak = 0;
      sector.staffingBoomStreak = 0;
    }
    const staffCooldownReady =
      sector.lastStaffingActionTurn === undefined ||
      turn - sector.lastStaffingActionTurn >= rules.managerActionCooldownTurns;
    if (sector.loanStatus !== "impaired" && sector.employees > 0 && staffCooldownReady) {
      const floorEmployees = Math.max(
        1,
        Math.floor(sector.openingEmployees * rules.managerMinimumEmploymentShare)
      );
      if ((sector.staffingStressStreak ?? 0) >= rules.managerStaffStreakTurns) {
        const layoffs = Math.max(1, Math.floor(sector.employees * rules.managerLayoffShare));
        const nextEmployees = Math.max(floorEmployees, sector.employees - layoffs);
        if (nextEmployees < sector.employees) {
          reallocateSectorWorkforce(
            sector,
            nextEmployees,
            (region) => 2 - regionConditionsWeight(region.regionId, regionConditions)
          );
          sector.lastStaffingActionTurn = turn;
          sector.lastStaffingAction = "layoff";
        }
        sector.staffingStressStreak = 0;
      } else if ((sector.staffingBoomStreak ?? 0) >= rules.managerStaffStreakTurns) {
        const hires = Math.max(1, Math.floor(sector.employees * rules.managerHireShare));
        reallocateSectorWorkforce(sector, sector.employees + hires, (region) =>
          regionConditionsWeight(region.regionId, regionConditions)
        );
        sector.lastStaffingActionTurn = turn;
        sector.lastStaffingAction = "hire";
        sector.staffingBoomStreak = 0;
      }
    }
    sector.lastProcessedTurn = turn;
  }

  const regionalBackground = new Map<string, { employed: number; annualWageBillLocal: number }>();
  for (const sector of nextSectors) {
    for (const region of sector.regions) {
      const current = regionalBackground.get(region.regionId) ?? {
        employed: 0,
        annualWageBillLocal: 0,
      };
      current.employed += region.employees;
      current.annualWageBillLocal += region.annualLabourIncomeLocal;
      regionalBackground.set(region.regionId, current);
    }
  }
  for (const row of householdRegions) {
    const aggregate = regionalBackground.get(row.regionId);
    row.employed = aggregate?.employed ?? 0;
    row.annualWageBillLocal = aggregate?.annualWageBillLocal ?? 0;
    const openingEmployed = Math.max(1, row.openingEmployed ?? row.employed);
    const employmentIndex = clamp((100 * row.employed) / openingEmployed, 40, 130);
    const openingDepositsPerWorker =
      (row.openingDepositsLocal ?? row.depositsLocal) / openingEmployed;
    const currentDepositsPerWorker = row.depositsLocal / Math.max(1, row.employed);
    const savingsIndex =
      openingDepositsPerWorker > 0
        ? clamp((100 * currentDepositsPerWorker) / openingDepositsPerWorker, 40, 150)
        : 100;
    row.conditionsIndex = Math.round((0.75 * employmentIndex + 0.25 * savingsIndex) * 100) / 100;
    regionConditions.set(row.regionId, row.conditionsIndex);
  }
  households.byRegion = householdRegions;
  households.employed = householdRegions.reduce((sum, row) => sum + row.employed, 0);
  households.annualWageBillLocal = householdRegions.reduce(
    (sum, row) => sum + row.annualWageBillLocal,
    0
  );
  for (const sector of nextSectors) {
    const valueWeights = normalizedWeights(
      sector.regions.map(
        (region) =>
          Math.max(0.0001, region.employees > 0 ? region.employees : region.annualValueAddedLocal) *
          clamp((regionConditions.get(region.regionId) ?? 100) / 100, 0.6, 1.4)
      )
    );
    const amounts = allocateFloat(sector.annualValueAddedLocal, valueWeights);
    for (let index = 0; index < sector.regions.length; index += 1) {
      sector.regions[index].annualValueAddedLocal = amounts[index];
    }
  }

  households.depositsLocal = householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0);
  households.loansLocal = householdRegions.reduce((sum, row) => sum + row.loansLocal, 0);
  for (const sector of nextSectors) {
    sector.depositsLocal = sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0);
    sector.loansLocal = sector.regions.reduce((sum, row) => sum + row.loansLocal, 0);
  }
  bank.householdDepositsLocal = households.depositsLocal;
  bank.householdLoansLocal = households.loansLocal;
  bank.businessDepositsLocal = nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  bank.businessLoansLocal = nextSectors.reduce((sum, row) => sum + row.loansLocal, 0);

  const riskWeightedAssetsEnd =
    bank.householdLoansLocal * rules.householdRiskWeight +
    nextSectors.reduce((sum, row) => sum + row.loansLocal * row.riskWeight, 0);
  const totalDepositsEnd = bank.householdDepositsLocal + bank.businessDepositsLocal;
  const assetsEnd =
    bank.reservesLocal +
    bank.householdLoansLocal +
    bank.businessLoansLocal -
    bank.loanLossAllowanceLocal +
    bank.sovereignHoldingsLocal;
  const claimsEnd = totalDepositsEnd + bank.centralBankBorrowingLocal + bank.equityLocal;
  if (Math.abs(assetsEnd - claimsEnd) > Math.max(0.05, Math.abs(assetsEnd) * 1e-12))
    throw new Error(
      `Background bank identity does not balance after turn ${turn}: assets ${assetsEnd} claims ${claimsEnd}`
    );
  if (bank.reservesLocal < -0.01) throw new Error("Background bank reserves cannot be negative");
  if (nextSectors.some((row) => row.depositsLocal < -0.01 || row.loansLocal < -0.01))
    throw new Error("Background sector balances cannot be negative");
  if (
    nextSectors.some((row) =>
      row.regions.some((region) => region.depositsLocal < -0.01 || region.loansLocal < -0.01)
    )
  )
    throw new Error("Background sector regional balances cannot be negative");
  if (households.depositsLocal < -0.01 || households.loansLocal < -0.01)
    throw new Error("Household balances cannot be negative");
  if (householdRegions.some((row) => row.depositsLocal < -0.01 || row.loansLocal < -0.01))
    throw new Error("Household regional balances cannot be negative");

  const nextExternalBroadMoneyLocal =
    bank.currencyInCirculationLocal +
    bank.householdDepositsLocal +
    bank.businessDepositsLocal -
    (bank.unresolvedNativeDrainLocal ?? 0);
  bank.lastObservedExternalBroadMoneyLocal = nextExternalBroadMoneyLocal;
  const reserveRatioEnd = totalDepositsEnd > 0 ? bank.reservesLocal / totalDepositsEnd : 0;
  const capitalRatioEnd = riskWeightedAssetsEnd > 0 ? bank.equityLocal / riskWeightedAssetsEnd : 0;
  bank.liquidity = {
    reserveRatio: reserveRatioEnd,
    minimumReserveRatio: rules.minimumReserveRatio,
    capitalRatio: capitalRatioEnd,
    minimumCapitalRatio: rules.minimumCapitalRatio,
    riskWeightedAssetsLocal: riskWeightedAssetsEnd,
    liquidityHeadroomLocal: bank.reservesLocal / rules.minimumReserveRatio - totalDepositsEnd,
    capitalHeadroomLocal: bank.equityLocal / rules.minimumCapitalRatio - riskWeightedAssetsEnd,
  };
  bank.capitalStanding =
    bank.equityLocal <= 0
      ? "insolvent"
      : capitalRatioEnd < rules.minimumCapitalRatio || reserveRatioEnd < rules.minimumReserveRatio
        ? "restricted"
        : "adequate";
  bank.originationsLastTurnLocal = {
    businessLocal: businessOrigination,
    householdLocal: householdOrigination,
  };

  const summary: TerenaBackgroundCycleSummary = {
    turn,
    policyRatePercent: policy,
    nativeTaxLocal: input.nativeTaxLocal,
    nativePrimarySpentLocal: input.nativePrimarySpentLocal,
    nativeDeltaLocal: nativeDelta,
    householdTaxLocal: householdTax,
    businessTaxLocal: businessTax,
    householdBenefitsLocal: householdBenefits,
    businessProcurementLocal: businessProcurement,
    payrollPaidLocal: payrollPaidTotal,
    mixedIncomeLocal: mixedIncomeTotal,
    operatingSurplusDistributedLocal: operatingSurplusDistributed,
    consumptionLocal: consumption,
    householdInterestPaidLocal: householdInterestPaid,
    householdPrincipalPaidLocal: householdPrincipalPaid,
    businessInterestPaidLocal: businessInterestPaid,
    businessPrincipalPaidLocal: businessPrincipalPaid,
    interestIncomeLocal: bank.income.interestIncomeLastTurnLocal,
    depositInterestLocal: depositInterestExpenseTotal,
    provisionsLocal: provisions,
    writeOffsLocal: realizedThisTurn,
    sovereignWriteDownLocal: sovereignWriteDown,
    sovereignCouponIncomeLocal: sovereignCouponReceipts,
    sovereignPrincipalReceiptsLocal: sovereignPrincipalReceipts,
    sovereignPurchasesLocal: sovereignPurchases,
    wageArrearsLocal: nextSectors.reduce((sum, row) => sum + row.wageArrearsLocal, 0),
    investmentFundedLocal: investmentFundedTotal,
    investmentSalesLocal: nextSectors.reduce(
      (sum, row) => sum + row.investmentSalesLastTurnLocal,
      0
    ),
    businessOriginationLocal: businessOrigination,
    householdOriginationLocal: householdOrigination,
    defaultedSectors,
    householdDefaulted,
    externalBroadMoneyLocal: nextExternalBroadMoneyLocal,
    bankAssetsLocal: assetsEnd,
    bankLiabilitiesLocal: totalDepositsEnd + bank.centralBankBorrowingLocal,
    bankEquityLocal: bank.equityLocal,
    reserveRatio: reserveRatioEnd,
    capitalRatio: capitalRatioEnd,
    capitalStanding: bank.capitalStanding,
    intermediateConsumptionLocal: nextSectors.reduce(
      (sum, row) => sum + (row.intermediateConsumptionLastTurnLocal ?? 0),
      0
    ),
    intermediateSalesLocal: nextSectors.reduce(
      (sum, row) => sum + (row.intermediateSalesLastTurnLocal ?? 0),
      0
    ),
    grossOutputLocal: nextSectors.reduce(
      (sum, row) => sum + (row.grossOutputLastTurnLocal ?? 0),
      0
    ),
    grossValueAddedLocal: nextSectors.reduce(
      (sum, row) => sum + (row.grossValueAddedLastTurnLocal ?? 0),
      0
    ),
    recoveriesLocal: recoveriesTotal,
    restructuringsLocal: restructuringsTotal,
    legalForgivenessLocal: legalForgivenessTotal,
    businessExitsLocal: businessExitsTotal,
    businessEntriesLocal: nextSectors.reduce(
      (sum, row) => sum + (row.businessEntriesLastTurnLocal ?? 0),
      0
    ),
    privateRecapitalizationLocal: privateRecap,
    discretionarySpendingLocal: discretionarySpending,
  };

  const nextBook: TerenaBackgroundBookDoc = {
    ...book,
    cycleSequence: book.cycleSequence + 1,
    lastProcessedTurn: turn,
    sovereignSettlementTurn: Math.max(book.sovereignSettlementTurn ?? 0, turn - 1),
    lastObservedExternalBroadMoneyLocal: nextExternalBroadMoneyLocal,
    bank,
    households,
    lastCycle: summary,
    recentCycles: [...book.recentCycles, summary].slice(-rules.recentCycleLimit),
  };
  return {
    book: nextBook,
    sectors: nextSectors,
    summary,
    nextExternalBroadMoneyLocal,
  };
}
