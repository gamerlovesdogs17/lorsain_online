export const BACKGROUND_ECONOMY_BOOKS = "backgroundEconomyBooks";
export const BACKGROUND_BUSINESS_SECTORS = "backgroundBusinessSectors";

export type TerenaBackgroundRiskTier = "low" | "medium" | "high";
export type TerenaBackgroundLoanStatus =
  "performing" | "delinquent" | "impaired" | "recovering" | "defaulted";

export interface TerenaBackgroundSectorRegion {
  regionId: string;
  employees: number;
  annualValueAddedLocal: number;
  annualLabourIncomeLocal: number;
  depositsLocal: number;
  loansLocal: number;
  payrollPaidLastTurnLocal?: number;
  consumptionSalesLastTurnLocal?: number;
  procurementSalesLastTurnLocal?: number;
  investmentSalesLastTurnLocal?: number;
  investmentFundedLastTurnLocal?: number;
  originationsLastTurnLocal?: number;
  intermediateSalesLastTurnLocal?: number;
}

export interface TerenaBackgroundSectorDoc {
  _id: string;
  countryId: "TER";
  currency: "TRN";
  sectorType: string;
  riskTier: TerenaBackgroundRiskTier;
  riskWeight: number;
  annualValueAddedLocal: number;
  annualCapacityLocal: number;
  openingEmployees: number;
  employees: number;
  openingAnnualLabourIncomeLocal: number;
  annualLabourIncomeLocal: number;
  annualOperatingSurplusLocal: number;
  annualInvestmentLocal: number;
  depositsLocal: number;
  loansLocal: number;
  loanRatePercent: number;
  loanStatus: TerenaBackgroundLoanStatus;
  arrearsPrincipalLocal: number;
  arrearsInterestLocal: number;
  arrearsTurns: number;
  realizedLossesLocal: number;
  unpaidPayrollLocal: number;
  wageArrearsLocal: number;
  unpaidTaxLocal: number;
  consumptionSalesLastTurnLocal: number;
  procurementSalesLastTurnLocal: number;
  investmentSalesLastTurnLocal: number;
  revenueLastTurnLocal: number;
  payrollLastTurnLocal: number;
  taxesLastTurnLocal: number;
  interestLastTurnLocal: number;
  principalLastTurnLocal: number;
  investmentLastTurnLocal: number;
  operatingExpensesLastTurnLocal: number;
  netCashFlowLastTurnLocal: number;
  creditLossesLastTurnLocal: number;
  originationsLastTurnLocal: number;
  pricingPosture?: number;
  capacityUtilizationLastTurn?: number;
  annualGrossOutputLocal?: number;
  annualIntermediateConsumptionLocal?: number;
  performingLoansLocal?: number;
  delinquentLoansLocal?: number;
  impairedLoansLocal?: number;
  recoveringLoansLocal?: number;
  writtenOffClaimsLocal?: number;
  legalForgivenessLocal?: number;
  restructuringLossLastTurnLocal?: number;
  recoveriesLastTurnLocal?: number;
  recoveriesCumulativeLocal?: number;
  restructuringsLastTurnLocal?: number;
  recoveryCleanTurns?: number;
  unpaidInputsLocal?: number;
  intermediateConsumptionLastTurnLocal?: number;
  intermediateSalesLastTurnLocal?: number;
  finalSalesLastTurnLocal?: number;
  grossOutputLastTurnLocal?: number;
  grossValueAddedLastTurnLocal?: number;
  operatingSurplusLastTurnLocal?: number;
  mixedIncomePaidLastTurnLocal?: number;
  pricePressureStreak?: number;
  priceReliefStreak?: number;
  lastPriceActionTurn?: number;
  staffingStressStreak?: number;
  staffingBoomStreak?: number;
  lastStaffingActionTurn?: number;
  lastStaffingAction?: "hire" | "layoff" | null;
  exitedCapacityLocal?: number;
  businessExitsLastTurnLocal?: number;
  businessEntriesLastTurnLocal?: number;
  regions: TerenaBackgroundSectorRegion[];
  lastProcessedTurn: number;
}

export interface TerenaBackgroundHouseholdRegion {
  regionId: string;
  employed: number;
  annualWageBillLocal: number;
  depositsLocal: number;
  loansLocal: number;
  openingEmployed?: number;
  openingDepositsLocal?: number;
  openingLoansLocal?: number;
  conditionsIndex?: number;
  lastPayrollLocal?: number;
  lastBenefitsLocal?: number;
  lastTaxesLocal?: number;
  lastConsumptionLocal?: number;
  lastDepositInterestLocal?: number;
  lastInterestPaidLocal?: number;
  lastPrincipalPaidLocal?: number;
  lastMixedIncomeLocal?: number;
  originationsLastTurnLocal?: number;
}

export interface TerenaBackgroundHouseholdsState {
  depositsLocal: number;
  loansLocal: number;
  loanStatus: TerenaBackgroundLoanStatus;
  arrearsPrincipalLocal: number;
  arrearsInterestLocal: number;
  arrearsTurnsLocal: number;
  realizedLossesLocal: number;
  employed: number;
  annualWageBillLocal: number;
  lastWageIncomeLocal: number;
  lastBenefitsLocal: number;
  lastTaxesLocal: number;
  lastConsumptionLocal: number;
  lastInterestPaidLocal: number;
  lastPrincipalPaidLocal: number;
  lastSavingsLocal: number;
  lastMixedIncomeLocal: number;
  lastDepositInterestLocal: number;
  unpaidTaxesLocal: number;
  originationsLastTurnLocal: number;
  byRegion: TerenaBackgroundHouseholdRegion[];
}

