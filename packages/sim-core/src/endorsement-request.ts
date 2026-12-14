/**
 * Explainable NPC response to a human endorsement request.
 * Uses public-ish inputs only — no hidden electoral truth.
 */

export type EndorsementDecision = {
  accept: boolean;
  reason: "aligned" | "friendly" | "loyal_but_wary" | "opposed" | "indifferent" | "autonomy_off";
  score: number;
};

export function evaluateNpcEndorsementRequest(input: {
  ideologyDistance: number; // 0 identical … 1 opposite
  affinity: number; // −1…1 from NPC toward requester
  partyLoyalty: number; // 0…1
  sameParty: boolean;
  relationshipsAutonomy: boolean;
  /**
   * Soft-capped composite political standing of the requester (0…~0.92).
   * Raises willingness slightly — never overrides strong opposition.
   */
  requesterStanding?: number | null;
}): EndorsementDecision {
  if (!input.relationshipsAutonomy) {
    return { accept: false, reason: "autonomy_off", score: 0 };
  }
  const compat = 1 - Math.max(0, Math.min(1, input.ideologyDistance));
  const aff = input.affinity;
  const partyBoost = input.sameParty ? 0.12 + input.partyLoyalty * 0.1 : -0.05;
  const standing = Math.max(0, Math.min(1, input.requesterStanding ?? 0.2));
  const standingBoost = standing * 0.12;
  const score = Number((compat * 0.55 + aff * 0.35 + partyBoost + standingBoost).toFixed(3));

  if (score >= 0.45) {
    return {
      accept: true,
      reason: aff >= 0.2 ? "friendly" : "aligned",
      score,
    };
  }
  if (score >= 0.25 && input.sameParty && input.partyLoyalty >= 0.55) {
    return { accept: true, reason: "loyal_but_wary", score };
  }
  if (aff <= -0.35 || compat < 0.25) {
    return { accept: false, reason: "opposed", score };
  }
  return { accept: false, reason: "indifferent", score };
}
