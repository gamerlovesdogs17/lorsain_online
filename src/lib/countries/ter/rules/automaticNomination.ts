import pack from "../data/terena_nomination_rules.json";
import type { TerenaNominationVoter } from "./nominationRolls";

/** Parties whose approved entry requirements can be met from existing native records without invented officers. */
export const TERENA_AUTOMATIC_CONTEST_PARTIES = [
  "PARTY_LAB",
  "PARTY_NU",
  "PARTY_CR",
  "PARTY_GRN",
  "PARTY_RL",
  "PARTY_PM",
] as const;

export type TerenaAutomaticContestParty = (typeof TERENA_AUTOMATIC_CONTEST_PARTIES)[number];

const STATUS_PRIORITY: Record<string, number> = {
  frontrunner: 0,
  likely: 1,
  possible: 2,
  exploring: 3,
};

export function terenaCanonicalFigurePriority(status?: string | null) {
  return STATUS_PRIORITY[status ?? ""] ?? 4;
}

export function orderTerenaCanonicalFigures<
  T extends { id: string; party_id?: string | null; presidential_status?: string | null },
>(figures: readonly T[], canonicalPartyId: string): T[] {
  return figures
    .filter((row) => row.party_id === canonicalPartyId)
    .sort(
      (a, b) =>
        terenaCanonicalFigurePriority(a.presidential_status) -
          terenaCanonicalFigurePriority(b.presidential_status) || a.id.localeCompare(b.id)
    );
}

export interface TerenaProvincialAuthority {
  identity: string;
  provinceId: string;
}

export function terenaProvincialEndorsementMinimum() {
  const minimum = pack.rules.find((row) => row.party_id === "PARTY_PM")?.entry_requirements
    .provincial_organization_endorsements_min;
  if (!minimum || !Number.isSafeInteger(minimum) || minimum < 1)
    throw new Error("Canonical People's Movement endorsement minimum is unavailable");
  return minimum;
}

/** Choose one native provincial party authority per province from current organization records. */
export function selectTerenaProvincialAuthorities(input: {
  organizations: readonly {
    provinceId: string;
    chairIdentity?: string | null;
    viceChairIdentity?: string | null;
  }[];
  eligibleMemberIdentities: readonly string[];
  provinceIds: readonly string[];
}): TerenaProvincialAuthority[] {
  const provinces = new Set(input.provinceIds);
  const members = new Set(input.eligibleMemberIdentities);
  const chosen = new Map<string, string>();
  for (const organization of [...input.organizations].sort((a, b) =>
    a.provinceId.localeCompare(b.provinceId)
  )) {
    if (!provinces.has(organization.provinceId) || chosen.has(organization.provinceId)) continue;
    const identity =
      organization.chairIdentity && members.has(organization.chairIdentity)
        ? organization.chairIdentity
        : organization.viceChairIdentity && members.has(organization.viceChairIdentity)
          ? organization.viceChairIdentity
          : null;
    if (identity) chosen.set(organization.provinceId, identity);
  }
  return [...chosen.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([provinceId, identity]) => ({ provinceId, identity }));
}

/**
 * True only when the current native records can staff this party's approved
 * nomination method. The automatic host must not authorize or file a contest
 * that no actual delegate college, caucus or provincial organization can finish.
 */
export function terenaAutomaticNominationFeasible(input: {
  canonicalPartyId: TerenaAutomaticContestParty;
  activeMemberIdentities: readonly string[];
  unionDelegateIdentities?: readonly string[];
  caucusIdentities?: readonly string[];
  provincialAuthorities?: readonly TerenaProvincialAuthority[];
  candidateIdentity?: string;
}): boolean {
  const members = new Set(input.activeMemberIdentities);
  if (!members.size) return false;
  const otherMembers = [...members].filter((identity) => identity !== input.candidateIdentity);
  if (input.canonicalPartyId === "PARTY_LAB") {
    const unionDelegates = input.unionDelegateIdentities ?? [];
    return otherMembers.length > 0 && unionDelegates.some((identity) => members.has(identity));
  }
  if (input.canonicalPartyId === "PARTY_NU") {
    const caucus = input.caucusIdentities ?? [];
    if (!caucus.length) return false;
    const threshold = terenaCaucusEndorsementThreshold(caucus.length);
    return (
      caucus.filter((identity) => identity !== input.candidateIdentity && members.has(identity))
        .length >= threshold
    );
  }
  if (input.canonicalPartyId === "PARTY_CR" || input.canonicalPartyId === "PARTY_GRN")
    return otherMembers.length > 0;
  if (input.canonicalPartyId === "PARTY_RL")
    return (input.provincialAuthorities ?? []).some(
      (authority) =>
        authority.identity !== input.candidateIdentity && members.has(authority.identity)
    );
  if (input.canonicalPartyId === "PARTY_PM") {
    const provinces = new Set(
      (input.provincialAuthorities ?? [])
        .filter(
          (authority) =>
            authority.identity !== input.candidateIdentity && members.has(authority.identity)
        )
        .map((authority) => authority.provinceId)
    );
    return provinces.size >= terenaProvincialEndorsementMinimum();
  }
  return false;
}

