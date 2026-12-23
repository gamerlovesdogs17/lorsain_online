import { ObjectId } from "mongodb";
import type { ElectionCandidate } from "@/lib/db/types/election";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import {
  scoreTerenaSpeakerCaucusNomination,
  scoreTerenaSpeakerVote,
  type TerenaSpeakerCandidateProfile,
  type TerenaSpeakerElectionState,
  type TerenaSpeakerVoterProfile,
} from "../rules/speakerElection";

export interface MemberContext {
  identity: string;
  isNPP: boolean;
  id: ObjectId;
  nppId: ObjectId | null;
  characterId: ObjectId | null;
  officeId: ObjectId;
  name: string;
  party: string;
  partyName: string;
  state: string | null;
  constituencyId: string | null;
  electedAt: Date | null;
  since: string | null;
  seniorityBonus: number;
  candidateProfile: TerenaSpeakerCandidateProfile;
  voterProfile: TerenaSpeakerVoterProfile;
}

export interface PartyContext {
  id: string;
  sequentialId: number;
  name: string;
  economic: number;
  social: number;
}

export interface AssemblyContext {
  members: MemberContext[];
  byIdentity: Map<string, MemberContext>;
  byOfficeId: Map<string, MemberContext>;
  rawMandates: ElectedOfficial[];
  rawByIdentity: Map<string, ElectedOfficial[]>;
  parties: PartyContext[];
  partyByPartyId: Map<string, PartyContext>;
  nppById: Map<string, { retiredAt?: Date | null; terenaDepartureKind?: "death" | "retirement" }>;
  relationshipByPair: Map<string, { trustScore?: number; affinityScore?: number }>;
  coalitionPartnersByParty: Map<string, string[]>;
}

export function relationshipFor(
  context: AssemblyContext,
  voter: MemberContext,
  candidate: MemberContext
): { trustScore?: number; affinityScore?: number } | null {
  if (voter.isNPP && !candidate.isNPP && voter.nppId && candidate.characterId) {
    return (
      context.relationshipByPair.get(
        `${candidate.characterId.toHexString()}:${voter.nppId.toHexString()}`
      ) ?? null
    );
  }
  return null;
}

export function memberVoteScore(
  context: AssemblyContext,
  voter: MemberContext,
  candidate: MemberContext,
  options: { voterPartyNominee?: string | null; partyEndorsement?: string | null }
): number {
  return scoreTerenaSpeakerVote({
    voter: { ...voter.voterProfile, relationship: relationshipFor(context, voter, candidate) },
    candidate: candidate.candidateProfile,
    voterPartyNominee: options.voterPartyNominee ?? null,
    partyEndorsement: options.partyEndorsement ?? null,
    coalitionPartners: context.coalitionPartnersByParty.get(voter.party) ?? [],
  });
}

export function selectCandidateByScore(
  scored: Array<{ candidate: MemberContext; score: number }>
): MemberContext | null {
  if (scored.length === 0) return null;
  return [...scored].sort(
    (a, b) => b.score - a.score || a.candidate.identity.localeCompare(b.candidate.identity)
  )[0]!.candidate;
}

export function partyNameOf(context: AssemblyContext, party: string): string {
  return (
    context.partyByPartyId.get(party)?.name ?? (party === "independent" ? "Independent" : party)
  );
}

export function caucusNominations(
  context: AssemblyContext
): Array<{ party: string; member: MemberContext; reason: string }> {
  const byParty = new Map<string, MemberContext[]>();
  for (const member of context.members) {
    if (!member.isNPP) continue;
    const list = byParty.get(member.party) ?? [];
    list.push(member);
    byParty.set(member.party, list);
  }
  const nominations: Array<{ party: string; member: MemberContext; reason: string }> = [];
  for (const [party, members] of [...byParty.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const scored = members.map((member) => ({
      member,
      score: scoreTerenaSpeakerCaucusNomination({
        influence: member.candidateProfile.influence,
        favorability: member.candidateProfile.favorability,
        incumbent: !!member.candidateProfile.isIncumbentSpeaker,
        seniorityBonus: member.seniorityBonus,
        strategicPreference: member.voterProfile.strategicPreference,
      }),
    }));
    scored.sort((a, b) => b.score - a.score || a.member.identity.localeCompare(b.member.identity));
    const top = scored[0]!;
    nominations.push({
      party,
      member: top.member,
      reason: `Party caucus nominee (standing score ${top.score.toFixed(1)})`,
    });
  }
  return nominations;
}

export function candidateDocument(
  electionId: ObjectId,
  member: MemberContext,
  input: { now: Date; nominatedBy: "party_caucus" | "self"; partyName: string; reason: string }
): ElectionCandidate {
  return {
    _id: new ObjectId(),
    electionId,
    countryId: "TER",
    state: member.state ?? undefined,
    constituencyId: member.constituencyId ?? undefined,
    characterId: member.isNPP ? (member.nppId ?? member.id) : (member.characterId ?? member.id),
    characterName: member.name,
    party: member.party,
    status: "active",
    support: 50,
    isNPP: member.isNPP,
    ...(member.isNPP && member.nppId ? { nppId: member.nppId } : {}),
    enteredAt: input.now,
    terenaSpeakerCandidacy: {
      identity: member.identity,
      memberOfficeId: member.officeId.toHexString(),
      isNPP: member.isNPP,
      nominatedBy: input.nominatedBy,
      partyName: input.partyName,
      nominationReason: input.reason,
    },
  } as ElectionCandidate;
}

export function pickProceduralOfficer(
  context: AssemblyContext,
  preferNotIdentity?: string | null
): TerenaSpeakerElectionState["proceduralOfficer"] {
  if (context.members.length === 0) return null;
  const ordered = [...context.members].sort((a, b) => {
    if (preferNotIdentity) {
      if (a.identity === preferNotIdentity && b.identity !== preferNotIdentity) return 1;
      if (b.identity === preferNotIdentity && a.identity !== preferNotIdentity) return -1;
    }
    return (
      (a.since ?? "9999").localeCompare(b.since ?? "9999") ||
      a.name.localeCompare(b.name) ||
      a.identity.localeCompare(b.identity)
    );
  });
  const officer = ordered[0]!;
  return {
    identity: officer.identity,
    name: officer.name,
    memberOfficeId: officer.officeId.toHexString(),
    since: officer.since,
  };
}
