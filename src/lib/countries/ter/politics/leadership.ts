/**
 * Pure internal leadership rules for Terena membership parties.
 *
 * Leadership contests are separate from presidential and Assembly nomination
 * rules. Every function takes plain data and returns plain data. Positions that
 * are absent stay unknown: a missing policy position is never read as 0.
 */
import { clamp, politicianCompatibility } from "./rules";

export type TerenaLeadershipElectorate =
  "members" | "caucus_members" | "convention_delegates" | "provincial_weighted_members";

export interface TerenaLeadershipRule {
  canonicalPartyId: string;
  ruleId: string;
  electorate: TerenaLeadershipElectorate;
  label: string;
  summary: string;
  supporterLeadershipVote: false;
  caucusEndorsementShare: number | null;
  provincialFloor: number | null;
  requiresAssemblyCaucusEndorsement: boolean;
  notes: string;
}

const RULES: Record<string, TerenaLeadershipRule> = {
  PARTY_LAB: {
    canonicalPartyId: "PARTY_LAB",
    ruleId: "labour_member_leadership",
    electorate: "members",
    label: "Labour member ballot",
    summary:
      "Party members elect the chair and other national officers. Union delegates keep their reserved share only in Assembly nominations.",
    supporterLeadershipVote: false,
    caucusEndorsementShare: null,
    provincialFloor: null,
    requiresAssemblyCaucusEndorsement: false,
    notes: "Affiliated unions do not hold a separate leadership college.",
  },
  PARTY_NU: {
    canonicalPartyId: "PARTY_NU",
    ruleId: "national_union_member_leadership",
    electorate: "caucus_members",
    label: "National Union member ballot with caucus endorsements",
    summary:
      "Party members elect the chair. An Assembly caucus endorsement adds a bounded share for that candidate.",
    supporterLeadershipVote: false,
    caucusEndorsementShare: 0.15,
    provincialFloor: null,
    requiresAssemblyCaucusEndorsement: false,
    notes:
      "The caucus endorsement threshold applies to Assembly nominations, not to entry in a leadership race.",
  },
  PARTY_CR: {
    canonicalPartyId: "PARTY_CR",
    ruleId: "civic_reform_member_leadership",
    electorate: "members",
    label: "Civic Reform member ballot",
    summary:
      "Formal party members elect the leadership. Registered supporters may vote in Assembly nominations only.",
    supporterLeadershipVote: false,
    caucusEndorsementShare: null,
    provincialFloor: null,
    requiresAssemblyCaucusEndorsement: false,
    notes: "An open supporter roll does not create a leadership vote.",
  },
  PARTY_GRN: {
    canonicalPartyId: "PARTY_GRN",
    ruleId: "green_convention_leadership",
    electorate: "convention_delegates",
    label: "Green Alliance convention delegates",
    summary:
      "Regional Green groups choose convention delegates, and those delegates elect the chair.",
    supporterLeadershipVote: false,
    caucusEndorsementShare: null,
    provincialFloor: null,
    requiresAssemblyCaucusEndorsement: false,
    notes: "Only seated convention delegates from organized regional groups vote.",
  },
  PARTY_RL: {
    canonicalPartyId: "PARTY_RL",
    ruleId: "regional_league_weighted_leadership",
    electorate: "provincial_weighted_members",
    label: "Regional League provincial weighted ballot",
    summary:
      "Party members vote in their provinces. Each organized province carries a membership share with a floor for small provinces.",
    supporterLeadershipVote: false,
    caucusEndorsementShare: null,
    provincialFloor: 0.5,
    requiresAssemblyCaucusEndorsement: false,
    notes: "A province with members keeps its floor even when its raw membership share is small.",
  },
  PARTY_PM: {
    canonicalPartyId: "PARTY_PM",
    ruleId: "people_movement_direct_leadership",
    electorate: "members",
    label: "People's Movement direct member ballot",
    summary:
      "Party members vote directly for the chair. Provincial organizations may endorse a candidate but do not hold a separate delegate college.",
    supporterLeadershipVote: false,
    caucusEndorsementShare: null,
    provincialFloor: null,
    requiresAssemblyCaucusEndorsement: false,
    notes:
      "Provincial organization endorsements are required for Assembly nomination, not for a leadership race.",
  },
};

export function terenaLeadershipRule(canonicalPartyId: string): TerenaLeadershipRule | null {
  return RULES[canonicalPartyId] ?? null;
}

export interface LeadershipVoterFacts {
  member: boolean;
  delegate?: boolean;
  provinceId?: string | null;
  partyProvinceMembers?: Record<string, number>;
  partyMemberTotal?: number;
}

export interface LeadershipVoteWeight {
  eligible: boolean;
  weight: number;
  reason?: string;
}

/**
 * Resolve one voter's eligibility and weight. An unorganized convention
 * delegate, a non-member, or an unknown party fails closed.
 */
