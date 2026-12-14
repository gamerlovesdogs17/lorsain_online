/**
 * Interest-group decision helpers — endorsement / legislative response.
 * Builds on INTEREST_GROUPS catalogue; no Mongo corporate import.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

import {
  INTEREST_GROUPS,
  interestGroupAlignment,
  interestGroupById,
  type InterestGroup,
} from "./interest-groups";

export type InterestGroupDecision = {
  groupId: string;
  accept: boolean;
  alignment: number;
  reason: "aligned" | "opposed" | "indifferent" | "unknown_group";
};

/** Endorse when alignment clears threshold; opposed when strongly negative. */
export function evaluateInterestGroupEndorsement(
  groupId: string,
  stances: Record<string, number>,
  opts?: { threshold?: number; opposeBelow?: number },
): InterestGroupDecision {
  const group = interestGroupById(groupId);
  if (!group) {
    return { groupId, accept: false, alignment: 0, reason: "unknown_group" };
  }
  const alignment = interestGroupAlignment(group, stances);
  const threshold = opts?.threshold ?? 0.55;
  const opposeBelow = opts?.opposeBelow ?? -0.15;
  if (alignment >= threshold) {
    return { groupId, accept: true, alignment, reason: "aligned" };
  }
  if (alignment <= opposeBelow) {
    return { groupId, accept: false, alignment, reason: "opposed" };
  }
  return { groupId, accept: false, alignment, reason: "indifferent" };
}

/**
 * Soft campaign intensity from an organizational endorsement.
 * Bounded — never a landslide transfer.
 */
export function interestGroupEndorsementIntensityBonus(
  group: InterestGroup,
  alignment: number,
): number {
  const a = Math.max(0, Math.min(1, alignment));
  return Number((1 + group.influenceWeight * 0.08 * a).toFixed(3));
}

/** Groups that care about a given ISS_* issue. */
export function interestGroupsForIssue(issueId: string): InterestGroup[] {
  return INTEREST_GROUPS.filter((g) => Object.prototype.hasOwnProperty.call(g.issueLean, issueId));
}

export type LegislativeIgResponse = {
  groupId: string;
  stance: "support" | "oppose" | "watch";
  alignmentShift: number;
};

/** How an IG reacts to a bill provision issue lean (−1…1 direction of change). */
export function interestGroupLegislativeResponse(
  group: InterestGroup,
  issueId: string,
  provisionDirection: number,
): LegislativeIgResponse {
  const prefer = group.issueLean[issueId];
  if (typeof prefer !== "number") {
    return { groupId: group.id, stance: "watch", alignmentShift: 0 };
  }
  // Positive direction that matches preferred lean → support
  const agree = -Math.sign(prefer) * Math.sign(provisionDirection);
  // prefer negative (left) + raise welfare (positive delta in our sim) — Terena mapping varies;
  // use: if provisionDirection moves toward prefer, support.
  const toward = provisionDirection * prefer;
  if (toward > 0.05) {
    return {
      groupId: group.id,
      stance: "support",
      alignmentShift: 0.04 * group.influenceWeight,
    };
  }
  if (toward < -0.05) {
    return {
      groupId: group.id,
      stance: "oppose",
      alignmentShift: -0.04 * group.influenceWeight,
    };
  }
  void agree;
  return { groupId: group.id, stance: "watch", alignmentShift: 0 };
}
