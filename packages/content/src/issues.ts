/**
 * Canonical Terena issue catalogue (original terena_issues.json).
 * Issue IDs are stable; do not invent parallel IDs that break voter blocs.
 */
import issuesJson from "../terena/terena_issues.json" with { type: "json" };

export type CanonIssue = {
  id: string;
  name: string;
  dimension: string;
  low: string;
  high: string;
  /** Multiplayer enrichment  -  concise public description. */
  description: string;
  /** Statistical indicators that tend to move salience for this issue. */
  relatedIndicators: string[];
};

const ENRICHMENT: Record<string, { description: string; relatedIndicators: string[] }> = {
  ISS_LABOR: {
    description: "Rules on unions, bargaining and workplace power.",
    relatedIndicators: ["unemployment_rate", "household_income", "real_wage"],
  },
  ISS_WELFARE: {
    description: "Taxes, transfers and the breadth of public services.",
    relatedIndicators: ["gov_revenue", "gov_expenditure", "poverty_rate"],
  },
  ISS_OWNERSHIP: {
    description: "How far the state should own or direct strategic industries.",
    relatedIndicators: ["gdp", "gov_expenditure"],
  },
  ISS_TRADE: {
    description: "Open markets versus industrial protection and strategic trade policy.",
    relatedIndicators: ["gdp", "gdp_growth", "unemployment_rate"],
  },
  ISS_HOUSING: {
    description: "Housing supply, land use and affordability.",
    relatedIndicators: ["housing_affordability", "housing", "household_income"],
  },
  ISS_CLIMATE: {
    description: "Energy transition speed and climate investment.",
    relatedIndicators: ["carbon_emissions", "environmental_quality"],
  },
  ISS_LIBERTY: {
    description: "Civil liberties against state discretion and public order powers.",
    relatedIndicators: ["institutional_trust", "incarceration_rate"],
  },
  ISS_IMMIGRATION: {
    description: "Immigration levels, enforcement and integration.",
    relatedIndicators: ["net_migration", "population_growth", "social_cohesion"],
  },
  ISS_POLICING: {
    description: "Crime response, policing intensity and criminal justice priorities.",
    relatedIndicators: ["violent_crime_rate", "property_crime_rate", "public_safety"],
  },
  ISS_DECENT: {
    description: "How much authority rests with provinces versus the centre.",
    relatedIndicators: ["institutional_trust"],
  },
  ISS_EXEC: {
    description: "Presidential discretion versus legislative checks.",
    relatedIndicators: ["institutional_trust"],
  },
  ISS_REFORM: {
    description: "Electoral rules, ethics rules and institutional transparency.",
    relatedIndicators: ["institutional_trust"],
  },
  ISS_CONCORD: {
    description: "Depth of alignment with the Democratic Concord.",
    relatedIndicators: ["confidence"],
  },
  ISS_VASKARA: {
    description: "Policy toward Vaskara, from détente to deterrence.",
    relatedIndicators: ["confidence"],
  },
  ISS_DEFENSE: {
    description: "Defence spending and military readiness.",
    relatedIndicators: ["gov_expenditure", "budget_balance"],
  },
  ISS_COURTS: {
    description: "Judicial independence and the politicisation of the Court.",
    relatedIndicators: ["institutional_trust"],
  },
};

type RawIssue = {
  id: string;
  name: string;
  dimension: string;
  low: string;
  high: string;
};

const raw = (issuesJson as { issues: RawIssue[] }).issues;

export const CANON_ISSUES: CanonIssue[] = raw.map((issue) => {
  const extra = ENRICHMENT[issue.id] ?? {
    description: issue.name,
    relatedIndicators: [] as string[],
  };
  return {
    id: issue.id,
    name: issue.name,
    dimension: issue.dimension,
    low: issue.low,
    high: issue.high,
    description: extra.description,
    relatedIndicators: extra.relatedIndicators,
  };
});

export const CANON_ISSUE_IDS = CANON_ISSUES.map((i) => i.id);

export function getIssueById(id: string): CanonIssue | undefined {
  return CANON_ISSUES.find((i) => i.id === id);
}

export function listIssuesByDimension(dimension: string): CanonIssue[] {
  return CANON_ISSUES.filter((i) => i.dimension === dimension);
}
