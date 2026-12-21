import type {
  TerenaBackgroundBookDoc,
  TerenaBackgroundHouseholdRegion,
  TerenaBackgroundOpeningSnapshot,
  TerenaBackgroundReconciliation,
  TerenaBackgroundRiskTier,
  TerenaBackgroundSectorDoc,
  TerenaBackgroundSectorRegion,
  TerenaBackgroundCycleSummary,
} from "@/lib/db/types/backgroundEconomy";
import { validateTerenaMonetaryOpening } from "./monetaryOpening";
import monetary from "../data/terena_monetary_opening_2028.json";
import snapshot from "../data/terena_provisional_economy_2028.json";

export const TERENA_BACKGROUND_RULES = {
  turnsPerYear: 48,
  businessSpreadPp: 2,
  householdSpreadPp: 2.25,
  depositSpreadPp: 1.5,
  rateAdjustmentPerTurn: 0.25,
  householdConsumptionPropensity: 0.68,
  householdConsumptionRateSensitivity: 0.02,
  businessTaxShare: 0.3,
  householdBenefitsShare: 0.6,
  investmentRateSensitivity: 0.25,
  businessTermTurns: 96,
  householdTermTurns: 120,
  businessOriginationCapRate: 0.03,
  householdOriginationCapRate: 0.01,
  originationRateSensitivity: 0.08,
  minimumReserveRatio: 0.05,
  minimumCapitalRatio: 0.08,
  householdRiskWeight: 0.75,
  provisionPerformingRate: 0.01,
  provisionDelinquentRate: 0.1,
  provisionBuildPerTurn: 0.25,
  defaultArrearsTurns: 8,
  defaultLayoffShare: 0.1,
  centralBankPenaltySpreadPp: 1,
  investmentCapacityYield: 2,
  recentCycleLimit: 8,
} as const;

const CAPITAL_GOODS_WEIGHTS: Readonly<Record<string, number>> = {
  construction: 0.34,
  manufacturing: 0.36,
  technology: 0.1,
  extraction: 0.06,
  logistics: 0.06,
  energy: 0.04,
  financial: 0.02,
  telecommunications: 0.02,
};

const RISK: Record<TerenaBackgroundRiskTier, { premiumPp: number; riskWeight: number }> = {
  low: { premiumPp: 0.5, riskWeight: 0.75 },
  medium: { premiumPp: 1.25, riskWeight: 1 },
  high: { premiumPp: 2.5, riskWeight: 1.25 },
};

export const TERENA_SECTOR_RISK_TIER: Readonly<Record<string, TerenaBackgroundRiskTier>> = {
  agriculture: "medium",
  manufacturing: "medium",
  retail: "medium",
  construction: "high",
  energy: "low",
  financial: "medium",
  healthcare: "low",
  technology: "low",
  logistics: "medium",
  real_estate: "high",
  chemical_industries: "medium",
  telecommunications: "low",
  media: "medium",
  defense: "medium",
  extraction: "high",
};

export function allocateInteger(total: number, weights: readonly number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0)
    throw new Error("Allocation total must be a nonnegative safe integer");
  if (weights.length === 0) throw new Error("Allocation requires weights");
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (weights.some((weight) => !Number.isFinite(weight) || weight < 0) || !(sum > 0))
    throw new Error("Allocation weights must be finite, nonnegative and sum above zero");
  const raw = weights.map((weight) => (total * weight) / sum);
  const out = raw.map(Math.floor);
  let remaining = total - out.reduce((acc, value) => acc + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let k = 0; remaining > 0; k += 1, remaining -= 1) out[order[k % order.length].index] += 1;
  return out;
}

function clampedTier(sectorType: string): TerenaBackgroundRiskTier {
  const tier = TERENA_SECTOR_RISK_TIER[sectorType];
  if (!tier) throw new Error(`Unknown Terena background sector: ${sectorType}`);
  return tier;
}

export function terenaSectorId(sectorType: string): string {
  return `TER:${sectorType}`;
}

export interface TerenaBackgroundOpening {
  sectors: TerenaBackgroundSectorDoc[];
  householdRegions: TerenaBackgroundHouseholdRegion[];
  snapshot: TerenaBackgroundOpeningSnapshot;
}

