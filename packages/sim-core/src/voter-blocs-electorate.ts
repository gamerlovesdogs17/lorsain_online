/**
 * Bloc-weighted preference generation adapted from original elections/support.ts.
 * First-preference support only — STV/RCV counting stays separate.
 */
import { CANON_ISSUES } from "@lorsain/content/issues";
import {
  getVoterBlocsForConstituency,
  listVoterBlocConstituencyIds,
  type VoterBloc,
} from "@lorsain/content/voter-blocs";
import { mulberry32, normalizeSupport, type ElectorateState } from "./electorate";
import type { StvBallot } from "./stv";

const IDEOLOGY_AXES = [
  "economic",
  "social",
  "authority",
  "green",
  "nationalism",
  "globalism",
] as const;
type IdeologyAxis = (typeof IDEOLOGY_AXES)[number];
export type IdeologyVector = Partial<Record<IdeologyAxis, number>>;

const ISSUE_DIMENSION_AXES: Record<string, readonly IdeologyAxis[]> = {
  economic: ["economic"],
  "economic-social": ["economic", "social"],
  social: ["social"],
  institutional: ["authority"],
  foreign: ["nationalism", "globalism"],
};

const W = {
  partyHabit: 1.15,
  ideology: 0.95,
  issuePosition: 0.72,
  platform: 0.38,
  regional: 0.22,
  incumbency: 0.22,
  endorsement: 0.18,
  campaign: 0.35,
  govPerformance: 0.15,
} as const;

const SOFTMAX_T = 0.72;

export type BlocCandidate = {
  id: string;
  partyId: string | null;
  /** −1..1 positions keyed by ISS_* */
  positions?: Record<string, number>;
  /** Derived or explicit public ideology (−1..1 axes) */
  ideology?: IdeologyVector | null;
  /** Party platform positions (−1..1 by ISS_*) */
  partyPlatform?: Record<string, number>;
  endorsementBoost?: number;
  campaignBoost?: number;
  incumbent?: boolean;
  homeProvinceId?: string | null;
  provinceShare?: number;
};

export type ElectorateClimate = {
  nationalSalience?: Record<string, number>;
  /** −1..1 issue climate (negative = favors low pole) */
  issueClimate?: Record<string, number>;
  /** National party environment shift by PARTY_* */
  partyEnv?: Record<string, number>;
  /** −1 bad … +1 good recent government performance signal */
  governmentPerformance?: number;
};

