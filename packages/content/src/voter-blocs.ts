/**
 * Canonical 2028 voter-bloc pack. Used to drive election preference weights.
 * Hidden coefficients stay server-side; this module exposes structure for sim-core.
 */
import blocsJson from "../terena/terena_voter_blocs_2028.json" with { type: "json" };

export type VoterBloc = {
  id: string;
  archetype: string;
  weight: number;
  turnoutPropensity: number;
  partyHabit: Record<string, number>;
  ideology?: Record<string, number>;
  issueSalience?: Record<string, number>;
};

export type ConstituencyVoterBlocs = {
  constituencyId: string;
  provincePopulationShares: Array<{ provinceId: string; share: number }>;
  blocs: VoterBloc[];
};

type RawBloc = {
  id: string;
  archetype: string;
  weight: number;
  turnout_propensity?: number;
  turnoutPropensity?: number;
  party_habit?: Record<string, number>;
  partyHabit?: Record<string, number>;
  ideology?: Record<string, number>;
  issue_salience?: Record<string, number>;
  issueSalience?: Record<string, number>;
};

type RawConstituency = {
  constituency_id?: string;
  constituencyId?: string;
  province_population_shares?: Array<{ province_id?: string; provinceId?: string; share: number }>;
  blocs: RawBloc[];
};

function normalizeBloc(b: RawBloc): VoterBloc {
  return {
    id: b.id,
    archetype: b.archetype,
    weight: b.weight,
    turnoutPropensity: b.turnoutPropensity ?? b.turnout_propensity ?? 0.7,
    partyHabit: b.partyHabit ?? b.party_habit ?? {},
    ideology: b.ideology,
    issueSalience: b.issueSalience ?? b.issue_salience,
  };
}

export const VOTER_BLOC_CONSTITUENCIES: ConstituencyVoterBlocs[] = (
  (blocsJson as { constituencies: RawConstituency[] }).constituencies ?? []
).map((c) => ({
  constituencyId: c.constituencyId ?? c.constituency_id ?? "",
  provincePopulationShares: (c.province_population_shares ?? []).map((s) => ({
    provinceId: s.provinceId ?? s.province_id ?? "",
    share: s.share,
  })),
  blocs: (c.blocs ?? []).map(normalizeBloc),
}));

const BY_CONSTITUENCY = new Map(
  VOTER_BLOC_CONSTITUENCIES.map((c) => [c.constituencyId, c]),
);

export function getVoterBlocsForConstituency(constituencyId: string): ConstituencyVoterBlocs | undefined {
  return BY_CONSTITUENCY.get(constituencyId);
}

export function listVoterBlocConstituencyIds(): string[] {
  return VOTER_BLOC_CONSTITUENCIES.map((c) => c.constituencyId);
}
