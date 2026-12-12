/**
 * Multi-seat STV with Droop quota — deterministic and testable.
 * Weighted Inclusive Gregory surplus transfer.
 *
 * Public API uses number-based types for backward compatibility.
 * Internally delegates to countStvExact (exact BigInt rationals, DEF-011/DEF-012 clean).
 *
 * Re-exports countStvExact and assertStvResultConservation for callers that want
 * the full rational API with step-level conservation guarantees.
 */

import { countStvExact, assertStvResultConservation } from "./stv-exact";
import type { ExactStvInput, ExactStvResult, ExactStvOptions } from "./stv-exact";
import type { Uint32Source } from "./em-types";

export type StvCandidateId = string;

export type StvBallot = {
  ranking: StvCandidateId[];
  weight?: number;
};

export type StvInput = {
  seats: number;
  ballots: StvBallot[];
  candidateOrder: StvCandidateId[];
};

export type StvRoundEvent =
  | { type: "elect"; candidateId: StvCandidateId; votes: number; surplus: number }
  | { type: "eliminate"; candidateId: StvCandidateId; votes: number }
  | { type: "tie_break"; candidateId: StvCandidateId; reason: string };

export type StvResult = {
  quota: number;
  elected: StvCandidateId[];
  eliminated: StvCandidateId[];
  /** Votes credited when the candidate was elected or eliminated (not a post-hoc recount). */
  finalTallies: Record<StvCandidateId, number>;
  rounds: StvRoundEvent[];
};

// Re-export exact/rational API for callers that want step-level archiving.
export type {
  ExactStvInput,
  ExactStvResult,
  ExactStvOptions,
};
export { countStvExact, assertStvResultConservation };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Convert "num/den" rational string to nearest IEEE float. */
function rationalToFloat(s: string): number {
  if (!s) return 0;
  const slash = s.indexOf("/");
  if (slash < 0) {
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }
  const num = Number(s.slice(0, slash));
  const den = Number(s.slice(slash + 1));
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return 0;
  const out = num / den;
  return Number.isFinite(out) ? out : 0;
}

/** Simple seeded Mulberry32 PRNG — deterministic fallback for internal lots. */
function makeSeedRng(seed = 0xdeadbeef): Uint32Source {
  let s = seed >>> 0;
  return {
    nextUint32(): number {
      s += 0x6d2b79f5;
      let z = s;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return (z ^ (z >>> 14)) >>> 0;
    },
  };
}

/** Build the compact rounds array from exact STV steps. */
function stepsToRounds(exact: ExactStvResult): StvRoundEvent[] {
  const rounds: StvRoundEvent[] = [];
  for (const step of exact.steps) {
    if (step.action === "complete") break;

    if (step.action === "elect_surplus" && step.electedId) {
      if (step.tieResolution?.method === "legal_lot") {
        rounds.push({
          type: "tie_break",
          candidateId: step.electedId,
          reason: "highest_votes_legal_lot",
        });
      }
      rounds.push({
        type: "elect",
        candidateId: step.electedId,
        votes: rationalToFloat(step.totalsBefore[step.electedId] ?? "0"),
        surplus: rationalToFloat(step.surplus ?? "0"),
      });
    } else if (step.action === "elect_remaining" && step.electedIds) {
      for (const id of step.electedIds) {
        rounds.push({
          type: "elect",
          candidateId: id,
          votes: rationalToFloat(step.totalsBefore[id] ?? "0"),
          surplus: 0,
        });
      }
    } else if (step.action === "eliminate" && step.eliminatedId) {
      if (step.tieResolution?.method === "legal_lot") {
        rounds.push({
          type: "tie_break",
          candidateId: step.eliminatedId,
          reason: "lowest_votes_legal_lot",
        });
      } else if (step.tieResolution?.method === "previous_count_totals") {
        rounds.push({
          type: "tie_break",
          candidateId: step.eliminatedId,
          reason: "lowest_votes_stable_order",
        });
      } else if (step.tieResolution?.method === "first_preferences") {
        rounds.push({
          type: "tie_break",
          candidateId: step.eliminatedId,
          reason: "lowest_first_preferences",
        });
      }
      rounds.push({
        type: "eliminate",
        candidateId: step.eliminatedId,
        votes: rationalToFloat(step.totalsBefore[step.eliminatedId] ?? "0"),
      });
    }
  }
  return rounds;
}

/** Build finalTallies from exact STV steps. */
function buildFinalTallies(exact: ExactStvResult): Record<string, number> {
  const tallies: Record<string, number> = Object.fromEntries(
    exact.candidateIds.map((id) => [id, 0]),
  );
  for (const step of exact.steps) {
    if (step.action === "elect_surplus" && step.electedId) {
      tallies[step.electedId] = rationalToFloat(step.totalsBefore[step.electedId] ?? "0");
    } else if (step.action === "elect_remaining" && step.electedIds) {
      for (const id of step.electedIds) {
        tallies[id] = rationalToFloat(step.totalsBefore[id] ?? "0");
      }
    } else if (step.action === "eliminate" && step.eliminatedId) {
      tallies[step.eliminatedId] = rationalToFloat(step.totalsBefore[step.eliminatedId] ?? "0");
    }
  }
  return tallies;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function countStv(input: StvInput, rng?: Uint32Source): StvResult {
  const seats = input.seats;
  if (seats < 1) throw new Error("seats must be >= 1");

  const candidates = [...new Set(input.candidateOrder)];

  const exactInput: ExactStvInput = {
    candidateIds: candidates,
    seats,
    ballots: input.ballots.map((b, i) => ({
      id: `ballot_${i}`,
      rankings: [...new Set(b.ranking.filter((id) => candidates.includes(id)))],
      weight: String(b.weight ?? 1),
    })),
  };

  const exactOptions: ExactStvOptions = { rng: rng ?? makeSeedRng() };
  const exact = countStvExact(exactInput, exactOptions);

  return {
    quota: rationalToFloat(exact.quota),
    elected: exact.elected,
    eliminated: exact.eliminated,
    finalTallies: buildFinalTallies(exact),
    rounds: stepsToRounds(exact),
  };
}

export function countIrv(ballots: StvBallot[], candidateOrder: StvCandidateId[]): StvResult {
  return countStv({ seats: 1, ballots, candidateOrder });
}
