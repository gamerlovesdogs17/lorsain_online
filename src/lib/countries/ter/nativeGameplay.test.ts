import { describe, expect, it } from "vitest";
import { TER_CABINET_MECHANICS } from "./cabinet/positions";
import { resolveNationalMetricValue } from "@/lib/cabinet/nationalMetricSource";
import { buildTerenaBudgetConfig } from "./rules/budget";
import snapshot from "./data/terena_provisional_economy_2028.json";
import type { FederalBudget } from "@/lib/db/types/budget";
import type { CentralBank } from "@/lib/db/types/centralBank";
import { TER_ECONOMY } from "./economy";
import { SOVEREIGN_CORP_LEGAL_STRUCTURE } from "@/lib/seeds/reference/budgets";
import {
  getDefaultLegalStructureId,
  getLegalStructureForCorp,
} from "@/lib/corporations/legalStructure";
import {
  convertStartingAnchorToLocal,
  resolveStartingCurrency,
} from "@/lib/constants/characterWealth";
import { computeFoundingCosts, getFoundingFxRate } from "@/lib/corporations/foundingCosts";
import { CORPORATION_STARTING_CAPITAL } from "@/lib/constants/corporations";
import { buildOnboardingStepContent } from "@/lib/onboarding/checklist";

describe("Terena using native business and player progression", () => {
  it("connects the finance ministry to authoritative native fiscal and monetary indicators", () => {
    const budget = buildTerenaBudgetConfig(snapshot, new Date(0));
    const mechanics = TER_CABINET_MECHANICS.minister_of_finance;
    const values = new Map(
      mechanics.nationalMetrics
        .filter((m) => m.source)
        .map((metric) => [
          metric.metricId,
          resolveNationalMetricValue({
            metric,
            nationalMetricsDoc: null,
            stateMetrics: [],
            budget: { economicFactors: budget.economicFactors } as FederalBudget,
            bank: { primeRate: 4.5 } as CentralBank,
          }),
        ])
    );
    expect(Object.fromEntries(values)).toEqual({
      gdpGrowth: 0.8,
      inflationRate: 3.2,
      interestRate: 4.5,
    });
  });
  it("uses the existing neutral company form for private, public and sovereign issuers", () => {
    expect(TER_ECONOMY.sovereignCorpLegalStructure).toBe("generic_corp");
    expect(SOVEREIGN_CORP_LEGAL_STRUCTURE.TER).toBe("generic_corp");
    for (const isPrivate of [true, false]) {
      expect(getDefaultLegalStructureId("TER", { isPrivate })).toBe("generic_corp");
      expect(getLegalStructureForCorp({ countryId: "TER", isPrivate }).taxTreatment).toBe(
        "standard"
      );
    }
  });
  it("keeps native starting funds and both founding money legs in the same frozen TRN units", () => {
    const rates = { TRN: 2.5 }; // Synthetic rate, not an authored starting FX value.
    expect(resolveStartingCurrency("ter", rates).currencyCode).toBe("TRN");
    const foundingRate = getFoundingFxRate("TER", true, rates);
    expect(foundingRate).toBe(2.5);
    const costs = computeFoundingCosts({
      startingCapitalAnchor: CORPORATION_STARTING_CAPITAL,
      foundingRate,
    });
    expect(costs.corpStartingCapital).toBe(
      convertStartingAnchorToLocal(CORPORATION_STARTING_CAPITAL, "TER", rates)
    );
    expect(costs.totalPlayerCost).toBe(costs.corpStartingCapital);
    expect(costs.confidencePremiumLocal).toBe(0);
  });
  it("retains native company, investment, union, campaign and political onboarding routes", () => {
    const steps = buildOnboardingStepContent({ countryId: "TER", homeState: "FDV" });
    expect(steps.find((step) => step.id === "scout-state")?.title).toBe("Scout your home province");
    expect(steps.find((step) => step.id === "found-company")?.link).toBe(
      "/market?tab=stocks&exchange=TER"
    );
    expect(steps.find((step) => step.id === "invest")?.link).toBe(
      "/market?tab=stocks&exchange=TER"
    );
    expect(steps.find((step) => step.id === "campaign-action")?.link).toBe("/actions");
    expect(steps.find((step) => step.id === "back-union")?.link).toContain("ter");
    expect(steps.find((step) => step.id === "first-vote")?.optional).toBe(true);
  });
});
