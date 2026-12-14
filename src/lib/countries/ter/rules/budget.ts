import type { NationalBudgetSeedConfig } from "@/lib/seeds/reference/budgets";
import type snapshotShape from "../data/terena_provisional_economy_2028.json";

/** Effective tax rates calibrate the native bases without an unexplained revenue residual. */
export function buildTerenaBudgetConfig(
  snapshot: typeof snapshotShape,
  now: Date
): NationalBudgetSeedConfig {
  const spending = snapshot.government.annualSpendingByPurposeTrn;
  return {
    budgetId: "TER",
    countryId: "TER",
    fiscalYear: 2028,
    population: snapshot.national.population,
    gdp: snapshot.national.gdpTrnPerYear,
    currencyCode: "TRN",
    economicFactors: {
      gdpGrowth: snapshot.national.realGdpGrowthPercent,
      inflationRate: snapshot.national.inflationPercent,
      wageGrowth: 3.2,
      tradeGrowth: 0,
      lastUpdated: now,
    },
    taxBaseRatios: {
      taxableIncome: 0.52,
      corporateProfits: 0.2,
      wagesAndSalaries: 0.52,
      importValue: 0.31,
      taxableSales: 0.6,
    },
    seedTaxRatesOverride: {
      incomeTax: 25,
      incomeTaxLow: 25,
      incomeTaxMiddle: 25,
      incomeTaxHigh: 25,
      domesticCorporateTax: 25,
      foreignCorporateTax: 25,
      payrollTax: 10,
      salesTax: 18,
      tariffs: 0,
    },
    otherRevenue: 0,
    debt: {
      principal: snapshot.government.debtPrincipalTrn,
      interestRate: 0.04,
      ceiling:
        snapshot.government.debtPrincipalTrn + snapshot.government.annualBorrowingRequirementTrn,
      ceilingLastRaisedYear: 2028,
    },
    creditRating: "A",
    calibratedSpendingBaseline: true,
    skipLegacyLegislation: true,
    baselineSpendingByCategory: {
      healthcare: spending.health,
      education: spending.education,
      socialSecurity: spending.socialProtection,
      defense: spending.defence,
      infrastructure: spending.infrastructure,
      administration: spending.administration,
      other: spending.other,
    },
    baselineStateGrants: 0,
    policyDefaults: {},
    policyOptionOverrides: {},
    taxPolicyIds: {},
  };
}
