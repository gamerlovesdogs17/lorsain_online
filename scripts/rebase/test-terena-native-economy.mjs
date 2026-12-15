import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildTerenaBudgetConfig } from "../../src/lib/countries/ter/rules/budget.ts";
import { buildTerenaMonetarySeed } from "../../src/lib/countries/ter/rules/monetarySeed.ts";
import {
  assertOpeningTerenaDraft,
  assertTerenaFiscalReconciliation,
  TERENA_LABOR_AGES,
} from "../../src/lib/countries/ter/rules/seedPolicy.ts";
import { buildNominalRegionEconomy } from "../../src/lib/countries/ter/rules/economicInitialization.ts";

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const snapshot = json("../../src/lib/countries/ter/data/terena_provisional_economy_2028.json");
const geography = json("../../src/lib/countries/ter/data/terena_geography.json");
const client = json("../../src/lib/countries/ter/data/clientConfig.json");
const now = new Date("2028-01-01T00:00:00Z");
const config = buildTerenaBudgetConfig(snapshot, now);
const monetary = {
  exchangeQuote: { trnPerUsd: snapshot.currency.trnPerUsd, usdPerTrn: snapshot.currency.usdPerTrn },
  openingPolicyRate: snapshot.currency.policyRatePercent,
  monetaryBaseline: { targetInflation: snapshot.currency.targetInflationPercent },
};

test("authored tax bases and rates reconcile without residual revenue", () => {
  const b = config.taxBaseRatios,
    r = config.seedTaxRatesOverride;
  const lines = [
    b.taxableIncome * r.incomeTax,
    b.corporateProfits * r.domesticCorporateTax * 0.75,
    b.corporateProfits * r.foreignCorporateTax * 0.25,
    b.wagesAndSalaries * r.payrollTax,
    b.importValue * r.tariffs,
    b.taxableSales * r.salesTax,
  ].map((value) => Math.round((config.gdp * value) / 100));
  assert.equal(
    lines.reduce((a, b) => a + b, 0),
    snapshot.government.annualRevenueTrn
  );
  assert.equal(config.otherRevenue, 0);
  assert.equal(r.incomeTaxLow, r.incomeTaxHigh);
});

test("program purposes plus a single debt coupon reconcile annual expenditure", () => {
  assert.equal(
    config.baselineSpendingByCategory.socialSecurity,
    snapshot.government.annualSpendingByPurposeTrn.socialProtection
  );
  const interest = Math.round(config.debt.principal * config.debt.interestRate);
  const programs = Object.values(config.baselineSpendingByCategory).reduce((a, b) => a + b, 0);
  assert.equal(interest, snapshot.government.annualDebtInterestTrn);
  assert.equal(
    programs + interest + config.baselineStateGrants,
    snapshot.government.annualExpenditureTrn
  );
  assert.equal(config.debt.principal / config.gdp, 0.65);
  assert.equal(
    config.debt.ceiling - config.debt.principal,
    snapshot.government.annualBorrowingRequirementTrn
  );
});

test("fiscal reconciliation rejects mismatched native results", () => {
  const budget = {
    revenue: { total: snapshot.government.annualRevenueTrn },
    spending: {
      total: snapshot.government.annualExpenditureTrn,
      debtInterest: snapshot.government.annualDebtInterestTrn,
    },
    surplus: snapshot.government.annualFiscalBalanceTrn,
  };
  assertTerenaFiscalReconciliation(budget, snapshot.government);
  assert.throws(() =>
    assertTerenaFiscalReconciliation({ ...budget, surplus: 0 }, snapshot.government)
  );
  assert.throws(() =>
    assertTerenaFiscalReconciliation(
      { ...budget, spending: { ...budget.spending, debtInterest: 0 } },
      snapshot.government
    )
  );
});

test("native quote and bank documents retain currency direction and percentage units", () => {
  const { rates, bank } = buildTerenaMonetarySeed(monetary, now);
  assert.equal(rates.rate, 2);
  assert.equal(rates.baseRate, 2);
  assert.equal(rates.currencyCode, "TRN");
  assert.equal(bank.primeRate, 4.5);
  assert.equal(bank.targetInflationOverride, 2);
  assert.equal(bank.externalBroadMoney, undefined);
  assert.equal(bank.reserveBalance, undefined);
  assert.equal(bank.forexRevenue, 0);
});

test("monetary validation rejects inverted, invalid and unlabelled quotes", () => {
  for (const quote of [
    { trnPerUsd: 2, usdPerTrn: 2 },
    { trnPerUsd: 0, usdPerTrn: 0.5 },
    { trnPerUsd: NaN, usdPerTrn: 0.5 },
  ])
    assert.throws(() => buildTerenaMonetarySeed({ ...monetary, exchangeQuote: quote }, now));
  assert.throws(() => buildTerenaMonetarySeed(monetary, new Date(NaN)));
});

test("draft eligibility rejects other worlds, players and progressed turns", () => {
  for (const turn of [0, 1])
    assertOpeningTerenaDraft({ preset: "2028-default", currentTurn: turn, isActive: false }, 0);
  for (const currentTurn of [-1, 2, 0.5, NaN, undefined])
    assert.throws(() =>
      assertOpeningTerenaDraft({ preset: "2028-default", currentTurn, isActive: false }, 0)
    );
  assert.throws(() => assertOpeningTerenaDraft({ preset: "2027-default", currentTurn: 0 }, 0));
  assert.throws(() =>
    assertOpeningTerenaDraft({ preset: "2028-default", currentTurn: 0, isActive: false }, 1)
  );
  assert.throws(() => assertOpeningTerenaDraft(null, 0));
  assert.equal(TERENA_LABOR_AGES.workingAgeEligible, 18);
  assert.equal(TERENA_LABOR_AGES.retirementAgeEligible, 65);
});

test("actual regional inputs reconcile across native million/full-currency representations", () => {
  const plan = buildNominalRegionEconomy(geography.provinces, snapshot.nominalInput);
  assert.equal(plan.rows.length, 21);
  assert.equal(plan.repEcon.population, 72_000_000);
  assert.equal(plan.repEcon.gdp, 3_240_000_000_000);
  assert.ok(Math.abs(plan.rows.reduce((sum, row) => sum + row.gdp, 0) - 3_240_000) < 1e-6);
  assert.throws(() =>
    buildNominalRegionEconomy(geography.provinces, { ...snapshot.nominalInput, nationalGdp: 100 })
  );
});

test("generated client monetary fields match the authored provisional conditions", () => {
  assert.equal(client.config.centralBank.defaultPrimeRate, snapshot.currency.policyRatePercent);
  assert.equal(client.config.usdExchangeRate, snapshot.currency.usdPerTrn);
  assert.equal(client.config.status, "coming-soon");
});
