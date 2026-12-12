/**
 * Hidden electorate model — client APIs must never expose raw support vectors.
 * Polls are noisy observations of the same underlying state.
 */

import type { StvBallot } from "./stv";

export type CampaignActionType =
  | "canvass"
  | "rally"
  | "advertise"
  | "fundraise"
  | "issue_position"
  | "endorse_peer"
  | "regional_tour";

export type ElectorateState = {
  /** Per-candidate latent support shares (sum ≈ 1). Hidden. */
  support: Record<string, number>;
  /** Issue salience 0..1 — campaign actions nudge related support. */
  salience: number;
  seed: number;
};

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n));
}

function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSupport(support: Record<string, number>): Record<string, number> {
  const sum = Object.values(support).reduce((s, v) => s + Math.max(0, v), 0) || 1;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(support)) out[k] = Math.max(0, v) / sum;
  return out;
}

const ACTION_EFFECT: Record<CampaignActionType, number> = {
  canvass: 0.035,
  rally: 0.05,
  advertise: 0.04,
  fundraise: 0.015,
  issue_position: 0.03,
  endorse_peer: 0.025,
  regional_tour: 0.045,
};

/** Diminishing returns: each prior action of same type on same candidate softens effect. */
export function applyCampaignEffect(
  state: ElectorateState,
  candidateId: string,
  action: CampaignActionType,
  priorSameActions: number,
): ElectorateState {
  const base = ACTION_EFFECT[action] ?? 0.02;
  const diminished = base / (1 + priorSameActions * 0.65);
  const boost = diminished * (0.7 + state.salience * 0.6);
  const next = { ...state.support };
  next[candidateId] = (next[candidateId] ?? 0.01) + boost;
  // Mild drain from rivals
  for (const k of Object.keys(next)) {
    if (k !== candidateId) next[k] = Math.max(0.001, (next[k] ?? 0) * (1 - boost * 0.15));
  }
  return {
    ...state,
    support: normalizeSupport(next),
  };
}

/** Generate synthetic ranked ballots from hidden support (for STV counting). */
export function generateHiddenBallots(
  state: ElectorateState,
  candidateOrder: string[],
  ballotCount = 1000,
): StvBallot[] {
  const rnd = mulberry32(state.seed >>> 0);
  const support = normalizeSupport(state.support);
  const ballots: StvBallot[] = [];
  for (let i = 0; i < ballotCount; i++) {
    // Sample first preference proportional to support, then random remaining order biased by support
    const scores = candidateOrder.map((id) => ({
      id,
      s: (support[id] ?? 0.001) * (0.85 + rnd() * 0.3),
    }));
    scores.sort((a, b) => b.s - a.s);
    ballots.push({ ranking: scores.map((x) => x.id) });
  }
  return ballots;
}

/** Imperfect poll — never returns exact hidden shares. */
export function pollFromHidden(
  state: ElectorateState,
  candidateOrder: string[],
): { shares: Record<string, number>; marginOfError: number } {
  const rnd = mulberry32((state.seed ^ 0x9e3779b9) >>> 0);
  const moe = 0.03 + rnd() * 0.02;
  const noisy: Record<string, number> = {};
  for (const id of candidateOrder) {
    const trueShare = state.support[id] ?? 0;
    noisy[id] = clamp01(trueShare + (rnd() - 0.5) * moe * 2);
  }
  return { shares: normalizeSupport(noisy), marginOfError: Math.round(moe * 1000) / 10 };
}