export function buildTerenaBackgroundOpening(
  explicitEmployeesBySector: Readonly<Record<string, number>> = {},
  openingTurn = 0
): TerenaBackgroundOpening {
  const validated = validateTerenaMonetaryOpening(monetary);
  void validated;
  const opening = monetary.backgroundCommercialBanks;
  const provinces = snapshot.provinces;
  const totalProvinceEmployment = provinces.reduce((sum, row) => sum + row.employed, 0);
  const totalProvinceGdp = provinces.reduce((sum, row) => sum + row.gdpTrnPerYear, 0);
  if (
    totalProvinceEmployment !== snapshot.national.employed ||
    totalProvinceGdp !== snapshot.national.gdpTrnPerYear
  )
    throw new Error("Terena regional opening does not reconcile with national totals");
  const totalSectorEmployment = snapshot.sectors.reduce((sum, row) => sum + row.employees, 0);
  const totalSectorValueAdded = snapshot.sectors.reduce(
    (sum, row) => sum + row.annualValueAddedTrn,
    0
  );
  if (
    totalSectorEmployment !== snapshot.national.employed ||
    totalSectorValueAdded !== snapshot.national.gdpTrnPerYear
  )
    throw new Error("Terena sector opening does not reconcile with national totals");

  const provinceShare = provinces.map((row) => row.employed / totalProvinceEmployment);
  const knownSectors = new Set(snapshot.sectors.map((row) => row.type));
  for (const key of Object.keys(explicitEmployeesBySector))
    if (!knownSectors.has(key)) throw new Error(`Explicit employment names unknown sector ${key}`);

  const sectorDrafts = snapshot.sectors.map((sectorRow) => {
    const explicit = explicitEmployeesBySector[sectorRow.type] ?? 0;
    if (!Number.isSafeInteger(explicit) || explicit < 0)
      throw new Error("Explicit corporate employment must be a nonnegative integer");
    const backgroundEmployees = Math.max(0, sectorRow.employees - explicit);
    const regionalEmployees = allocateInteger(backgroundEmployees, provinceShare);
    const riskTier = clampedTier(sectorRow.type);
    const risk = RISK[riskTier];
    const regions = provinces.map((province, index) => {
      const valueAdded =
        (sectorRow.annualValueAddedTrn * province.gdpTrnPerYear) / totalProvinceGdp;
      const employees = regionalEmployees[index];
      const labourIncome = employees * province.annualMeanGrossWageTrn;
      return {
        regionId: province.id,
        employees,
        annualValueAddedLocal: valueAdded,
        annualLabourIncomeLocal: labourIncome,
        depositsLocal: 0,
        loansLocal: 0,
      };
    });
    const annualValueAddedLocal = regions.reduce((sum, row) => sum + row.annualValueAddedLocal, 0);
    const annualLabourIncomeLocal = regions.reduce(
      (sum, row) => sum + row.annualLabourIncomeLocal,
      0
    );
    const annualPayroll = Math.min(annualLabourIncomeLocal, annualValueAddedLocal);
    return {
      sectorType: sectorRow.type,
      riskTier,
      riskWeight: risk.riskWeight,
      annualValueAddedLocal,
      employees: backgroundEmployees,
      annualLabourIncomeLocal,
      annualOperatingSurplusLocal: annualValueAddedLocal - annualPayroll,
      annualInvestmentLocal:
        (snapshot.expenditureIdentity.grossCapitalFormation * annualValueAddedLocal) /
        snapshot.national.gdpTrnPerYear,
      regions,
      explicitEmployees: explicit,
    };
  });

  const depositCells = sectorDrafts.flatMap((sector) =>
    sector.regions.map((region) => region.annualLabourIncomeLocal)
  );
  const loanCells = sectorDrafts.flatMap((sector) =>
    sector.regions.map((region) => region.annualValueAddedLocal)
  );
  const depositAlloc = allocateInteger(opening.businessDepositLiabilitiesTrn, depositCells);
  const loanAlloc = allocateInteger(opening.businessLoansTrn, loanCells);
  let cell = 0;
  for (const sector of sectorDrafts) {
    for (const region of sector.regions) {
      region.depositsLocal = depositAlloc[cell];
      region.loansLocal = loanAlloc[cell];
      cell += 1;
    }
  }

  const backgroundLabourByProvince = provinces.map((province) => {
    let employed = 0;
    let annualWageBillLocal = 0;
    for (const sector of sectorDrafts) {
      for (const region of sector.regions) {
        if (region.regionId !== province.id) continue;
        employed += region.employees;
        annualWageBillLocal += region.annualLabourIncomeLocal;
      }
    }
    return { regionId: province.id, employed, annualWageBillLocal };
  });
  const householdWageWeights = backgroundLabourByProvince.map((row) => row.annualWageBillLocal);
  const householdDepositAlloc = allocateInteger(
    opening.householdDepositLiabilitiesTrn,
    householdWageWeights
  );
  const householdLoanAlloc = allocateInteger(opening.householdLoansTrn, householdWageWeights);
  const householdRegions: TerenaBackgroundHouseholdRegion[] = backgroundLabourByProvince.map(
    (row, index) => ({
      regionId: row.regionId,
      employed: row.employed,
      annualWageBillLocal: row.annualWageBillLocal,
      depositsLocal: householdDepositAlloc[index],
      loansLocal: householdLoanAlloc[index],
    })
  );

  const openingRate = snapshot.currency.policyRatePercent;
  const sectors: TerenaBackgroundSectorDoc[] = sectorDrafts.map((sector) => ({
    _id: terenaSectorId(sector.sectorType),
    countryId: "TER",
    currency: "TRN",
    sectorType: sector.sectorType,
    riskTier: sector.riskTier,
    riskWeight: sector.riskWeight,
    annualValueAddedLocal: sector.annualValueAddedLocal,
    annualCapacityLocal: sector.annualValueAddedLocal,
    openingEmployees: sector.employees,
    employees: sector.employees,
    openingAnnualLabourIncomeLocal: sector.annualLabourIncomeLocal,
    annualLabourIncomeLocal: sector.annualLabourIncomeLocal,
    annualOperatingSurplusLocal: sector.annualOperatingSurplusLocal,
    annualInvestmentLocal: sector.annualInvestmentLocal,
    depositsLocal: sector.regions.reduce((sum, row) => sum + row.depositsLocal, 0),
    loansLocal: sector.regions.reduce((sum, row) => sum + row.loansLocal, 0),
    loanRatePercent:
      openingRate + TERENA_BACKGROUND_RULES.businessSpreadPp + RISK[sector.riskTier].premiumPp,
    loanStatus: "performing",
    arrearsPrincipalLocal: 0,
    arrearsInterestLocal: 0,
    arrearsTurns: 0,
    realizedLossesLocal: 0,
    unpaidPayrollLocal: 0,
    wageArrearsLocal: 0,
    unpaidTaxLocal: 0,
    consumptionSalesLastTurnLocal: 0,
    procurementSalesLastTurnLocal: 0,
    investmentSalesLastTurnLocal: 0,
    revenueLastTurnLocal: 0,
    payrollLastTurnLocal: 0,
    taxesLastTurnLocal: 0,
    interestLastTurnLocal: 0,
    principalLastTurnLocal: 0,
    investmentLastTurnLocal: 0,
    operatingExpensesLastTurnLocal: 0,
    netCashFlowLastTurnLocal: 0,
    creditLossesLastTurnLocal: 0,
    originationsLastTurnLocal: 0,
    regions: sector.regions satisfies TerenaBackgroundSectorRegion[],
    lastProcessedTurn: openingTurn,
  }));

  const totals = {
    explicitCorporateWorkers: sectorDrafts.reduce((sum, row) => sum + row.explicitEmployees, 0),
    backgroundEmployees: sectors.reduce((sum, row) => sum + row.employees, 0),
    annualLabourIncomeLocal: sectors.reduce((sum, row) => sum + row.annualLabourIncomeLocal, 0),
    annualValueAddedLocal: sectors.reduce((sum, row) => sum + row.annualValueAddedLocal, 0),
    annualInvestmentLocal: sectors.reduce((sum, row) => sum + row.annualInvestmentLocal, 0),
  };
  if (
    sectors.reduce((sum, row) => sum + row.depositsLocal, 0) !==
      opening.businessDepositLiabilitiesTrn ||
    sectors.reduce((sum, row) => sum + row.loansLocal, 0) !== opening.businessLoansTrn
  )
    throw new Error("Background business deposit or loan allocation does not reconcile");
  if (
    householdRegions.reduce((sum, row) => sum + row.depositsLocal, 0) !==
      opening.householdDepositLiabilitiesTrn ||
    householdRegions.reduce((sum, row) => sum + row.loansLocal, 0) !== opening.householdLoansTrn
  )
    throw new Error("Household regional allocation does not reconcile");
  if (Math.abs(totals.annualValueAddedLocal - snapshot.national.gdpTrnPerYear) > 1)
    throw new Error("Background value added differs from native GDP");
  if (totals.backgroundEmployees + totals.explicitCorporateWorkers !== snapshot.national.employed)
    throw new Error("Background employment differs from native employment");

  return {
    sectors,
    householdRegions,
    snapshot: { classification: "provisional calibration assumption", ...totals },
  };
}