export function terenaCaucusEndorsementThreshold(caucusSize: number) {
  if (!Number.isSafeInteger(caucusSize) || caucusSize < 1)
    throw new Error("National Union caucus threshold requires a current native caucus");
  const fraction = pack.rules.find((row) => row.party_id === "PARTY_NU")?.entry_requirements
    .assembly_caucus_endorsement_fraction;
  if (!fraction || fraction <= 0 || fraction > 1)
    throw new Error("Canonical National Union endorsement fraction is unavailable");
  return Math.ceil(caucusSize * fraction);
}

/** Actual NPP voters cast ballots; human characters are never sampled or represented. */
export function orderTerenaCurrentPresidentialCandidates<
  T extends {
    identity: string;
    hasPublicService: boolean;
    favorability?: number | null;
    politicalInfluence?: number | null;
    sequentialId?: number | null;
  },
>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.hasPublicService) - Number(a.hasPublicService) ||
      (b.favorability ?? 0) - (a.favorability ?? 0) ||
      (b.politicalInfluence ?? 0) - (a.politicalInfluence ?? 0) ||
      (a.sequentialId ?? Number.MAX_SAFE_INTEGER) - (b.sequentialId ?? Number.MAX_SAFE_INTEGER) ||
      a.identity.localeCompare(b.identity)
  );
}

export interface TerenaNominationCandidateProfile {
  identity: string;
  economic?: number | null;
  social?: number | null;
  favorability?: number | null;
}

/** Rank a voter's frozen nominees by policy proximity, then standing, deterministically. */
export function rankTerenaNominationPreferences(input: {
  candidates: readonly TerenaNominationCandidateProfile[];
  voter: { identity: string; economic?: number | null; social?: number | null };
}): string[] {
  const distance = (candidate: TerenaNominationCandidateProfile): number | null => {
    if (
      typeof candidate.economic !== "number" ||
      typeof candidate.social !== "number" ||
      !Number.isFinite(candidate.economic) ||
      !Number.isFinite(candidate.social) ||
      typeof input.voter.economic !== "number" ||
      typeof input.voter.social !== "number" ||
      !Number.isFinite(input.voter.economic) ||
      !Number.isFinite(input.voter.social)
    )
      return null;
    return Math.hypot(
      candidate.economic - input.voter.economic,
      candidate.social - input.voter.social
    );
  };
  return [...input.candidates]
    .sort((a, b) => {
      const da = distance(a);
      const db = distance(b);
      if (da != null && db != null && da !== db) return da - db;
      if (da != null && db == null) return -1;
      if (da == null && db != null) return 1;
      return (b.favorability ?? 0) - (a.favorability ?? 0) || a.identity.localeCompare(b.identity);
    })
    .map((row) => row.identity);
}

export function selectTerenaNpcNominationVoters(
  voters: readonly TerenaNominationVoter[],
  limit = 16
): TerenaNominationVoter[] {
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error("Nomination voter sample requires a positive bound");
  const sorted = voters
    .filter((row) => row.identity.startsWith("npp:"))
    .sort((a, b) => a.identity.localeCompare(b.identity));
  if (sorted.length === 0) return [];
  if (sorted.length <= limit) return sorted;
  const delegates = sorted.filter((row) => (row.unionWeight ?? 0) > 0);
  const others = sorted.filter((row) => !((row.unionWeight ?? 0) > 0));
  const selected: TerenaNominationVoter[] = [];
  const delegateSlots = Math.min(limit, delegates.length);
  for (let i = 0; i < delegateSlots; i++)
    selected.push(delegates[Math.floor((i * delegates.length) / delegateSlots)]);
  const remaining = limit - selected.length;
  if (remaining > 0 && others.length > 0)
    for (let i = 0; i < remaining; i++)
      selected.push(others[Math.floor((i * others.length) / remaining)]);
  else if (remaining > 0)
    for (let i = 0; i < remaining; i++)
      selected.push(delegates[Math.floor((i * delegates.length) / limit)]);
  return [...new Map(selected.map((row) => [row.identity, row])).values()].sort((a, b) =>
    a.identity.localeCompare(b.identity)
  );
}
