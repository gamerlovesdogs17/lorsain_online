/**
 * Campaign funds and volunteer organisation — resources with real uses.
 * Conceptual adaptation from AHD campaignManager / canvassing resource loops.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

import type { CampaignActionType } from "./electorate";

export type CampaignResources = {
  funds: number;
  volunteers: number;
};

export const DEFAULT_CAMPAIGN_RESOURCES: CampaignResources = {
  funds: 0,
  volunteers: 0,
};

/** Soft caps — prevent early insurmountable war chests. */
export const CAMPAIGN_FUNDS_SOFT_CAP = 12;
export const CAMPAIGN_VOLUNTEERS_SOFT_CAP = 8;

/** Advertise consumes funds when available; otherwise AP-only weaker push. */
export const ADVERTISE_FUND_COST = 2;
/** Rally benefits from volunteers but does not consume them. */

export function clampCampaignResources(r: CampaignResources): CampaignResources {
  return {
    funds: Math.max(0, Math.min(CAMPAIGN_FUNDS_SOFT_CAP, Number.isFinite(r.funds) ? r.funds : 0)),
    volunteers: Math.max(
      0,
      Math.min(CAMPAIGN_VOLUNTEERS_SOFT_CAP, Number.isFinite(r.volunteers) ? r.volunteers : 0),
    ),
  };
}

/** Resource deltas from performing an action (before soft caps). */
export function campaignResourceYield(
  action: CampaignActionType,
  opts?: { recognition?: number; partyInfluence?: number },
): Partial<CampaignResources> {
  const recognition = Math.max(0, Math.min(1, opts?.recognition ?? 0.2));
  const partyInf = Math.max(0, Math.min(1, opts?.partyInfluence ?? 0.15));
  switch (action) {
    case "fundraise":
      // Recognition improves fundraising; party influence slightly helps.
      return { funds: 1.1 + recognition * 1.2 + partyInf * 0.4 };
    case "canvass":
      return { volunteers: 0.35 + recognition * 0.15 };
    case "rally":
      return { volunteers: 0.55 + recognition * 0.1, funds: 0.25 };
    case "regional_tour":
      return { volunteers: 0.4 };
    default:
      return {};
  }
}

export function applyCampaignResourceYield(
  current: CampaignResources,
  action: CampaignActionType,
  opts?: { recognition?: number; partyInfluence?: number },
): CampaignResources {
  const y = campaignResourceYield(action, opts);
  return clampCampaignResources({
    funds: current.funds + (y.funds ?? 0),
    volunteers: current.volunteers + (y.volunteers ?? 0),
  });
}

/**
 * Intensity multiplier from spending/using campaign resources.
 * Advertise: spend funds for a stronger effect (or soft penalty if broke).
 * Canvass/rally: volunteers amplify without spending.
 */
export function campaignResourceIntensityBonus(
  action: CampaignActionType,
  resources: CampaignResources,
): { intensityMul: number; next: CampaignResources; spentFunds: number } {
  let next = { ...resources };
  let intensityMul = 1;
  let spentFunds = 0;

  if (action === "advertise") {
    if (next.funds >= ADVERTISE_FUND_COST) {
      next.funds -= ADVERTISE_FUND_COST;
      spentFunds = ADVERTISE_FUND_COST;
      intensityMul = 1.28;
    } else if (next.funds >= 1) {
      spentFunds = next.funds;
      next.funds = 0;
      intensityMul = 1.1;
    } else {
      intensityMul = 0.82; // unpaid ads underperform
    }
  } else if (action === "canvass") {
    intensityMul = 1 + Math.min(0.35, next.volunteers * 0.045);
  } else if (action === "rally") {
    intensityMul = 1 + Math.min(0.28, next.volunteers * 0.04);
  } else if (action === "regional_tour") {
    intensityMul = 1 + Math.min(0.22, next.volunteers * 0.03);
  }

  return {
    intensityMul: Number(intensityMul.toFixed(3)),
    next: clampCampaignResources(next),
    spentFunds,
  };
}