export interface TerenaNativeOpeningFacts {
  externalBroadMoneyLocal: number;
  treasuryCashLocal: number;
  centralBankSovereignHoldingsLocal: number;
  institutionalSovereignCustodyLocal: number;
  governmentDebtPrincipalLocal: number;
  policyRatePercent: number;
  openingTurn: number;
}

export function openingReconciliation(
  facts: TerenaNativeOpeningFacts
): TerenaBackgroundReconciliation {
  const opening = monetary.backgroundCommercialBanks;
  const projected = monetary.nativeProjection.externalBroadMoneyTrn;
  if (facts.externalBroadMoneyLocal !== projected)
    throw new Error("Native externalBroadMoney differs from the calibrated opening");
  if (
    facts.externalBroadMoneyLocal !==
    monetary.centralBank.currencyInCirculationTrn +
      opening.householdDepositLiabilitiesTrn +
      opening.businessDepositLiabilitiesTrn
  )
    throw new Error("Broad money would duplicate or omit deposits");
  if (
    facts.centralBankSovereignHoldingsLocal !== monetary.centralBank.sovereignAssetsTrn ||
    facts.institutionalSovereignCustodyLocal !== opening.sovereignAssetsTrn
  )
    throw new Error("Native sovereign holdings differ from the calibrated custody split");
  if (
    facts.centralBankSovereignHoldingsLocal + facts.institutionalSovereignCustodyLocal !==
      facts.governmentDebtPrincipalLocal ||
    facts.governmentDebtPrincipalLocal !== monetary.government.debtPrincipalTrn
  )
    throw new Error("Sovereign bond custody does not reconcile with native debt");
  if (facts.treasuryCashLocal !== monetary.government.openingCashTrn)
    throw new Error("Treasury cash differs from the calibrated opening");
  if (Math.abs(facts.policyRatePercent - snapshot.currency.policyRatePercent) > 1e-9)
    throw new Error("Central-bank policy rate differs from the calibrated opening");
  if (!Number.isSafeInteger(facts.openingTurn) || facts.openingTurn < 0 || facts.openingTurn > 1)
    throw new Error("Background opening requires turn zero or one");
  const assets =
    opening.reservesTrn +
    opening.householdLoansTrn +
    opening.businessLoansTrn +
    opening.sovereignAssetsTrn;
  const claims =
    opening.householdDepositLiabilitiesTrn +
    opening.businessDepositLiabilitiesTrn +
    opening.equityTrn;
  if (assets !== claims) throw new Error("Commercial bank opening does not balance");
  return {
    nativeExternalBroadMoneyLocal: facts.externalBroadMoneyLocal,
    currencyInCirculationLocal: monetary.centralBank.currencyInCirculationTrn,
    householdDepositsLocal: opening.householdDepositLiabilitiesTrn,
    businessDepositsLocal: opening.businessDepositLiabilitiesTrn,
    bankReservesLocal: opening.reservesTrn,
    centralBankSovereignHoldingsLocal: facts.centralBankSovereignHoldingsLocal,
    institutionalSovereignCustodyLocal: facts.institutionalSovereignCustodyLocal,
    treasuryCashLocal: facts.treasuryCashLocal,
    governmentDebtPrincipalLocal: facts.governmentDebtPrincipalLocal,
    commercialAssetsLocal: assets,
    commercialLiabilitiesAndEquityLocal: claims,
    explicitCorporateWorkersExcluded: 0,
    backgroundEmployed: 0,
    annualBackgroundLabourIncomeLocal: 0,
    annualBackgroundValueAddedLocal: 0,
    annualBackgroundInvestmentLocal: 0,
  };
}

