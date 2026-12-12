/**
 * Multi-seat STV with Droop quota — deterministic and testable.
 * Surplus transferred at keep-value weight; ties broken by stable candidateOrder.
 */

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
  finalTallies: Record<StvCandidateId, number>;
  rounds: StvRoundEvent[];
};

function droopQuota(totalVotes: number, seats: number): number {
  return Math.floor(totalVotes / (seats + 1)) + 1;
}

export function countStv(input: StvInput): StvResult {
  const seats = input.seats;
  if (seats < 1) throw new Error("seats must be >= 1");

  const candidates = [...new Set(input.candidateOrder)];
  const orderIndex = new Map(candidates.map((c, i) => [c, i]));

  type WB = { ranking: StvCandidateId[]; weight: number };
  let ballots: WB[] = input.ballots.map((b) => ({
    ranking: [...new Set(b.ranking.filter((id) => candidates.includes(id)))],
    weight: b.weight ?? 1,
  }));

  const totalWeight = ballots.reduce((s, b) => s + b.weight, 0);
  const quota = droopQuota(totalWeight, seats);

  const elected: StvCandidateId[] = [];
  const eliminated: StvCandidateId[] = [];
  const active = new Set(candidates);
  const rounds: StvRoundEvent[] = [];

  const topOf = (b: WB, pool: Set<StvCandidateId>) => {
    for (const id of b.ranking) if (pool.has(id)) return id;
    return null;
  };

  const talliesOf = (pool: Set<StvCandidateId>) => {
    const t = new Map<StvCandidateId, number>();
    for (const c of pool) t.set(c, 0);
    for (const b of ballots) {
      const top = topOf(b, pool);
      if (top) t.set(top, (t.get(top) ?? 0) + b.weight);
    }
    return t;
  };

  while (elected.length < seats && active.size > 0) {
    if (active.size <= seats - elected.length) {
      for (const c of [...active].sort((a, b) => orderIndex.get(a)! - orderIndex.get(b)!)) {
        const votes = talliesOf(active).get(c) ?? 0;
        elected.push(c);
        active.delete(c);
        rounds.push({ type: "elect", candidateId: c, votes, surplus: 0 });
      }
      break;
    }

    const tallies = talliesOf(active);
    const winners = [...tallies.entries()]
      .filter(([, v]) => v >= quota)
      .sort((a, b) => b[1] - a[1] || orderIndex.get(a[0])! - orderIndex.get(b[0])!);

    if (winners.length > 0) {
      const [cid, votes] = winners[0]!;
      const surplus = Math.max(0, votes - quota);
      // Transfer surplus from ballots currently for cid, then remove cid
      if (surplus > 0 && votes > 0) {
        const keep = quota / votes;
        const transfer = 1 - keep;
        ballots = ballots.map((b) => {
          if (topOf(b, active) !== cid) return b;
          return { ranking: b.ranking, weight: b.weight * transfer };
        });
      }
      elected.push(cid);
      active.delete(cid);
      rounds.push({ type: "elect", candidateId: cid, votes, surplus });
      continue;
    }

    let min = Infinity;
    let losers: StvCandidateId[] = [];
    for (const [cid, v] of tallies) {
      if (v < min) {
        min = v;
        losers = [cid];
      } else if (v === min) losers.push(cid);
    }
    losers.sort((a, b) => orderIndex.get(b)! - orderIndex.get(a)!);
    const loser = losers[0]!;
    if (losers.length > 1) {
      rounds.push({ type: "tie_break", candidateId: loser, reason: "lowest_votes_stable_order" });
    }
    eliminated.push(loser);
    active.delete(loser);
    rounds.push({ type: "eliminate", candidateId: loser, votes: min });
  }

  const finalTallies: Record<string, number> = {};
  const last = talliesOf(new Set(candidates));
  for (const c of candidates) finalTallies[c] = last.get(c) ?? 0;

  return { quota, elected, eliminated, finalTallies, rounds };
}

export function countIrv(ballots: StvBallot[], candidateOrder: StvCandidateId[]): StvResult {
  return countStv({ seats: 1, ballots, candidateOrder });
}
