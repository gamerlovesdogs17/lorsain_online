/**
 * Selective interest-group foundation for Terena.
 * Limited set with policy preferences — not a full AHD corporate import.
 *
 * Conceptual inspiration from AHD unions / political organizations inventories;
 * Terena IDs and issue keys are local.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

export type InterestGroupCategory =
  | "labor"
  | "business"
  | "agriculture"
  | "environment"
  | "professional";

export type InterestGroup = {
  id: string;
  name: string;
  category: InterestGroupCategory;
  /** Preferred ISS_* stance directions: -1 left/liberal … +1 right/conservative in Terena issue space. */
  issueLean: Record<string, number>;
  /** Soft power 0–1 for endorsement / news significance weighting. */
  influenceWeight: number;
  summary: string;
};

export const INTEREST_GROUPS: readonly InterestGroup[] = [
  {
    id: "ig_labour_congress",
    name: "Terena Labour Congress",
    category: "labor",
    issueLean: { ISS_LABOR: -0.7, ISS_WELFARE: -0.55, ISS_TAX: -0.4 },
    influenceWeight: 0.72,
    summary: "National union federation emphasising workplace protections and social insurance.",
  },
  {
    id: "ig_chamber",
    name: "National Chamber of Commerce",
    category: "business",
    issueLean: { ISS_TAX: 0.55, ISS_LABOR: 0.45, ISS_REGULATION: 0.5 },
    influenceWeight: 0.68,
    summary: "Employer association favouring lighter regulation and competitive tax settings.",
  },
  {
    id: "ig_farmers",
    name: "Terena Farmers' Union",
    category: "agriculture",
    issueLean: { ISS_AGRICULTURE: -0.35, ISS_TRADE: 0.25, ISS_ENVIRONMENT: 0.2 },
    influenceWeight: 0.55,
    summary: "Agricultural producers seeking stable markets and practical rural investment.",
  },
  {
    id: "ig_green_alliance",
    name: "Coastal Green Alliance",
    category: "environment",
    issueLean: { ISS_ENVIRONMENT: -0.75, ISS_ENERGY: -0.6, ISS_TRANSPORT: -0.4 },
    influenceWeight: 0.48,
    summary: "Environmental coalition pressing climate ambition and habitat protection.",
  },
  {
    id: "ig_medical",
    name: "College of Physicians",
    category: "professional",
    issueLean: { ISS_HEALTH: -0.5, ISS_WELFARE: -0.25, ISS_EDUCATION: -0.2 },
    influenceWeight: 0.5,
    summary: "Professional body focused on health capacity and clinical standards.",
  },
] as const;

export function interestGroupById(id: string): InterestGroup | undefined {
  return INTEREST_GROUPS.find((g) => g.id === id);
}

/** Alignment of a politician issue stance map (−1…1) with a group's lean (−1…1 best). */
export function interestGroupAlignment(
  group: InterestGroup,
  stances: Record<string, number>,
): number {
  const keys = Object.keys(group.issueLean);
  if (!keys.length) return 0;
  let sum = 0;
  let n = 0;
  for (const k of keys) {
    const lean = group.issueLean[k]!;
    const stance = stances[k];
    if (typeof stance !== "number" || !Number.isFinite(stance)) continue;
    // Distance on −1…1 axis → compatibility
    const dist = Math.abs(stance - lean) / 2;
    sum += 1 - dist;
    n += 1;
  }
  if (!n) return 0;
  return Math.max(-1, Math.min(1, sum / n));
}

/** Whether an interest group would plausibly endorse given alignment threshold. */
export function wouldEndorse(
  group: InterestGroup,
  stances: Record<string, number>,
  threshold = 0.55,
): boolean {
  return interestGroupAlignment(group, stances) >= threshold;
}