export function buildTerenaBackgroundBook(
  opening: TerenaBackgroundOpening,
  facts: TerenaNativeOpeningFacts
): { book: TerenaBackgroundBookDoc; sectors: TerenaBackgroundSectorDoc[] } {
  const rec = openingReconciliation(facts);
  const seed = opening.snapshot;
  const b = monetary.backgroundCommercialBanks;
  const s = snapshot;
  const rules = TERENA_BACKGROUND_RULES;
  const policy = facts.policyRatePercent;
  const riskWeightedAssets =
    b.householdLoansTrn * rules.householdRiskWeight +
    opening.sectors.reduce((sum, row) => sum + row.loansLocal * row.riskWeight, 0);
  const householdRate = policy + rules.householdSpreadPp;
  const depositRate = Math.max(0, policy - rules.depositSpreadPp);
  const book: TerenaBackgroundBookDoc = {
    _id: "TER",
    countryId: "TER",
    currency: "TRN",
    version: 1,
    classification: "provisional calibration assumption",
    cycleSequence: 0,
    lastProcessedTurn: facts.openingTurn,
    sovereignSettlementTurn: facts.openingTurn,
    lastObservedExternalBroadMoneyLocal: facts.externalBroadMoneyLocal,
    opening: {
      ...rec,
      explicitCorporateWorkersExcluded: seed.explicitCorporateWorkers,
      backgroundEmployed: seed.backgroundEmployees,
      annualBackgroundLabourIncomeLocal: seed.annualLabourIncomeLocal,
      annualBackgroundValueAddedLocal: seed.annualValueAddedLocal,
      annualBackgroundInvestmentLocal: seed.annualInvestmentLocal,
    },
    bank: {
      reservesLocal: b.reservesTrn,
      householdLoansLocal: b.householdLoansTrn,
      businessLoansLocal: b.businessLoansTrn,
      sovereignHoldingsLocal: b.sovereignAssetsTrn,
      loanLossAllowanceLocal: 0,
      householdDepositsLocal: b.householdDepositLiabilitiesTrn,
      businessDepositsLocal: b.businessDepositLiabilitiesTrn,
      centralBankBorrowingLocal: 0,
      equityLocal: b.equityTrn,
      paidInEquityLocal: b.equityTrn,
      currencyInCirculationLocal: monetary.centralBank.currencyInCirculationTrn,
      unresolvedNativeDrainLocal: 0,
      lastObservedExternalBroadMoneyLocal: facts.externalBroadMoneyLocal,
      rates: {
        policyRatePercent: policy,
        householdRatePercent: householdRate,
        targetHouseholdRatePercent: householdRate,
        depositRatePercent: depositRate,
        targetDepositRatePercent: depositRate,
      },
      liquidity: {
        reserveRatio:
          b.reservesTrn / (b.householdDepositLiabilitiesTrn + b.businessDepositLiabilitiesTrn),
        minimumReserveRatio: rules.minimumReserveRatio,
        capitalRatio: b.equityTrn / riskWeightedAssets,
        minimumCapitalRatio: rules.minimumCapitalRatio,
        riskWeightedAssetsLocal: riskWeightedAssets,
        liquidityHeadroomLocal:
          b.reservesTrn / rules.minimumReserveRatio -
          (b.householdDepositLiabilitiesTrn + b.businessDepositLiabilitiesTrn),
        capitalHeadroomLocal: b.equityTrn / rules.minimumCapitalRatio - riskWeightedAssets,
      },
      income: {
        interestIncomeLastTurnLocal: 0,
        interestExpenseLastTurnLocal: 0,
        provisionsLastTurnLocal: 0,
        realizedLossesLastTurnLocal: 0,
        sovereignWriteDownLastTurnLocal: 0,
        sovereignCouponIncomeLastTurnLocal: 0,
        sovereignPurchasesLastTurnLocal: 0,
        sovereignPrincipalReceiptsLastTurnLocal: 0,
        netIncomeLastTurnLocal: 0,
        cumulativeNetIncomeLocal: 0,
        centralBankBorrowingLastTurnLocal: 0,
      },
      capitalStanding: "adequate",
      originationsLastTurnLocal: { businessLocal: 0, householdLocal: 0 },
      principalRepaidLastTurnLocal: { businessLocal: 0, householdLocal: 0 },
      creditLossesLastTurnLocal: { businessLocal: 0, householdLocal: 0 },
    },
    households: {
      depositsLocal: b.householdDepositLiabilitiesTrn,
      loansLocal: b.householdLoansTrn,
      loanStatus: "performing",
      arrearsPrincipalLocal: 0,
      arrearsInterestLocal: 0,
      arrearsTurnsLocal: 0,
      realizedLossesLocal: 0,
      employed: s.national.employed - seed.explicitCorporateWorkers,
      annualWageBillLocal: seed.annualLabourIncomeLocal,
      lastWageIncomeLocal: 0,
      lastBenefitsLocal: 0,
      lastTaxesLocal: 0,
      lastConsumptionLocal: 0,
      lastInterestPaidLocal: 0,
      lastPrincipalPaidLocal: 0,
      lastSavingsLocal: 0,
      lastMixedIncomeLocal: 0,
      lastDepositInterestLocal: 0,
      unpaidTaxesLocal: 0,
      originationsLastTurnLocal: 0,
      byRegion: opening.householdRegions,
    },
    lastCycle: null,
    recentCycles: [],
  };
  return { book, sectors: opening.sectors };
}