export function terenaLeadershipVoteWeight(
  canonicalPartyId: string,
  facts: LeadershipVoterFacts
): LeadershipVoteWeight {
  const rule = terenaLeadershipRule(canonicalPartyId);
  if (!rule)
    return { eligible: false, weight: 0, reason: "No Terena leadership rule for this party" };
  if (!facts.member) return { eligible: false, weight: 0, reason: "Party membership required" };

  if (rule.electorate === "convention_delegates") {
    if (!facts.delegate)
      return { eligible: false, weight: 0, reason: "Seated convention delegate required" };
    return { eligible: true, weight: 1 };
  }

  if (rule.electorate === "provincial_weighted_members") {
    const provinceId = facts.provinceId;
    const members = facts.partyProvinceMembers ?? {};
    const total = facts.partyMemberTotal ?? 0;
    if (!provinceId || !(provinceId in members))
      return { eligible: false, weight: 0, reason: "Organized province required" };
    if (total <= 0)
      return { eligible: false, weight: 0, reason: "No provincial membership record" };
    const provinceCount = Math.max(1, Object.keys(members).length);
    const shareWeight = (members[provinceId]! / total) * provinceCount;
    const floor = rule.provincialFloor ?? 0;
    return { eligible: true, weight: Math.round(Math.max(floor || 1, shareWeight) * 1000) / 1000 };
  }

  return { eligible: true, weight: 1 };
}

export interface LeadershipCandidateFacts {
  member: boolean;
  nominationCount?: number;
  assemblyCaucusEndorsementFraction?: number;
  provincialEndorsements?: number;
}

export interface LeadershipCandidateEligibility {
  eligible: boolean;
  reason?: string;
}

/**
 * Candidate entry for a leadership contest. This intentionally does not apply
 * Assembly nomination requirements such as the National Union caucus threshold
 * or the People's Movement four-province rule.
 */
export function terenaLeadershipCandidateEligibility(
  canonicalPartyId: string,
  facts: LeadershipCandidateFacts
): LeadershipCandidateEligibility {
  const rule = terenaLeadershipRule(canonicalPartyId);
  if (!rule) return { eligible: false, reason: "No Terena leadership rule for this party" };
  if (!facts.member) return { eligible: false, reason: "Party membership required" };
  if (rule.electorate === "convention_delegates" && (facts.nominationCount ?? 0) < 1)
    return { eligible: false, reason: "One convention nomination is required" };
  return { eligible: true };
}

export interface LeadershipEndorsement {
  id: string;
  source: string;
  name: string;
  weight: number;
}

export interface WeightedLeadershipBallot {
  voterId: string;
  candidateId: string;
  weight: number;
}

export interface WeightedLeadershipCandidate {
  candidateId: string;
  enteredAt: string;
  endorsements?: readonly LeadershipEndorsement[];
}

/**
 * Tally weighted ballots plus bounded endorsements. One ballot per voter is
 * kept (the caller supplies the latest ballot). A National Union Assembly
 * caucus endorsement adds up to its rule share. Ties fall to the earliest
 * declared candidate, then to the candidate id.
 */
export function tallyTerenaLeadershipVotes(input: {
  canonicalPartyId: string;
  candidates: readonly WeightedLeadershipCandidate[];
  ballots: readonly WeightedLeadershipBallot[];
}): {
  tallies: Array<{
    candidateId: string;
    voteWeight: number;
    endorsementWeight: number;
    total: number;
  }>;
  winnerCandidateId: string | null;
} {
  const rule = terenaLeadershipRule(input.canonicalPartyId);
  if (!rule) return { tallies: [], winnerCandidateId: null };
  const candidateIds = new Set(input.candidates.map((row) => row.candidateId));
  const latestByVoter = new Map<string, WeightedLeadershipBallot>();
  for (const ballot of input.ballots) {
    if (!candidateIds.has(ballot.candidateId)) continue;
    if (!(ballot.weight > 0)) continue;
    latestByVoter.set(ballot.voterId, ballot);
  }
  const rawVotes = new Map<string, number>();
  for (const ballot of latestByVoter.values()) {
    const key = ballot.candidateId;
    rawVotes.set(key, (rawVotes.get(key) ?? 0) + ballot.weight);
  }
  const tallies = input.candidates.map((candidate) => {
    const voteWeight = Math.round((rawVotes.get(candidate.candidateId) ?? 0) * 1000) / 1000;
    const endorsements = candidate.endorsements ?? [];
    const caucusEndorsement =
      rule.caucusEndorsementShare != null &&
      endorsements.some((row) => row.source === "assembly_caucus")
        ? voteWeight * rule.caucusEndorsementShare
        : 0;
    const supportEndorsement = endorsements
      .filter((row) => row.source !== "assembly_caucus")
      .reduce((sum, row) => sum + clamp(row.weight, 0, 0.1), 0);
    const endorsementWeight =
      Math.round((caucusEndorsement + voteWeight * Math.min(0.2, supportEndorsement)) * 1000) /
      1000;
    return {
      candidateId: candidate.candidateId,
      voteWeight,
      endorsementWeight,
      total: Math.round((voteWeight + endorsementWeight) * 1000) / 1000,
    };
  });
  const ranked = [...tallies].sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    const aCand = input.candidates.find((row) => row.candidateId === a.candidateId)!;
    const bCand = input.candidates.find((row) => row.candidateId === b.candidateId)!;
    const byTime = Date.parse(aCand.enteredAt) - Date.parse(bCand.enteredAt);
    if (Number.isFinite(byTime) && byTime !== 0) return byTime;
    return a.candidateId.localeCompare(b.candidateId);
  });
  const winner = ranked.find((row) => row.total > 0) ?? null;
  return { tallies, winnerCandidateId: winner?.candidateId ?? null };
}

