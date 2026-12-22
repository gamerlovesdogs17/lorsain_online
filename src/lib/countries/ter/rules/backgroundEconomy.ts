import type {
  TerenaBackgroundBookDoc,
  TerenaBackgroundHouseholdRegion,
  TerenaBackgroundOpeningSnapshot,
  TerenaBackgroundReconciliation,
  TerenaBackgroundRiskTier,
  TerenaBackgroundSectorDoc,
  TerenaBackgroundSectorRegion,
} from "@/lib/db/types/backgroundEconomy";
import { validateTerenaMonetaryOpening } from "./monetaryOpening";
import monetary from "../data/terena_monetary_opening_2028.json";
import snapshot from "../data/terena_provisional_economy_2028.json";

import {
  INTERMEDIATE_INPUT_SHARE,
  RISK,
  TERENA_BACKGROUND_RULES,
  TERENA_SECTOR_RISK_TIER,
  allocateInteger,
} from "./backgroundEconomyShared";
export {
  TERENA_BACKGROUND_RULES,
  TERENA_SECTOR_RISK_TIER,
  allocateInteger,
} from "./backgroundEconomyShared";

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
        payrollPaidLastTurnLocal: 0,
        consumptionSalesLastTurnLocal: 0,
        procurementSalesLastTurnLocal: 0,
        investmentSalesLastTurnLocal: 0,
        investmentFundedLastTurnLocal: 0,
        originationsLastTurnLocal: 0,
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
      openingEmployed: row.employed,
      openingDepositsLocal: householdDepositAlloc[index],
      openingLoansLocal: householdLoanAlloc[index],
      conditionsIndex: 100,
      lastPayrollLocal: 0,
      lastBenefitsLocal: 0,
      lastTaxesLocal: 0,
      lastConsumptionLocal: 0,
      lastDepositInterestLocal: 0,
      lastInterestPaidLocal: 0,
      lastPrincipalPaidLocal: 0,
      originationsLastTurnLocal: 0,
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
    annualGrossOutputLocal:
      sector.annualValueAddedLocal /
      Math.max(0.1, 1 - (INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25)),
    annualIntermediateConsumptionLocal:
      (sector.annualValueAddedLocal /
        Math.max(0.1, 1 - (INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25))) *
      (INTERMEDIATE_INPUT_SHARE[sector.sectorType] ?? 0.25),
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
    performingLoansLocal: sector.regions.reduce((sum, row) => sum + row.loansLocal, 0),
    delinquentLoansLocal: 0,
    impairedLoansLocal: 0,
    recoveringLoansLocal: 0,
    writtenOffClaimsLocal: 0,
    legalForgivenessLocal: 0,
    recoveriesCumulativeLocal: 0,
    recoveryCleanTurns: 0,
    pricePressureStreak: 0,
    priceReliefStreak: 0,
    staffingStressStreak: 0,
    staffingBoomStreak: 0,
    lastStaffingAction: null,
    exitedCapacityLocal: 0,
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
    pricingPosture: 0,
    capacityUtilizationLastTurn: 0,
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

export { applyTerenaBackgroundCycle } from "./backgroundEconomyCycle";
export type {
  TerenaBackgroundCycleInput,
  TerenaBackgroundCycleResult,
} from "./backgroundEconomyCycle";