function scaleRegions<T extends { depositsLocal: number; loansLocal: number }>(
  regions: T[],
  openingDeposits: number,
  openingLoans: number,
  nextDeposits: number,
  nextLoans: number
): T[] {
  if (openingDeposits <= 0 || openingLoans <= 0) return regions;
  const depositFactor = nextDeposits / openingDeposits;
  const loanFactor = nextLoans / openingLoans;
  let depositRunning = 0;
  let loanRunning = 0;
  return regions.map((region, index) => {
    if (index === regions.length - 1)
      return {
        ...region,
        depositsLocal: Math.max(0, nextDeposits - depositRunning),
        loansLocal: Math.max(0, nextLoans - loanRunning),
      };
    const depositsLocal = region.depositsLocal * depositFactor;
    const loansLocal = region.loansLocal * loanFactor;
    depositRunning += depositsLocal;
    loanRunning += loansLocal;
    return { ...region, depositsLocal, loansLocal };
  });
}

function scaleEmployeesRegions<T extends { employees: number; annualLabourIncomeLocal: number }>(
  regions: T[],
  openingEmployees: number,
  nextEmployees: number,
  annualFactor: number
): T[] {
  if (openingEmployees <= 0) return regions;
  const factor = nextEmployees / openingEmployees;
  let running = 0;
  return regions.map((region, index) => {
    const employees =
      index === regions.length - 1
        ? Math.max(0, nextEmployees - running)
        : Math.round(region.employees * factor);
    running += employees;
    return {
      ...region,
      employees,
      annualLabourIncomeLocal: region.annualLabourIncomeLocal * annualFactor,
    };
  });
}

