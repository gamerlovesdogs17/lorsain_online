/**
 * Canonical tie-break hierarchy for IRV / STV:
 *   1) previous completed count totals (backward through historyTotals)
 *   2) original first-preference totals
 *   3) legal lot
 *
 * Ported from @lorsain/election-math (phase 0.5).
 */

import { compare, type Rational, ZERO } from "./rational";
import { resolveLegalLot } from "./em-lot";
import type { CandidateId, TieResolution, Uint32Source } from "./em-types";

export function resolveTie(args: {
  purpose: TieResolution["purpose"];
  tiedIds: readonly CandidateId[];
  prefer: "lowest" | "highest";
  historyTotals: Array<Map<CandidateId, Rational>>;
  firstPreferences: Map<CandidateId, Rational>;
  rng: Uint32Source;
}): TieResolution {
  let pool = [...args.tiedIds];
  if (pool.length === 0) throw new Error("empty tie set");
  if (pool.length === 1) {
    return {
      purpose: args.purpose,
      tiedIds: pool,
      method: "previous_count_totals",
      chosenId: pool[0]!,
    };
  }

  const originalTied = [...args.tiedIds];

  for (let i = args.historyTotals.length - 1; i >= 0; i--) {
    const totals = args.historyTotals[i]!;
    const narrowed = narrowByTotals(pool, totals, args.prefer);
    if (narrowed.length === 1) {
      return {
        purpose: args.purpose,
        tiedIds: originalTied,
        method: "previous_count_totals",
        chosenId: narrowed[0]!,
        previousRoundIndex: i,
      };
    }
    pool = narrowed;
  }

  {
    const narrowed = narrowByTotals(pool, args.firstPreferences, args.prefer);
    if (narrowed.length === 1) {
      return {
        purpose: args.purpose,
        tiedIds: originalTied,
        method: "first_preferences",
        chosenId: narrowed[0]!,
      };
    }
    pool = narrowed;
  }

  const lot = resolveLegalLot(pool, args.rng);
  return {
    purpose: args.purpose,
    tiedIds: originalTied,
    method: "legal_lot",
    chosenId: lot.selectedId,
    lot,
  };
}

function narrowByTotals(
  pool: CandidateId[],
  totals: Map<CandidateId, Rational>,
  prefer: "lowest" | "highest",
): CandidateId[] {
  const ranked = [...pool].sort((a, b) => {
    const cmp = compare(totals.get(a) ?? ZERO, totals.get(b) ?? ZERO);
    if (cmp !== 0) return prefer === "lowest" ? cmp : -cmp;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  const best = ranked[0]!;
  const bestVal = totals.get(best) ?? ZERO;
  return ranked.filter((id) => compare(totals.get(id) ?? ZERO, bestVal) === 0);
}
