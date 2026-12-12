/**
 * National presidential Ranked Choice Vote (Instant-Runoff).
 * Authoritative counting reuses single-seat STV / countIrv (exact rational path).
 */
import { countIrv, countStvExact, type StvBallot, type StvResult } from "./stv";
import type { ExactStvResult, ExactStvOptions } from "./stv-exact";
import type { Uint32Source } from "./em-types";

export type RcvBallot = StvBallot;

export type RcvInput = {
  ballots: RcvBallot[];
  candidateOrder: string[];
};

export type RcvResult = StvResult & {
  winner: string | null;
};

function makeSeedRng(seed = 0xc0ffee): Uint32Source {
  let s = seed >>> 0;
  return {
    nextUint32() {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s;
    },
  };
}

/** IRV for presidential elections (float-compatible result summary). */
export function countRcv(input: RcvInput): RcvResult {
  const result = countIrv(input.ballots, input.candidateOrder);
  return {
    ...result,
    winner: result.elected[0] ?? null,
  };
}

/** Exact rational IRV for certification / persistence. */
export function countRcvExact(input: RcvInput, options?: Partial<ExactStvOptions>): ExactStvResult {
  const candidates = [...new Set(input.candidateOrder)];
  return countStvExact(
    {
      seats: 1,
      candidateIds: candidates,
      ballots: input.ballots.map((b, i) => ({
        id: `rcv_${i}`,
        rankings: [...new Set(b.ranking.filter((id) => candidates.includes(id)))],
        weight: String(b.weight ?? 1),
      })),
    },
    { rng: options?.rng ?? makeSeedRng() },
  );
}