export interface TerenaBackgroundCycleInput {
  turn: number;
  book: TerenaBackgroundBookDoc;
  sectors: TerenaBackgroundSectorDoc[];
  policyRatePercent: number;
  nativeTaxLocal: number;
  nativePrimarySpentLocal: number;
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

export function applyTerenaBackgroundCycle(
  input: TerenaBackgroundCycleInput
): TerenaBackgroundCycleResult {
  const rules = TERENA_BACKGROUND_RULES;
  const { book, sectors, turn } = input;
  checkFiniteNonNegative("native tax", input.nativeTaxLocal);
  checkFiniteNonNegative("native primary spending", input.nativePrimarySpentLocal);
  checkFiniteNonNegative("policy rate", input.policyRatePercent);
  checkFiniteNonNegative("native institutional custody", input.nativeInstitutionalCustodyLocal);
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

  const valueAddedTotal = nextSectors.reduce((sum, row) => sum + row.annualValueAddedLocal, 0);
  const totalCapacityLocal =
    nextSectors.reduce(
      (sum, row) => sum + (row.annualCapacityLocal ?? row.annualValueAddedLocal),
      0
    ) || valueAddedTotal;
  const demandShareFor = (sector: TerenaBackgroundSectorDoc) =>
    0.5 * (sector.annualValueAddedLocal / valueAddedTotal) +
    0.5 * ((sector.annualCapacityLocal ?? sector.annualValueAddedLocal) / totalCapacityLocal);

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
  const businessProcurement = input.nativePrimarySpentLocal - householdBenefits;
  const depositShareHousehold =
    depositsBefore > 0 ? openingBank.householdDepositsLocal / depositsBefore : 0.9;
  const householdFixedNative = householdBenefits - householdTax;
  const businessFixedNative = businessProcurement - businessTax;
  const otherNative = nativeDelta - householdFixedNative - businessFixedNative;
  const householdOtherNative = otherNative * depositShareHousehold;
  const businessOtherNative = otherNative - householdOtherNative;

  households.depositsLocal += householdFixedNative + householdOtherNative;
  households.unpaidTaxesLocal = 0;
  let clampedNativeShortfall = 0;
  if (households.depositsLocal < 0) {
    const shortfall = -households.depositsLocal;
    households.unpaidTaxesLocal = Math.min(householdTax, shortfall);
    clampedNativeShortfall += shortfall;
    households.depositsLocal = 0;
  }
  for (const sector of nextSectors) {
    const share = sector.annualValueAddedLocal / valueAddedTotal;
    const taxShare = businessTax * share;
    sector.depositsLocal += businessFixedNative * share + businessOtherNative * share;
    sector.unpaidTaxLocal = 0;
    sector.unpaidPayrollLocal = 0;
    if (sector.depositsLocal < 0) {
      const shortfall = -sector.depositsLocal;
      sector.unpaidTaxLocal = Math.min(taxShare, shortfall);
      clampedNativeShortfall += shortfall;
      sector.depositsLocal = 0;
    }
    sector.consumptionSalesLastTurnLocal = 0;
    sector.procurementSalesLastTurnLocal = businessProcurement * demandShareFor(sector);
    sector.taxesLastTurnLocal = taxShare - sector.unpaidTaxLocal;
    sector.investmentLastTurnLocal = 0;
    sector.originationsLastTurnLocal = 0;
    sector.creditLossesLastTurnLocal = 0;
  }
  households.lastTaxesLocal = householdTax - households.unpaidTaxesLocal;
  households.lastBenefitsLocal = householdBenefits;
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

  let payrollPaidTotal = 0;
  let mixedIncomeTotal = 0;
  for (const sector of nextSectors) {
    const wageArrearsBefore = sector.wageArrearsLocal ?? 0;
    const labourDue = sector.annualLabourIncomeLocal / rules.turnsPerYear;
    const totalDue = labourDue + wageArrearsBefore;
    const paid = Math.min(totalDue, sector.depositsLocal);
    sector.depositsLocal -= paid;
    const arrearsPaid = Math.min(wageArrearsBefore, paid);
    const currentPaid = paid - arrearsPaid;
    sector.unpaidPayrollLocal = Math.max(0, labourDue - currentPaid);
    sector.wageArrearsLocal = wageArrearsBefore - arrearsPaid + sector.unpaidPayrollLocal;
    sector.payrollLastTurnLocal = paid;
    payrollPaidTotal += paid;
    const mixedDue =
      Math.max(0, sector.annualLabourIncomeLocal - sector.annualValueAddedLocal) /
      rules.turnsPerYear;
    mixedIncomeTotal += Math.min(currentPaid, mixedDue);
  }
  households.depositsLocal += payrollPaidTotal;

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
    payrollPaidTotal + householdBenefits - households.lastTaxesLocal
  );
  const plannedConsumption =
    rules.householdConsumptionPropensity * consumptionRateAdjustment * consumptionIncomeBase;
  const consumption = Math.min(plannedConsumption, households.depositsLocal);
  households.depositsLocal -= consumption;
  for (const sector of nextSectors) {
    const sale = consumption * demandShareFor(sector);
    sector.depositsLocal += sale;
    sector.consumptionSalesLastTurnLocal = sale;
  }
  households.lastConsumptionLocal = consumption;

