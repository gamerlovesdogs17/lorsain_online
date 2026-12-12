/**
 * Bloc-weighted preference generation for STV/RCV.
 * Does not replace counting algorithms — only first-preference support and ballot sampling.
 */
import { getVoterBlocsForConstituency, type VoterBloc } from "@lorsain/content/voter-blocs";
import { mulberry32, normalizeSupport, type ElectorateState } from "./electorate";
import type { StvBallot } from "./stv";

export type BlocCandidate = {
  id: string;
  partyId: string | null;
  /** Optional −1..1 positions keyed by ISS_* */
  positions?: Record<string, number>;
  endorsementBoost?: number;
  incumbent?: boolean;
};

function partyKey(partyId: string | null): string {
  if (!partyId) return "PARTY_IND";
  if (partyId.startsWith("PARTY_")) return partyId;
  return partyId;
}

function blocScore(
  bloc: VoterBloc,
  candidate: BlocCandidate,
  nationalSalience: Record<string, number>,
): number {
  const habit = bloc.partyHabit[partyKey(candidate.partyId)] ?? bloc.partyHabit.PARTY_IND ?? 0.05;
  let score = habit * 1.2;

  if (candidate.positions && bloc.issueSalience) {
    let align = 0;
    let weight = 0;
    for (const [issueId, blocSal] of Object.entries(bloc.issueSalience)) {
      const pos = candidate.positions[issueId];
      if (pos == null) continue;
      const nat = nationalSalience[issueId] ?? 0.45;
      const w = blocSal * (0.5 + nat);
      // Candidate +1 matches high pole; bloc ideology economic used as soft prior when present
      align += w * (0.5 + 0.5 * pos);
      weight += w;
    }
    if (weight > 0) score += (align / weight) * 0.55;
  }

  score += (candidate.endorsementBoost ?? 0) * 0.08;
  if (candidate.incumbent) score += 0.04;
  score *= 0.65 + bloc.turnoutPropensity * 0.5;
  return Math.max(0.0001, score) * bloc.weight;
}

/** Build normalized first-preference support from constituency voter blocs. */
export function supportFromVoterBlocs(opts: {
  constituencyId: string;
  candidates: BlocCandidate[];
  nationalSalience?: Record<string, number>;
  seed?: number;
}): Record<string, number> | null {
  const pack = getVoterBlocsForConstituency(opts.constituencyId);
  if (!pack || opts.candidates.length === 0) return null;

  const salience = opts.nationalSalience ?? {};
  const raw: Record<string, number> = {};
  for (const c of opts.candidates) raw[c.id] = 0;

  for (const bloc of pack.blocs) {
    for (const c of opts.candidates) {
      raw[c.id] = (raw[c.id] ?? 0) + blocScore(bloc, c, salience);
    }
  }

  // Light seed jitter so multi-seed calibration differs without chaos
  if (opts.seed != null) {
    const rnd = mulberry32(opts.seed >>> 0);
    for (const id of Object.keys(raw)) {
      raw[id] = (raw[id] ?? 0) * (0.97 + rnd() * 0.06);
    }
  }

  return normalizeSupport(raw);
}

/** Electorate state seeded from blocs (hidden). */
export function electorateStateFromBlocs(opts: {
  constituencyId: string;
  candidates: BlocCandidate[];
  nationalSalience?: Record<string, number>;
  seed: number;
}): ElectorateState | null {
  const support = supportFromVoterBlocs(opts);
  if (!support) return null;
  return {
    support,
    salience: 0.5,
    seed: opts.seed,
  };
}

/** Sample STV ballots from support shares (first preference ∝ support). */
export function sampleBallotsFromSupport(
  support: Record<string, number>,
  ballotCount: number,
  seed: number,
): StvBallot[] {
  const ids = Object.keys(support);
  if (ids.length === 0 || ballotCount <= 0) return [];
  const rnd = mulberry32(seed >>> 0);
  const cdf: Array<{ id: string; cum: number }> = [];
  let acc = 0;
  for (const id of ids) {
    acc += support[id] ?? 0;
    cdf.push({ id, cum: acc });
  }
  const total = acc || 1;
  const ballots: StvBallot[] = [];
  for (let i = 0; i < ballotCount; i++) {
    const r = rnd() * total;
    let first = ids[0]!;
    for (const row of cdf) {
      if (r <= row.cum) {
        first = row.id;
        break;
      }
    }
    const rest = ids.filter((id) => id !== first).sort((a, b) => (support[b]! - support[a]!) || a.localeCompare(b));
    // Mild shuffle of lower ranks
    for (let j = rest.length - 1; j > 0; j--) {
      if (rnd() < 0.35) {
        const k = Math.floor(rnd() * (j + 1));
        const tmp = rest[j]!;
        rest[j] = rest[k]!;
        rest[k] = tmp;
      }
    }
    ballots.push({ ranking: [first, ...rest] });
  }
  return ballots;
}
