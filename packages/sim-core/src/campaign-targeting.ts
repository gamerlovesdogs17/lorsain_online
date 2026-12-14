/**
 * Geographic / demographic campaign targeting for Terena.
 * Conceptual adaptation from AHD campaignTargeting — only scopes the sim models.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

import type { CampaignActionType } from "./electorate";

export type CampaignGeoScope = "home" | "regional" | "broad";

export type CampaignTargetingInput = {
  action: CampaignActionType;
  geoScope: CampaignGeoScope;
  /** True when the election constituency matches the candidate's home seat. */
  inHomeConstituency: boolean;
  /** True for presidential / national races where regional tour is meaningful. */
  isNationalRace: boolean;
  /**
   * Optional voter-bloc archetype focus (must exist in constituency blocs).
   * Only amplifies outreach / issue messaging — never invents demographics.
   */
  blocArchetype?: string | null;
  /** Whether that archetype is present in the authoritative bloc pack for this race. */
  blocPresent?: boolean;
};

/**
 * Intensity multiplier applied to applyCampaignEffect.
 * Home focus rewards local work; broad/regional tour pays off on national races.
 */
export function campaignTargetIntensity(input: CampaignTargetingInput): number {
  let intensity = 1;

  switch (input.geoScope) {
    case "home":
      intensity = input.inHomeConstituency ? 1.15 : 0.85;
      break;
    case "regional":
      intensity = input.isNationalRace ? 1.1 : 1.05;
      if (input.action !== "regional_tour" && input.action !== "advertise") {
        intensity *= 0.95;
      }
      break;
    case "broad":
      intensity = input.isNationalRace ? 1.08 : 0.9;
      if (input.action === "canvass") intensity *= 0.85;
      break;
  }

  if (input.blocArchetype && input.blocPresent) {
    if (input.action === "canvass" || input.action === "issue_position" || input.action === "rally") {
      intensity *= 1.12;
    } else {
      intensity *= 1.03;
    }
  } else if (input.blocArchetype && !input.blocPresent) {
    // Invalid demographic claim — mild penalty, not free targeting
    intensity *= 0.9;
  }

  return Math.max(0.35, Math.min(1.45, Number(intensity.toFixed(3))));
}

export const CAMPAIGN_GEO_SCOPES: Array<{
  id: CampaignGeoScope;
  label: string;
  hint: string;
}> = [
  { id: "home", label: "Home constituency", hint: "Strongest for district races you live in" },
  { id: "regional", label: "Regional focus", hint: "Province-scale push; suits tours & ads" },
  { id: "broad", label: "Broad / national", hint: "Presidential and multi-region messaging" },
];
