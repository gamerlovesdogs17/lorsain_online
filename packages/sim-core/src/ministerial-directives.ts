/**
 * Ministerial directive catalogue — Terena POLICY_LEVER mapping.
 * Conceptual inspiration from AHD cabinet/directives/rules.ts; lever IDs are Lorsain's.
 */

export type MinisterialDirectiveId =
  | "welfare_adjustment"
  | "labor_protection_shift"
  | "climate_ambition_shift"
  | "defense_posture"
  | "housing_support_shift";

export type MinisterialDirective = {
  id: MinisterialDirectiveId;
  label: string;
  portfolioHints: string[];
  lever: string;
  delta: number;
  apCost: number;
  description: string;
};

export const MINISTERIAL_DIRECTIVES: readonly MinisterialDirective[] = [
  {
    id: "welfare_adjustment",
    label: "Adjust welfare generosity",
    portfolioHints: ["social", "welfare", "finance", "economy"],
    lever: "welfare_generosity",
    delta: 0.15,
    apCost: 2,
    description: "Shift social spending posture within existing legal levers.",
  },
  {
    id: "labor_protection_shift",
    label: "Labor protection directive",
    portfolioHints: ["labor", "employment", "economy"],
    lever: "labor_protection",
    delta: 0.15,
    apCost: 2,
    description: "Strengthen or ease workplace protections via executive guidance.",
  },
  {
    id: "climate_ambition_shift",
    label: "Climate ambition",
    portfolioHints: ["environment", "energy", "climate"],
    lever: "climate_ambition",
    delta: 0.12,
    apCost: 2,
    description: "Adjust climate programme intensity.",
  },
  {
    id: "defense_posture",
    label: "Defence posture",
    portfolioHints: ["defence", "defense", "security"],
    lever: "defense_spending",
    delta: 0.1,
    apCost: 2,
    description: "Set near-term defence spending guidance.",
  },
  {
    id: "housing_support_shift",
    label: "Housing support",
    portfolioHints: ["housing", "social", "infrastructure"],
    lever: "housing_support",
    delta: 0.12,
    apCost: 2,
    description: "Redirect housing support priorities.",
  },
] as const;

export function directivesForPortfolio(portfolioName: string): MinisterialDirective[] {
  const n = portfolioName.toLowerCase();
  return MINISTERIAL_DIRECTIVES.filter((d) =>
    d.portfolioHints.some((h) => n.includes(h)),
  );
}

/** Invert direction when minister ideology opposes the default raise. */
export function signedDirectiveDelta(
  directive: MinisterialDirective,
  ideologyAxis: number | undefined,
  raisePreferred: boolean,
): number {
  const lean = ideologyAxis ?? 0;
  const preferRaise = raisePreferred ? lean >= -0.1 : lean > 0.25;
  return preferRaise ? Math.abs(directive.delta) : -Math.abs(directive.delta);
}