  const householdScheduledInterest =
    (households.loansLocal * (bank.rates.householdRatePercent / 100)) / rules.turnsPerYear;
  const householdScheduledPrincipal = households.loansLocal / rules.householdTermTurns;
  let householdInterestPaid = 0;
  let householdPrincipalPaid = 0;
  let householdDefaulted = false;
  if (households.loanStatus !== "defaulted") {
    const householdInterestDue = householdScheduledInterest + households.arrearsInterestLocal;
    const householdPrincipalDue = Math.min(
      households.loansLocal,
      householdScheduledPrincipal + households.arrearsPrincipalLocal
    );
    householdInterestPaid = Math.min(householdInterestDue, households.depositsLocal);
    households.depositsLocal -= householdInterestPaid;
    householdPrincipalPaid = Math.min(householdPrincipalDue, households.depositsLocal);
    households.depositsLocal -= householdPrincipalPaid;
    households.loansLocal -= householdPrincipalPaid;
    households.arrearsInterestLocal = Math.max(0, householdInterestDue - householdInterestPaid);
    households.arrearsPrincipalLocal = Math.max(0, householdPrincipalDue - householdPrincipalPaid);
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
  const defaultedSectors: string[] = [];
  for (const sector of nextSectors) {
    if (sector.loanStatus === "defaulted") {
      sector.interestLastTurnLocal = 0;
      sector.principalLastTurnLocal = 0;
      sector.arrearsPrincipalLocal = 0;
      sector.arrearsInterestLocal = 0;
      continue;
    }
    const scheduledInterest =
      (sector.loansLocal * (sector.loanRatePercent / 100)) / rules.turnsPerYear;
    const scheduledPrincipal = sector.loansLocal / rules.businessTermTurns;
    const interestDue = scheduledInterest + sector.arrearsInterestLocal;
    const principalDue = Math.min(
      sector.loansLocal,
      scheduledPrincipal + sector.arrearsPrincipalLocal
    );
    const interestPaid = Math.min(interestDue, sector.depositsLocal);
    sector.depositsLocal -= interestPaid;
    const principalPaid = Math.min(principalDue, sector.depositsLocal);
    sector.depositsLocal -= principalPaid;
    sector.loansLocal -= principalPaid;
    sector.interestLastTurnLocal = interestPaid;
    sector.principalLastTurnLocal = principalPaid;
    businessInterestPaid += interestPaid;
    businessPrincipalPaid += principalPaid;
    sector.arrearsInterestLocal = Math.max(0, interestDue - interestPaid);
    sector.arrearsPrincipalLocal = Math.max(0, principalDue - principalPaid);
    if (sector.arrearsInterestLocal + sector.arrearsPrincipalLocal > 0.01) {
      sector.arrearsTurns += 1;
      sector.loanStatus = "delinquent";
    } else {
      sector.arrearsTurns = 0;
      sector.loanStatus = "performing";
    }
    if (sector.arrearsTurns >= rules.defaultArrearsTurns && sector.loansLocal > 0) {
      const loss = sector.loansLocal;
      sector.realizedLossesLocal += loss;
      sector.creditLossesLastTurnLocal = loss;
      sector.loansLocal = 0;
      sector.arrearsPrincipalLocal = 0;
      sector.arrearsInterestLocal = 0;
      sector.loanStatus = "defaulted";
      defaultedSectors.push(sector.sectorType);
      bank.creditLossesLastTurnLocal.businessLocal += loss;
      const layoffs = Math.floor(sector.employees * rules.defaultLayoffShare);
      const nextEmployees = Math.max(0, sector.employees - layoffs);
      const annualFactor = sector.employees > 0 ? nextEmployees / sector.employees : 1;
      sector.employees = nextEmployees;
      sector.annualLabourIncomeLocal *= annualFactor;
      sector.regions = scaleEmployeesRegions(
        sector.regions,
        sector.openingEmployees,
        nextEmployees,
        annualFactor
      );
    }
  }

  bank.householdLoansLocal = households.loansLocal;
  bank.businessLoansLocal = nextSectors.reduce((sum, row) => sum + row.loansLocal, 0);
  bank.principalRepaidLastTurnLocal = {
    businessLocal: businessPrincipalPaid,
    householdLocal: householdPrincipalPaid,
  };

  const grossLoans = bank.householdLoansLocal + bank.businessLoansLocal;
  const realizedThisTurn =
    bank.creditLossesLastTurnLocal.businessLocal + bank.creditLossesLastTurnLocal.householdLocal;
  const allowanceUsed = Math.min(bank.loanLossAllowanceLocal, realizedThisTurn);
  bank.loanLossAllowanceLocal -= allowanceUsed;
  let equity = bank.equityLocal;
  equity -= realizedThisTurn - allowanceUsed;

  const delinquentLoans =
    (households.loanStatus === "delinquent" ? households.loansLocal : 0) +
    nextSectors
      .filter((row) => row.loanStatus === "delinquent")
      .reduce((sum, row) => sum + row.loansLocal, 0);
  const performingLoans = Math.max(0, grossLoans - delinquentLoans);
  const targetAllowance =
    performingLoans * rules.provisionPerformingRate +
    delinquentLoans * rules.provisionDelinquentRate;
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
  households.depositsLocal += householdDepositInterest;
  if (businessDepositBase > 0) {
    for (const sector of nextSectors) {
      sector.depositsLocal +=
        (sector.depositsLocal / businessDepositBase) * businessDepositInterest;
    }
  }
  households.lastDepositInterestLocal = householdDepositInterest;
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
  households.lastMixedIncomeLocal = mixedIncomeTotal;
  households.lastSavingsLocal =
    payrollPaidTotal +
    householdDepositInterest +
    householdBenefits -
    consumption -
    householdTax -
    householdInterestPaid;

  const totalDepositsAfterOps =
    households.depositsLocal + nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  const liquidityHeadroom = bank.reservesLocal / rules.minimumReserveRatio - totalDepositsAfterOps;
  let riskWeightedAssets =
    bank.householdLoansLocal * rules.householdRiskWeight +
    nextSectors.reduce((sum, row) => sum + row.loansLocal * row.riskWeight, 0);
  const healthy = equity > 0 && liquidityHeadroom > 0;
  const liquidityOriginationCap = Math.max(0, liquidityHeadroom / rules.minimumReserveRatio);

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
      if (sector.loanStatus === "defaulted" || sector.loansLocal <= 0) return 0;
      const principalDue = sector.loansLocal / rules.businessTermTurns;
      const shortfall = Math.max(
        0,
        Math.max(sector.unpaidPayrollLocal, sector.wageArrearsLocal ?? 0) +
          sector.unpaidTaxLocal +
          sector.arrearsPrincipalLocal
      );
      const monthlyInvestment = sector.annualInvestmentLocal / rules.turnsPerYear;
      return Math.min(
        sector.loansLocal * rules.businessOriginationCapRate * businessMultiplier,
        (principalDue + shortfall + monthlyInvestment) * businessMultiplier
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
    for (let i = 0; i < nextSectors.length; i += 1) {
      const amount = businessTargets[i] * businessScale;
      if (amount <= 0) continue;
      nextSectors[i].loansLocal += amount;
      nextSectors[i].depositsLocal += amount;
      nextSectors[i].originationsLastTurnLocal = amount;
      businessOrigination += amount;
      riskWeightedAssets += amount * nextSectors[i].riskWeight;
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
      households.loansLocal += householdOrigination;
      households.depositsLocal += householdOrigination;
    }
    bank.householdLoansLocal = households.loansLocal;
    bank.businessLoansLocal = nextSectors.reduce((sum, row) => sum + row.loansLocal, 0);
  }
  households.originationsLastTurnLocal = householdOrigination;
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
    const baseline = sector.annualInvestmentLocal / rules.turnsPerYear;
    const funded = Math.min(Math.max(0, baseline * investmentMultiplier), sector.depositsLocal);
    sector.depositsLocal -= funded;
    sector.investmentLastTurnLocal = funded;
    sector.investmentSalesLastTurnLocal = 0;
    investmentFundedTotal += funded;
    sector.annualCapacityLocal = Math.max(
      sector.annualValueAddedLocal * 0.1,
      (sector.annualCapacityLocal ?? sector.annualValueAddedLocal) +
        (funded - baseline) * rules.investmentCapacityYield
    );
  }
  for (const sector of nextSectors) {
    const weight = CAPITAL_GOODS_WEIGHTS[sector.sectorType] ?? 0;
    if (weight <= 0 || investmentFundedTotal <= 0) continue;
    const sale = investmentFundedTotal * (weight / capitalGoodsWeightTotal);
    sector.depositsLocal += sale;
    sector.investmentSalesLastTurnLocal = sale;
  }

