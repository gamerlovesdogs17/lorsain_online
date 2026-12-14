/**
 * Unelected / between-election political organizing catalogue.
 * Standing metrics have gameplay uses (career strength, NPC placement, agenda).
 *
 * Conceptual adaptation from AHD influence / political-operations action pricing
 * patterns — Terena uses monthly AP + bounded standing rather than US favorability.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

export type PoliticalStanding = {
  publicRecognition: number;
  constituencyFamiliarity: number;
  partyInfluence: number;
};

export type OrganizingActionId =
  | "constituency_outreach"
  | "party_organizing"
  | "policy_advocacy"
  | "ally_support";

export type OrganizingAction = {
  id: OrganizingActionId;
  label: string;
  description: string;
  apCost: number;
  /** Soft caps prevent early permanent runaway advantage. */
  maxPerTick: number;
  requiresParty: boolean;
  requiresAllyTarget: boolean;
  deltas: Partial<PoliticalStanding>;
  /** Affinity bump when ally_support succeeds. */
  allyAffinityDelta?: number;
};

export const DEFAULT_POLITICAL_STANDING: PoliticalStanding = {
  publicRecognition: 0.12,
  constituencyFamiliarity: 0.15,
  partyInfluence: 0.1,
};

export const ORGANIZING_ACTIONS: readonly OrganizingAction[] = [
  {
    id: "constituency_outreach",
    label: "Constituency outreach",
    description: "Meet local organisations and voters in your home seat.",
    apCost: 1,
    maxPerTick: 2,
    requiresParty: false,
    requiresAllyTarget: false,
    deltas: { constituencyFamiliarity: 0.06, publicRecognition: 0.02 },
  },
  {
    id: "party_organizing",
    label: "Party organising",
    description: "Volunteer for branch work and internal coordination.",
    apCost: 1,
    maxPerTick: 2,
    requiresParty: true,
    requiresAllyTarget: false,
    deltas: { partyInfluence: 0.07, publicRecognition: 0.015 },
  },
  {
    id: "policy_advocacy",
    label: "Public policy advocacy",
    description: "Publish and promote a focused issue argument.",
    apCost: 1,
    maxPerTick: 2,
    requiresParty: false,
    requiresAllyTarget: false,
    deltas: { publicRecognition: 0.05 },
  },
  {
    id: "ally_support",
    label: "Support a political ally",
    description: "Spend political capital backing a colleague's initiative.",
    apCost: 1,
    maxPerTick: 2,
    requiresParty: false,
    requiresAllyTarget: true,
    deltas: { partyInfluence: 0.02, publicRecognition: 0.01 },
    allyAffinityDelta: 0.08,
  },
] as const;

export function organizingActionById(id: string): OrganizingAction | undefined {
  return ORGANIZING_ACTIONS.find((a) => a.id === id);
}

export function clampStandingMetric(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(0.92, n));
}

/** Soft diminishing returns as a metric approaches the soft cap. */
export function applyStandingDelta(
  current: PoliticalStanding,
  deltas: Partial<PoliticalStanding>,
): PoliticalStanding {
  const next = { ...current };
  for (const key of Object.keys(deltas) as (keyof PoliticalStanding)[]) {
    const d = deltas[key];
    if (typeof d !== "number") continue;
    const cur = current[key];
    const damp = 1 - cur / 0.92;
    next[key] = clampStandingMetric(cur + d * Math.max(0.15, damp));
  }
  return next;
}

/** Composite used by career / placement (0–1). */
export function standingRecognitionScore(s: PoliticalStanding): number {
  return clampStandingMetric(
    s.publicRecognition * 0.45 +
      s.constituencyFamiliarity * 0.35 +
      s.partyInfluence * 0.2,
  );
}
