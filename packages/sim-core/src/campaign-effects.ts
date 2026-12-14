/**
 * Differentiated campaign action profiles — not a single shared "support" button.
 * Support / salience / recognition trade-offs for Terena electorate + standing models.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 * Conceptual adaptation of AHD campaign action differentiation.
 */

import type { CampaignActionType } from "./electorate";

export type CampaignEffectProfile = {
  /** Latent electorate support weight (relative). */
  supportWeight: number;
  /** Issue/turnout salience nudge (−…+). */
  salienceDelta: number;
  /** Soft public-recognition standing bump after the action (0 = none). */
  recognitionDelta: number;
  /** Soft constituency familiarity bump. */
  familiarityDelta: number;
  primaryPurpose: string;
};

export const CAMPAIGN_EFFECT_PROFILES: Record<CampaignActionType, CampaignEffectProfile> = {
  fundraise: {
    supportWeight: 0.25,
    salienceDelta: 0,
    recognitionDelta: 0.008,
    familiarityDelta: 0,
    primaryPurpose: "Build campaign funds (war chest)",
  },
  advertise: {
    supportWeight: 0.85,
    salienceDelta: 0.015,
    recognitionDelta: 0.035,
    familiarityDelta: 0.005,
    primaryPurpose: "Raise public recognition and messaging reach",
  },
  canvass: {
    supportWeight: 1.15,
    salienceDelta: 0.005,
    recognitionDelta: 0.004,
    familiarityDelta: 0.03,
    primaryPurpose: "Local voter persuasion",
  },
  rally: {
    supportWeight: 1.0,
    salienceDelta: 0.04,
    recognitionDelta: 0.012,
    familiarityDelta: 0.01,
    primaryPurpose: "Energise supporters (salience / mobilisation)",
  },
  issue_position: {
    supportWeight: 0.7,
    salienceDelta: 0.05,
    recognitionDelta: 0.006,
    familiarityDelta: 0.004,
    primaryPurpose: "Issue appeal among attentive voters",
  },
  endorse_peer: {
    supportWeight: 0.55,
    salienceDelta: 0.01,
    recognitionDelta: 0.02,
    familiarityDelta: 0.002,
    primaryPurpose: "Credibility via political endorsement",
  },
  regional_tour: {
    supportWeight: 0.95,
    salienceDelta: 0.02,
    recognitionDelta: 0.015,
    familiarityDelta: 0.02,
    primaryPurpose: "Broader geographic outreach",
  },
};

export function campaignEffectProfile(action: CampaignActionType): CampaignEffectProfile {
  return CAMPAIGN_EFFECT_PROFILES[action];
}