  for (const sector of nextSectors) {
    const prior = sectors.find((row) => row.sectorType === sector.sectorType)!;
    sector.regions = scaleRegions(
      sector.regions,
      prior.depositsLocal,
      prior.loansLocal,
      sector.depositsLocal,
      sector.loansLocal
    );
    sector.revenueLastTurnLocal =
      sector.consumptionSalesLastTurnLocal +
      sector.procurementSalesLastTurnLocal +
      sector.investmentSalesLastTurnLocal;
    sector.operatingExpensesLastTurnLocal =
      sector.payrollLastTurnLocal + sector.taxesLastTurnLocal + sector.interestLastTurnLocal;
    sector.netCashFlowLastTurnLocal =
      sector.revenueLastTurnLocal -
      sector.operatingExpensesLastTurnLocal -
      sector.principalLastTurnLocal -
      sector.investmentLastTurnLocal;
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
  households.byRegion = scaleRegions(
    households.byRegion,
    book.households.depositsLocal,
    book.households.loansLocal,
    households.depositsLocal,
    households.loansLocal
  ).map((row) => {
    const aggregate = regionalBackground.get(row.regionId);
    return {
      ...row,
      employed: aggregate?.employed ?? 0,
      annualWageBillLocal: aggregate?.annualWageBillLocal ?? 0,
    };
  });
  households.employed = households.byRegion.reduce((sum, row) => sum + row.employed, 0);
  households.annualWageBillLocal = households.byRegion.reduce(
    (sum, row) => sum + row.annualWageBillLocal,
    0
  );

  bank.householdDepositsLocal = households.depositsLocal;
  bank.businessDepositsLocal = nextSectors.reduce((sum, row) => sum + row.depositsLocal, 0);
  bank.householdLoansLocal = households.loansLocal;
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
  if (households.depositsLocal < -0.01 || households.loansLocal < -0.01)
    throw new Error("Household balances cannot be negative");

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