function partyKey(partyId: string | null): string {
  if (!partyId) return "PARTY_IND";
  return partyId.startsWith("PARTY_") ? partyId : partyId;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

/** Map issue positions onto ideology axes using issue dimensions (original mapping). */
export function ideologyFromIssuePositions(
  positions: Record<string, number> | undefined,
): IdeologyVector {
  const out: IdeologyVector = {};
  const weight: Record<string, number> = {};
  for (const issue of CANON_ISSUES) {
    const pos = positions?.[issue.id];
    if (pos == null || !Number.isFinite(pos)) continue;
    const axes = ISSUE_DIMENSION_AXES[issue.dimension] ?? ["economic"];
    for (const axis of axes) {
      out[axis] = (out[axis] ?? 0) + pos / axes.length;
      weight[axis] = (weight[axis] ?? 0) + 1 / axes.length;
    }
  }
  for (const axis of IDEOLOGY_AXES) {
    if ((weight[axis] ?? 0) > 0) out[axis] = clamp((out[axis] ?? 0) / (weight[axis] ?? 1), -1, 1);
  }
  return out;
}

function axisWeightsForBloc(bloc: VoterBloc): Record<IdeologyAxis, number> {
  const acc: Record<IdeologyAxis, number> = {
    economic: 0,
    social: 0,
    authority: 0,
    green: 0,
    nationalism: 0,
    globalism: 0,
  };
  const byId = Object.fromEntries(CANON_ISSUES.map((i) => [i.id, i]));
  for (const [issueId, sal] of Object.entries(bloc.issueSalience ?? {})) {
    const dim = byId[issueId]?.dimension;
    const axes = dim ? ISSUE_DIMENSION_AXES[dim] : undefined;
    if (!axes?.length) continue;
    const part = sal / axes.length;
    for (const axis of axes) acc[axis] += part;
  }
  let sum = 0;
  for (const axis of IDEOLOGY_AXES) sum += acc[axis];
  if (sum <= 0) {
    const u = 1 / IDEOLOGY_AXES.length;
    for (const axis of IDEOLOGY_AXES) acc[axis] = u;
    return acc;
  }
  for (const axis of IDEOLOGY_AXES) acc[axis] /= sum;
  return acc;
}

/** 1 = perfect fit, 0 = maximal distance (original ideologicalFit). */
export function ideologicalFit(bloc: VoterBloc, ideology: IdeologyVector | null | undefined): number {
  if (!ideology || !bloc.ideology) return 0.5;
  const weights = axisWeightsForBloc(bloc);
  let dist = 0;
  for (const axis of IDEOLOGY_AXES) {
    const b = bloc.ideology[axis] ?? 0;
    const c = ideology[axis] ?? 0;
    dist += (weights[axis] * Math.abs(b - c)) / 2;
  }
  return 1 - dist;
}

/**
 * Issue-position compatibility: for each salient issue, reward agreement between
 * candidate position and the direction implied by bloc ideology on that dimension.
 * Opposing positions reduce utility (fix vs always rewarding +positions).
 */
function issuePositionFit(
  bloc: VoterBloc,
  candidate: BlocCandidate,
  nationalSalience: Record<string, number>,
): number {
  if (!candidate.positions || !bloc.issueSalience) return 0;
  let acc = 0;
  let w = 0;
  for (const issue of CANON_ISSUES) {
    const candPos = candidate.positions[issue.id];
    if (candPos == null) continue;
    const blocSal = bloc.issueSalience[issue.id] ?? 0;
    const nat = nationalSalience[issue.id] ?? 0.45;
    const weight = blocSal * (0.35 + nat);
    if (weight <= 0) continue;
    const axes = ISSUE_DIMENSION_AXES[issue.dimension] ?? ["economic"];
    let preferred = 0;
    for (const axis of axes) preferred += (bloc.ideology?.[axis] ?? 0) / axes.length;
    // preferred in [-1,1]: positive means bloc leans toward issue "high" pole
    const agree = 1 - Math.abs(preferred - candPos) / 2;
    acc += weight * agree;
    w += weight;
  }
  if (w <= 0) return 0;
  return (acc / w) * W.issuePosition;
}

function platformFit(
  bloc: VoterBloc,
  platform: Record<string, number> | undefined,
  nationalSalience: Record<string, number>,
): number {
  if (!platform || !bloc.issueSalience) return 0;
  let acc = 0;
  let w = 0;
  for (const issue of CANON_ISSUES) {
    const plat = platform[issue.id];
    if (plat == null) continue;
    const blocSal = bloc.issueSalience[issue.id] ?? 0;
    const nat = nationalSalience[issue.id] ?? 0.45;
    const weight = blocSal * (0.35 + nat);
    if (weight <= 0) continue;
    const axes = ISSUE_DIMENSION_AXES[issue.dimension] ?? ["economic"];
    let preferred = 0;
    for (const axis of axes) preferred += (bloc.ideology?.[axis] ?? 0) / axes.length;
    acc += weight * (1 - Math.abs(preferred - plat) / 2);
    w += weight;
  }
  if (w <= 0) return 0;
  return (acc / w) * W.platform;
}

export function softmaxSupport(utilities: number[]): number[] {
  if (utilities.length === 0) return [];
  let max = -Infinity;
  for (const u of utilities) if (u > max) max = u;
  const exps = utilities.map((u) => Math.exp((u - max) / SOFTMAX_T));
  let sum = 0;
  for (const e of exps) sum += e;
  if (!(sum > 0) || !Number.isFinite(sum)) {
    return utilities.map(() => 1 / utilities.length);
  }
  return exps.map((e) => e / sum);
}

export function blocCandidateUtility(
  bloc: VoterBloc,
  candidate: BlocCandidate,
  climate: ElectorateClimate = {},
): number {
  const salience = climate.nationalSalience ?? {};
  const habit = bloc.partyHabit[partyKey(candidate.partyId)] ?? bloc.partyHabit.PARTY_IND ?? 0;
  let u = habit * W.partyHabit;

  const ideology =
    candidate.ideology && Object.keys(candidate.ideology).length > 0
      ? candidate.ideology
      : ideologyFromIssuePositions(candidate.positions);
  u += ideologicalFit(bloc, ideology) * W.ideology;
  u += issuePositionFit(bloc, candidate, salience);
  u += platformFit(bloc, candidate.partyPlatform, salience);

  if (candidate.incumbent) u += W.incumbency;
  if ((candidate.provinceShare ?? 0) > 0) {
    u += W.regional * Math.min(1, candidate.provinceShare ?? 0);
  }
  u += (candidate.endorsementBoost ?? 0) * W.endorsement;
  u += (candidate.campaignBoost ?? 0) * W.campaign;

  const env = climate.partyEnv?.[partyKey(candidate.partyId)] ?? 0;
  u += env * 0.42;

  // Government performance: governing-party habit gets a nudge when performance is good
  const gov = climate.governmentPerformance ?? 0;
  if (gov !== 0 && habit > 0.2) u += gov * W.govPerformance * habit;

  // Issue climate: signed shifts favor candidates whose ideology matches the climate
  if (climate.issueClimate && ideology) {
    let climateScore = 0;
    let cw = 0;
    for (const [issueId, shift] of Object.entries(climate.issueClimate)) {
      const issue = CANON_ISSUES.find((i) => i.id === issueId);
      if (!issue) continue;
      const axes = ISSUE_DIMENSION_AXES[issue.dimension] ?? ["economic"];
      const sal = bloc.issueSalience?.[issueId] ?? 0.3;
      for (const axis of axes) {
        climateScore += sal * clamp(shift, -1, 1) * (ideology[axis] ?? 0);
        cw += sal;
      }
    }
    if (cw > 0) u += (climateScore / cw) * 0.12;
  }

  u *= 0.7 + bloc.turnoutPropensity * 0.4;
  return u;
}

function blocTurnoutWeight(bloc: VoterBloc): number {
  return Math.max(0, bloc.weight) * Math.max(0, bloc.turnoutPropensity);
}

/** Build normalized first-preference support from constituency voter blocs. */
export function supportFromVoterBlocs(opts: {
  constituencyId: string;
  candidates: BlocCandidate[];
  climate?: ElectorateClimate;
  seed?: number;
  /** @deprecated use climate.nationalSalience */
  nationalSalience?: Record<string, number>;
}): Record<string, number> | null {
  const pack = getVoterBlocsForConstituency(opts.constituencyId);
  if (!pack || opts.candidates.length === 0) return null;

  const climate: ElectorateClimate = {
    ...(opts.climate ?? {}),
    nationalSalience: opts.climate?.nationalSalience ?? opts.nationalSalience ?? {},
  };

  const ordered = [...opts.candidates].sort((a, b) => a.id.localeCompare(b.id));
  const acc: Record<string, number> = {};
  for (const c of ordered) acc[c.id] = 0;
  let totalW = 0;

  for (const bloc of pack.blocs) {
    const tw = blocTurnoutWeight(bloc);
    if (tw <= 0) continue;
    const utilities = ordered.map((c) => blocCandidateUtility(bloc, c, climate));
    const shares = softmaxSupport(utilities);
    for (let i = 0; i < ordered.length; i++) {
      acc[ordered[i]!.id] = (acc[ordered[i]!.id] ?? 0) + tw * (shares[i] ?? 0);
    }
    totalW += tw;
  }

  if (totalW <= 0) return normalizeSupport(Object.fromEntries(ordered.map((c) => [c.id, 1])));

  const raw: Record<string, number> = {};
  for (const c of ordered) raw[c.id] = (acc[c.id] ?? 0) / totalW;

  if (opts.seed != null) {
    const rnd = mulberry32(opts.seed >>> 0);
    for (const id of Object.keys(raw)) {
      raw[id] = (raw[id] ?? 0) * (0.97 + rnd() * 0.06);
    }
  }

  return normalizeSupport(raw);
}

/**
 * National party vote climate from all constituencies (for polling).
 * Returns shares keyed by PARTY_* canon ids.
 */
export function nationalPartyClimateFromBlocs(opts: {
  partyPlatforms?: Record<string, Record<string, number>>;
  climate?: ElectorateClimate;
  seed?: number;
  /** Limit constituencies for perf (default all 48) */
  constituencyIds?: string[];
}): Record<string, number> {
  const ids = opts.constituencyIds ?? listVoterBlocConstituencyIds();
  const parties = [
    "PARTY_LAB",
    "PARTY_NU",
    "PARTY_CR",
    "PARTY_GRN",
    "PARTY_RL",
    "PARTY_PM",
    "PARTY_IND",
  ];
  const candidates: BlocCandidate[] = parties.map((partyId) => ({
    id: partyId,
    partyId,
    partyPlatform: opts.partyPlatforms?.[partyId],
    ideology: ideologyFromIssuePositions(opts.partyPlatforms?.[partyId]),
    positions: opts.partyPlatforms?.[partyId],
  }));

  const acc: Record<string, number> = {};
  for (const p of parties) acc[p] = 0;
  let total = 0;

  for (const cid of ids) {
    const shares = supportFromVoterBlocs({
      constituencyId: cid,
      candidates,
      climate: opts.climate,
      seed: opts.seed,
    });
    if (!shares) continue;
    const pack = getVoterBlocsForConstituency(cid);
    const scale = pack ? pack.blocs.reduce((s, b) => s + blocTurnoutWeight(b), 0) : 1;
    for (const p of parties) {
      acc[p] = (acc[p] ?? 0) + (shares[p] ?? 0) * scale;
    }
    total += scale;
  }

  if (total <= 0) return normalizeSupport(Object.fromEntries(parties.map((p) => [p, 1])));
  const raw: Record<string, number> = {};
  for (const p of parties) raw[p] = (acc[p] ?? 0) / total;
  return normalizeSupport(raw);
}

export function electorateStateFromBlocs(opts: {
  constituencyId: string;
  candidates: BlocCandidate[];
  climate?: ElectorateClimate;
  nationalSalience?: Record<string, number>;
  seed: number;
}): ElectorateState | null {
  const support = supportFromVoterBlocs(opts);
  if (!support) return null;
  return { support, salience: 0.5, seed: opts.seed };
}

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
    const rest = ids
      .filter((id) => id !== first)
      .sort((a, b) => support[b]! - support[a]! || a.localeCompare(b));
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
