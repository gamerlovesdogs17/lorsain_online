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
    blurb: "Persuades local voters; builds constituency familiarity",
    cost: 1,
    bestWhen: "Building a local base early",
  },
  {
    id: "rally",
    label: "Campaign rally",
    blurb: "Raises race salience and mobilises supporters",
    cost: 2,
    bestWhen: "Need a visible mid-campaign surge",
  },
  {
    id: "advertise",
    label: "Advertising",
    blurb: "Spends funds for reach and public recognition",
    cost: 2,
    bestWhen: "You have a war chest and need broader awareness",
  },
  {
    id: "fundraise",
    label: "Fundraising",
    blurb: "Builds campaign funds; little direct vote effect",
    cost: 1,
    bestWhen: "Preparing to advertise later",
  },
  {
    id: "issue_position",
    label: "Issue advocacy",
    blurb: "Stronger when salience is high; shapes attentive voters",
    cost: 1,
    bestWhen: "Your stances are set and the race is issue-focused",
  },
  {
    id: "endorse_peer",
    label: "Seek endorsements",
    blurb: "Credibility and modest recognition via allies",
    cost: 1,
    bestWhen: "Allied figures can lend credibility",
  },
  {
    id: "regional_tour",
    label: "Regional tour",
    blurb: "Broader geography; pairs with regional targeting",
    cost: 2,
    bestWhen: "Presidential or multi-constituency strategy",
  },
] as const;