export interface TerenaBackgroundBankState {
  reservesLocal: number;
  householdLoansLocal: number;
  businessLoansLocal: number;
  sovereignHoldingsLocal: number;
  loanLossAllowanceLocal: number;
  householdDepositsLocal: number;
  businessDepositsLocal: number;
  centralBankBorrowingLocal: number;
  equityLocal: number;
  paidInEquityLocal: number;
  currencyInCirculationLocal: number;
  unresolvedNativeDrainLocal?: number;
  lastObservedExternalBroadMoneyLocal: number;
  rates: {
    policyRatePercent: number;
    householdRatePercent: number;
    targetHouseholdRatePercent: number;
    depositRatePercent: number;
    targetDepositRatePercent: number;
  };
  liquidity: {
    reserveRatio: number;
    minimumReserveRatio: number;
    capitalRatio: number;
    minimumCapitalRatio: number;
    riskWeightedAssetsLocal: number;
    liquidityHeadroomLocal: number;
    capitalHeadroomLocal: number;
  };
  income: {
    interestIncomeLastTurnLocal: number;
    interestExpenseLastTurnLocal: number;
    provisionsLastTurnLocal: number;
    realizedLossesLastTurnLocal: number;
    sovereignWriteDownLastTurnLocal: number;
    sovereignCouponIncomeLastTurnLocal: number;
    sovereignPurchasesLastTurnLocal: number;
    sovereignPrincipalReceiptsLastTurnLocal: number;
    netIncomeLastTurnLocal: number;
    cumulativeNetIncomeLocal: number;
    centralBankBorrowingLastTurnLocal: number;
  };
  capitalStanding: "adequate" | "restricted" | "insolvent";
  originationsLastTurnLocal: { businessLocal: number; householdLocal: number };
  principalRepaidLastTurnLocal: { businessLocal: number; householdLocal: number };
  creditLossesLastTurnLocal: { businessLocal: number; householdLocal: number };
  restructuringLossLastTurnLocal?: number;
  recoveryIncomeLastTurnLocal?: number;
  privateRecapitalizationLastTurnLocal?: number;
  householdBankEquityLocal?: number;
}

export interface TerenaBackgroundCycleSummary {
  turn: number;
  policyRatePercent: number;
  nativeTaxLocal: number;
  nativePrimarySpentLocal: number;
  nativeDeltaLocal: number;
  householdTaxLocal: number;
  businessTaxLocal: number;
  householdBenefitsLocal: number;
  businessProcurementLocal: number;
  payrollPaidLocal: number;
  mixedIncomeLocal: number;
  operatingSurplusDistributedLocal?: number;
  consumptionLocal: number;
  householdInterestPaidLocal: number;
  householdPrincipalPaidLocal: number;
  businessInterestPaidLocal: number;
  businessPrincipalPaidLocal: number;
  interestIncomeLocal: number;
  depositInterestLocal: number;
  provisionsLocal: number;
  writeOffsLocal: number;
  sovereignWriteDownLocal: number;
  sovereignCouponIncomeLocal: number;
  sovereignPrincipalReceiptsLocal: number;
  sovereignPurchasesLocal: number;
  wageArrearsLocal: number;
  investmentFundedLocal: number;
  investmentSalesLocal: number;
  businessOriginationLocal: number;
  householdOriginationLocal: number;
  defaultedSectors: string[];
  householdDefaulted: boolean;
  externalBroadMoneyLocal: number;
  bankAssetsLocal: number;
  bankLiabilitiesLocal: number;
  bankEquityLocal: number;
  reserveRatio: number;
  capitalRatio: number;
  capitalStanding: TerenaBackgroundBankState["capitalStanding"];
  intermediateConsumptionLocal?: number;
  intermediateSalesLocal?: number;
  grossOutputLocal?: number;
  grossValueAddedLocal?: number;
  mixedIncomePaidLocal?: number;
  recoveriesLocal?: number;
  restructuringsLocal?: number;
  legalForgivenessLocal?: number;
  businessExitsLocal?: number;
  businessEntriesLocal?: number;
  privateRecapitalizationLocal?: number;
  discretionarySpendingLocal?: number;
}

export interface TerenaBackgroundReconciliation {
  nativeExternalBroadMoneyLocal: number;
  currencyInCirculationLocal: number;
  householdDepositsLocal: number;
  businessDepositsLocal: number;
  bankReservesLocal: number;
  centralBankSovereignHoldingsLocal: number;
  institutionalSovereignCustodyLocal: number;
  treasuryCashLocal: number;
  governmentDebtPrincipalLocal: number;
  commercialAssetsLocal: number;
  commercialLiabilitiesAndEquityLocal: number;
  explicitCorporateWorkersExcluded: number;
  backgroundEmployed: number;
  annualBackgroundLabourIncomeLocal: number;
  annualBackgroundValueAddedLocal: number;
  annualBackgroundInvestmentLocal: number;
}

export interface TerenaBackgroundOpeningSnapshot {
  classification: string;
  explicitCorporateWorkers: number;
  backgroundEmployees: number;
  annualLabourIncomeLocal: number;
  annualValueAddedLocal: number;
  annualInvestmentLocal: number;
}

export interface TerenaBackgroundBookDoc {
  _id: "TER";
  countryId: "TER";
  currency: "TRN";
  version: 1;
  classification: "provisional calibration assumption";
  cycleSequence: number;
  lastProcessedTurn: number;
  lastObservedExternalBroadMoneyLocal: number;
  sovereignCustodyBondIds?: string[];
  sovereignSettlementTurn?: number;
  opening: TerenaBackgroundReconciliation;
  bank: TerenaBackgroundBankState;
  households: TerenaBackgroundHouseholdsState;
  lastCycle: TerenaBackgroundCycleSummary | null;
  recentCycles: TerenaBackgroundCycleSummary[];
  seededAt?: Date;
  updatedAt?: Date;
}
