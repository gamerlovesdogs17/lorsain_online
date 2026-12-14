/**
 * Pairwise political affinity updates — portable rules for NPC/player relationships.
 *
 * Conceptual adaptation from AHD influence mechanics (pricing lives elsewhere;
 * this module only covers signed affinity/trust deltas with clamps).
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0 (influence domain inspiration)
 */

export type AffinityState = {
  affinity: number;
  trust: number;
};

export function clampUnit(n: number, min = -1, max = 1): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, n));
}

export function applyAffinityDelta(
  state: AffinityState,
  affinityDelta: number,
  trustDelta = 0,
): AffinityState {
  return {
    affinity: clampUnit(state.affinity + affinityDelta),
    trust: clampUnit(state.trust + trustDelta),
  };
}

/** Suggested deltas for common political interactions (authoritative callers may scale). */
export const INTERACTION_DELTAS = {
  endorsement_given: { affinity: 0.15, trust: 0.05 },
  endorsement_received: { affinity: 0.12, trust: 0.08 },
  legislative_coop: { affinity: 0.08, trust: 0.06 },
  legislative_oppose: { affinity: -0.1, trust: -0.04 },
  public_attack: { affinity: -0.2, trust: -0.12 },
  leadership_support: { affinity: 0.18, trust: 0.1 },
  leadership_challenge: { affinity: -0.25, trust: -0.15 },
  appointment: { affinity: 0.22, trust: 0.14 },
  broken_commitment: { affinity: -0.3, trust: -0.35 },
} as const;

export type InteractionKind = keyof typeof INTERACTION_DELTAS;
