/**
 * Hidden electorate model — client APIs must never expose raw support vectors.
 * Polls are noisy observations of the same underlying state.
 *
 * Ballot generation uses proportional first-preference sampling (DEF-010 fix):
 * first preferences track support shares across seeds; lower ranks are
 * support-biased without collapsing into a single national ranking.
 */

import type { StvBallot } from "./stv";
import { campaignEffectProfile } from "./campaign-effects";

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

export function mulberry32(a: number) {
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

/**
 * Deterministic initial support for a newly filed candidate.
 * Independent of filing wall-clock order: keyed only by election seed + politician id.
 */
export function initialCandidateSupport(seed: number, politicianId: string, baseline = 0.1): number {
  const rnd = mulberry32((seed ^ hashString(politicianId)) >>> 0);
  return baseline * (0.85 + rnd() * 0.3);
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Rebuild baseline support for a candidate set. Each id's weight depends only
 * on (seed, id) — filing order cannot create artificial advantages (DEF-005).
 * Intended for the filing window before campaign adjustments apply.
 */
export function baselineSupportForCandidates(candidateIds: string[], seed: number): Record<string, number> {
  const next: Record<string, number> = {};
  for (const id of candidateIds) {
    next[id] = initialCandidateSupport(seed, id, 0.1);
  }
  return normalizeSupport(next);
}

/** @deprecated Prefer baselineSupportForCandidates with the full field. */
export function admitCandidateSupport(
  support: Record<string, number>,
  candidateId: string,
  seed: number,
): Record<string, number> {
  const ids = [...new Set([...Object.keys(support), candidateId])];
  return baselineSupportForCandidates(ids, seed);
}

/** Baseline support magnitudes before profile weight + diminishing returns. */
const ACTION_BASE: Record<CampaignActionType, number> = {
  canvass: 0.032,
  rally: 0.04,
  advertise: 0.036,
  fundraise: 0.008,
  issue_position: 0.028,
  endorse_peer: 0.022,
  regional_tour: 0.038,
};

export type CampaignEffectResult = {
  state: ElectorateState;
  supportBoost: number;
  salienceDelta: number;
  recognitionDelta: number;
  familiarityDelta: number;
  primaryPurpose: string;
};

/** Diminishing returns; actions differ via support/salience/recognition profiles. */
export function applyCampaignEffect(
  state: ElectorateState,
  candidateId: string,
  action: CampaignActionType,
  priorSameActions: number,
  /** Targeting intensity from geographic/demographic scope (default 1). */
  intensity = 1,
): ElectorateState {
  return applyCampaignEffectDetailed(state, candidateId, action, priorSameActions, intensity).state;
}

/** Full differentiated campaign effect (electorate + standing side-channels). */
export function applyCampaignEffectDetailed(
  state: ElectorateState,
  candidateId: string,
  action: CampaignActionType,
  priorSameActions: number,
  intensity = 1,
): CampaignEffectResult {
  const profile = campaignEffectProfile(action);
  const base = (ACTION_BASE[action] ?? 0.02) * profile.supportWeight;
  const diminished = base / (1 + priorSameActions * 0.65);
  const scaled = Math.max(0.35, Math.min(1.45, intensity));
  // Issue advocacy gains more when salience is already high; rallies raise salience first.
  const salienceFactor =
    action === "issue_position"
      ? 0.55 + state.salience * 0.9
      : 0.7 + state.salience * 0.55;
  const boost = diminished * salienceFactor * scaled;
  const next = { ...state.support };
  next[candidateId] = (next[candidateId] ?? 0.01) + boost;
  for (const k of Object.keys(next)) {
    if (k !== candidateId) next[k] = Math.max(0.001, (next[k] ?? 0) * (1 - boost * 0.15));
  }
  const salience = clamp01(state.salience + profile.salienceDelta * scaled);
  return {
    state: {
      ...state,
      support: normalizeSupport(next),
      salience,
    },
    supportBoost: boost,
    salienceDelta: salience - state.salience,
    recognitionDelta: profile.recognitionDelta * Math.max(0.5, scaled),
    familiarityDelta: profile.familiarityDelta * Math.max(0.5, scaled),
    primaryPurpose: profile.primaryPurpose,
  };
}

function sampleWeighted(ids: string[], weights: number[], rnd: () => number): string {
  const total = weights.reduce((s, w) => s + w, 0) || 1;
  let r = rnd() * total;
  for (let i = 0; i < ids.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return ids[i]!;
  }
  return ids[ids.length - 1]!;
}

/**
 * Generate ranked ballots with proportional first preferences.
 * Subsequent ranks: residual support-weighted sampling without replacement.
 */
export function generateHiddenBallots(
  state: ElectorateState,
  candidateOrder: string[],
  ballotCount = 1000,
): StvBallot[] {
  const rnd = mulberry32(state.seed >>> 0);
  const support = normalizeSupport(state.support);
  const ballots: StvBallot[] = [];

  for (let i = 0; i < ballotCount; i++) {
    const remaining = [...candidateOrder];
    const ranking: string[] = [];
    while (remaining.length > 0) {
      const weights = remaining.map((id) => Math.max(0.0001, support[id] ?? 0.0001));
      const pick = sampleWeighted(remaining, weights, rnd);
      ranking.push(pick);
      const idx = remaining.indexOf(pick);
      remaining.splice(idx, 1);
    }
    ballots.push({ ranking });
  }
  return ballots;
}

/** Empirical first-preference shares from generated ballots (for tests). */
export function firstPreferenceShares(ballots: StvBallot[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const b of ballots) {
    const first = b.ranking[0];
    if (!first) continue;
    counts[first] = (counts[first] ?? 0) + 1;
  }
  const n = ballots.length || 1;
  const shares: Record<string, number> = {};
  for (const [k, v] of Object.entries(counts)) shares[k] = v / n;
  return shares;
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
