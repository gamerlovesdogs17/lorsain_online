import { describe, expect, it } from "vitest";
import { POLITICAL_METRIC_FAMILIES } from "@/lib/politicalMetrics/families";
import { validateCatalog } from "@/lib/politicalLegislation/validate";
import { budgetKeyForLaw } from "@/lib/politicalLegislation/budgetKeys";
import { COST_INCOME_ANCHORS } from "@/lib/politicalLegislation/costAnchors";
import { computeLawCost } from "@/lib/politicalLegislation/costEngine";
import { TER_LAWS } from "./terLaws";

const TER_OPENING_BASE = {
  gdp: 3_240_000_000_000,
  population: 72_000_000,
};
const TER_BUDGET_KEYS = [
  "healthcare",
  "education",
  "socialSecurity",
  "defense",
  "infrastructure",
  "administration",
  "other",
];

describe("Terena substantive legislation catalogue", () => {
  it("passes the shared political-legislation validator", () => {
    expect(validateCatalog(TER_LAWS, "TER")).toEqual([]);
  });

  it("carries 63 primary subjects, a balanced secondary pool and six tax sliders", () => {
    expect(TER_LAWS.filter((law) => law.kind === "primary")).toHaveLength(63);
    expect(TER_LAWS.filter((law) => law.kind === "secondary")).toHaveLength(41);
    expect(TER_LAWS.filter((law) => law.kind === "tax")).toHaveLength(6);
    expect(new Set(TER_LAWS.map((law) => law.id)).size).toBe(TER_LAWS.length);
    expect(new Set(TER_LAWS.map((law) => law.title)).size).toBe(TER_LAWS.length);
  });

  it("defines every political metric primary and touches every metric twice or three times", () => {
    const primaries = TER_LAWS.filter((law) => law.kind === "primary");
    const primaryMetrics = primaries.map((law) => law.targets[0]?.metricId).sort();
    expect(primaryMetrics).toEqual(POLITICAL_METRIC_FAMILIES.map((family) => family.id).sort());
    const touches = new Map<string, number>();
    for (const law of TER_LAWS.filter((entry) => entry.kind === "secondary")) {
      for (const target of law.targets) {
        touches.set(target.metricId, (touches.get(target.metricId) ?? 0) + 1);
      }
    }
    for (const family of POLITICAL_METRIC_FAMILIES) {
      const count = touches.get(family.id) ?? 0;
      expect(count, family.id).toBeGreaterThanOrEqual(2);
      expect(count, family.id).toBeLessThanOrEqual(3);
    }
  });

  it("gives every program law five meaningful levels and a baseline", () => {
    for (const law of TER_LAWS) {
      if (law.kind === "tax") continue;
      expect(law.levels, law.id).toHaveLength(5);
      expect(law.baselineLevel, law.id).toBeGreaterThanOrEqual(0);
      expect(law.baselineLevel, law.id).toBeLessThanOrEqual(4);
      for (const level of law.levels!) {
        expect(level.name.trim().length, law.id).toBeGreaterThan(2);
        expect(level.description.trim().length, law.id).toBeGreaterThan(8);
      }
      expect(law.levels![0].gdpCostFraction, `${law.id} level 0`).toBeUndefined();
      expect(law.levels![0].gdpRevenueFraction, `${law.id} level 0`).toBeUndefined();
    }
  });

  it("covers each mandated policy area with at least one substantive subject", () => {
    const ids = new Set(TER_LAWS.map((law) => law.id));
    const requiredSecondaries = [
      "labourRelations",
      "workplaceSafety",
      "publicHealth",
      "socialInsurance",
      "earlyEducation",
      "vocationalTraining",
      "housingSupply",
      "publicTransit",
      "cleanEnergy",
      "emissions",
      "agriculture",
      "competition",
      "tradeIndustry",
      "publicOwnership",
      "sentencing",
      "policingOversight",
      "immigration",
      "citizenship",
      "privacyLocalDemocracy",
      "electionsEthics",
      "campaignFinance",
      "provincialAutonomy",
      "armedForces",
      "diplomacy",
    ];
    for (const slug of requiredSecondaries) {
      expect(ids.has(`ter.sec.${slug}`), slug).toBe(true);
    }
  });

  it("keeps day-one programme cost above zero in all seven Terena budget categories", () => {
    const rawByKey = new Map<string, number>();
    for (const law of TER_LAWS) {
      if (law.kind === "tax") continue;
      const level = law.baselineLevel ?? 0;
      if (level === 0) continue;
      const cost = computeLawCost(law.levels![level], TER_OPENING_BASE, "TER", null).cost;
      const key = budgetKeyForLaw(law);
      rawByKey.set(key, (rawByKey.get(key) ?? 0) + cost);
    }
    for (const key of TER_BUDGET_KEYS) {
      expect(rawByKey.get(key) ?? 0, key).toBeGreaterThan(0);
    }
    expect(COST_INCOME_ANCHORS.TER).toBeGreaterThan(0);
  });

  it("uses plain player-facing copy without dashes or internal currency codes", () => {
    for (const law of TER_LAWS) {
      const copy = [
        law.title,
        law.description,
        ...(law.levels ?? []).flatMap((level) => [level.name, level.description]),
      ];
      for (const text of copy) {
        expect(text, law.id).not.toMatch(/[\u2013\u2014]/);
        expect(text, law.id).not.toMatch(/\bTRN\b/);
        expect(text, law.id).not.toMatch(/\b(?:ObjectId|undefined|null)\b/);
      }
    }
  });
});
