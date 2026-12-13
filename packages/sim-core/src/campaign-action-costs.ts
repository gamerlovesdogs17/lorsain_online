/**
 * Differentiated campaign action costs for Lorsain's monthly action economy.
 * Conceptual inspiration from AHD `campaignActionPrices.ts` (funds/currency),
 * remapped to political action points — not a direct port of AHD daily pricing.
 */

import type { CampaignActionType } from "./electorate";

/** Political actions consumed (monthly allowance). */
export const CAMPAIGN_ACTION_COSTS: Record<CampaignActionType, number> = {
  canvass: 1,
  rally: 2,
  advertise: 2,
  fundraise: 1,
  issue_position: 1,
  endorse_peer: 1,
  regional_tour: 2,
};

export function campaignActionCost(action: CampaignActionType): number {
  return CAMPAIGN_ACTION_COSTS[action] ?? 1;
}

export type CampaignActionMeta = {
  id: CampaignActionType;
  label: string;
  blurb: string;
  cost: number;
  /** Soft hint — never claim optimality */
  bestWhen: string;
};

export const CAMPAIGN_ACTION_CATALOGUE: readonly CampaignActionMeta[] = [
  {
    id: "canvass",
    label: "Constituency outreach",
    blurb: "Doorstep and local organising in the district",
    cost: 1,
    bestWhen: "Building a local base early",
  },
  {
    id: "rally",
    label: "Campaign rally",
    blurb: "Stronger bump with faster diminishing returns",
    cost: 2,
    bestWhen: "Need a visible mid-campaign surge",
  },
  {
    id: "advertise",
    label: "Advertising",
    blurb: "Paid visibility across the race",
    cost: 2,
    bestWhen: "Broadening recognition beyond the base",
  },
  {
    id: "fundraise",
    label: "Fundraising",
    blurb: "Modest support bump; signals capacity",
    cost: 1,
    bestWhen: "Conserving actions while staying active",
  },
  {
    id: "issue_position",
    label: "Issue advocacy",
    blurb: "Push a salient policy message",
    cost: 1,
    bestWhen: "Your stances are set and distinctive",
  },
  {
    id: "endorse_peer",
    label: "Seek endorsements",
    blurb: "Court public support from other politicians",
    cost: 1,
    bestWhen: "Allied figures can lend credibility",
  },
  {
    id: "regional_tour",
    label: "Regional tour",
    blurb: "Broader geography push",
    cost: 2,
    bestWhen: "Multi-member races spanning a larger area",
  },
] as const;