export interface NpcLeadershipCandidateChoice {
  candidateId: string;
  enteredAt: string;
  partyId: string;
  policies?: { economic?: number; social?: number };
  factionId?: string | null;
}

export interface NpcLeadershipVoter {
  nppId: string;
  policies?: { economic?: number; social?: number };
  factionId?: string | null;
  partyInfluence: number;
  personality: { loyalty: number; ambition: number; stubbornness: number };
}

export interface NpcLeadershipEndorsementRef {
  candidateId: string;
  source: string;
  endorserId: string;
}

function knownPolicy(
  policies: { economic?: number; social?: number } | undefined
): { economic: number; social: number } | null {
  if (!policies) return null;
  const { economic, social } = policies;
  if (typeof economic !== "number" || !Number.isFinite(economic)) return null;
  if (typeof social !== "number" || !Number.isFinite(social)) return null;
  return { economic: clamp(economic, -5, 5), social: clamp(social, -5, 5) };
}

/**
 * Choose the candidate an NPP supports. Known policy positions drive the
 * choice. When the voter's positions are unknown, endorsements and faction ties
 * decide; if those are also absent the NPP abstains.
 */
export function chooseNpcLeadershipCandidate(input: {
  voter: NpcLeadershipVoter;
  candidates: readonly NpcLeadershipCandidateChoice[];
  endorsements: readonly NpcLeadershipEndorsementRef[];
  factionAgreement?: (voterFactionId: string, candidateFactionId: string) => number | null;
}): { candidateId: string | null; reason: string } {
  if (input.candidates.length === 0) return { candidateId: null, reason: "No candidates" };
  const voterPolicy = knownPolicy(input.voter.policies);
  const endorsementsFor = (candidateId: string) =>
    input.endorsements.filter((row) => row.candidateId === candidateId);

  let best: NpcLeadershipCandidateChoice | null = null;
  let bestScore = -Infinity;
  for (const candidate of input.candidates) {
    const candidatePolicy = knownPolicy(candidate.policies);
    let score = 0;
    let hasSignal = false;
    if (voterPolicy && candidatePolicy) {
      score += politicianCompatibility(voterPolicy, candidatePolicy) * 4;
      hasSignal = true;
    }
    if (input.voter.factionId && candidate.factionId && input.factionAgreement) {
      const agreement = input.factionAgreement(input.voter.factionId, candidate.factionId);
      if (agreement !== null && Number.isFinite(agreement)) {
        score += clamp(agreement, -1, 1) * 1.5;
        hasSignal = true;
      }
    }
    const endorsement = endorsementsFor(candidate.candidateId);
    if (endorsement.length > 0) {
      score += Math.min(1.5, endorsement.length * 0.5);
      hasSignal = true;
    }
    if (input.voter.personality.loyalty > 60) {
      score += clamp(input.voter.personality.loyalty / 100, 0, 1) * 0.2;
    }
    if (!hasSignal) continue;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  if (!best) return { candidateId: null, reason: "Positions unknown and no other signal" };
  return { candidateId: best.candidateId, reason: "Policy, faction or endorsement alignment" };
}

/**
 * Terena chair ballots count a bounded endorsement share. An Assembly caucus
 * endorsement adds 15%; each other endorser adds up to 5%, doubled in the
 * total cap of 35%.
 */
export function terenaChairEndorsementMultiplier(
  countryId: string | null | undefined,
  endorsements: readonly { source?: string | null; weight?: number | null }[] | undefined | null
): number {
  if (countryId !== "TER" || !endorsements || endorsements.length === 0) return 1;
  const bonus = endorsements.reduce(
    (sum, row) =>
      sum +
      (row.source === "assembly_caucus" ? 0.15 : Math.min(0.05, Math.max(0, row.weight ?? 0.05))),
    0
  );
  if (bonus <= 0) return 1;
  return 1 + Math.min(0.35, bonus);
}
