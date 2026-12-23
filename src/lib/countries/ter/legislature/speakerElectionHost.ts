/**
 * Native Terena Assembly Speaker election and replacement host (Article IV, Section 2).
 *
 * Uses the shared `elections` / `electionCandidates` / `electedOfficials`
 * repositories. A newly seated Assembly elects a Speaker; midterm vacancies,
 * lost mandates, retirement/death and Acting-President duty suspension trigger
 * a replacement election. No Speaker is ever appointed without a ballot.
 */
import { ObjectId, type Db } from "mongodb";
import type { Election, ElectionCandidate } from "@/lib/db/types/election";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { nppRelationshipsCollection } from "@/lib/db/repositories/nppRelationships";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { coalitionsCollection } from "@/lib/db/repositories/coalitions";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { hasSuspendedTerenaDuties } from "../actingDuties";
import { platformAxisVector } from "../politics/rules";
import { TURNS_PER_YEAR, MS_PER_TURN } from "@/lib/constants/turnTime";
import {
  TERENA_SPEAKER_MAX_NO_QUORUM_EXTENSIONS,
  TERENA_SPEAKER_MAX_NOMINATION_EXTENSIONS,
  resolveTerenaSpeakerRound,
  scoreTerenaSpeakerCaucusNomination,
  scoreTerenaSpeakerPartyEndorsement,
  scoreTerenaSpeakerVote,
  tallyTerenaSpeakerBallots,
  terenaSpeakerElectionTiming,
  terenaSpeakerQuorum,
  type TerenaSpeakerCandidateProfile,
  type TerenaSpeakerElectionReason,
  type TerenaSpeakerElectionState,
  type TerenaSpeakerPartyPosition,
  type TerenaSpeakerRound,
  type TerenaSpeakerVoterProfile,
} from "../rules/speakerElection";

export interface SpeakerElectionRecord extends Omit<Election, "terenaSpeakerElection"> {
  terenaSpeakerElection: TerenaSpeakerElectionState;
}

interface MemberContext {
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

interface PartyContext {
  id: string;
  sequentialId: number;
  name: string;
  economic: number;
  social: number;
}

interface AssemblyContext {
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

function identityOfRow(row: { nppId?: ObjectId | null; characterId?: ObjectId | null }) {
  if (row.nppId) return `npp:${row.nppId.toHexString()}`;
  if (row.characterId) return `player:${row.characterId.toHexString()}`;
  return null;
}

function isoDate(value: Date | undefined | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function clampPolicy(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(5, Math.max(-5, value)) : 0;
}

async function loadAssemblyContext(
  db: Db,
  input: { now: Date; activeSpeakerIdentity?: string | null }
): Promise<AssemblyContext> {
  const allMandates = await electedOfficialsCollection(db)
    .find({ countryId: "TER", officeType: "terAssembly" })
    .toArray();
  const rawMandates = allMandates.filter(
    (row) => (row.seatsHeld ?? 1) > 0 && identityOfRow(row) !== null
  );
  const rawByIdentity = new Map<string, ElectedOfficial[]>();
  for (const row of rawMandates) {
    const identity = identityOfRow(row)!;
    const list = rawByIdentity.get(identity) ?? [];
    list.push(row);
    rawByIdentity.set(identity, list);
  }
  const eligibleMandates = rawMandates.filter((row) => !hasSuspendedTerenaDuties(row));

  const nppIds = eligibleMandates.flatMap((row) => (row.nppId ? [row.nppId] : []));
  const characterIds = eligibleMandates.flatMap((row) =>
    !row.nppId && row.characterId ? [row.characterId] : []
  );
  const allNppIds = rawMandates.flatMap((row) => (row.nppId ? [row.nppId] : []));

  const [nppDocs, characterDocs, allNppDocs, partyDocs, coalitions, cabinets] = await Promise.all([
    nppIds.length
      ? nppsCollection(db)
          .find({ _id: { $in: nppIds } })
          .toArray()
      : [],
    characterIds.length
      ? charactersCollection(db)
          .find({ _id: { $in: characterIds } })
          .toArray()
      : [],
    allNppIds.length
      ? nppsCollection(db)
          .find(
            { _id: { $in: allNppIds } },
            {
              projection: {
                _id: 1,
                retiredAt: 1,
                terenaDepartureKind: 1,
              },
            }
          )
          .toArray()
      : [],
    politicalPartiesCollection(db).find({ countryId: "TER" }).toArray(),
    coalitionsCollection(db).find({ countryId: "TER" }).toArray(),
    cabinetMembersCollection(db).find({ countryId: "TER" }).toArray(),
  ]);

  const nppById = new Map(
    nppDocs.map((row) => [row._id.toHexString(), row as (typeof nppDocs)[number]])
  );
  const nppDepartureById = new Map(
    allNppDocs.map((row) => [
      row._id.toHexString(),
      row as { retiredAt?: Date | null; terenaDepartureKind?: "death" | "retirement" },
    ])
  );
  const characterById = new Map(characterDocs.map((row) => [row._id.toHexString(), row]));

  const parties: PartyContext[] = partyDocs.map((party) => {
    const platform =
      party.issuePositions && Object.keys(party.issuePositions).length > 0
        ? platformAxisVector(party.issuePositions)
        : {
            economic: Math.min(5, Math.max(-5, (party.economicPosition ?? 0) * 2.5)),
            social: Math.min(5, Math.max(-5, (party.socialPosition ?? 0) * 2.5)),
          };
    return {
      id: String(party.sequentialId),
      sequentialId: party.sequentialId,
      name: party.name,
      economic: platform.economic,
      social: platform.social,
    };
  });
  const partyByPartyId = new Map(parties.map((party) => [party.id, party]));

  const coalitionPartnersByParty = new Map<string, Set<string>>();
  const addPartner = (a: string, b: string) => {
    if (!a || !b || a === b || a === "independent" || b === "independent") return;
    const set = coalitionPartnersByParty.get(a) ?? new Set<string>();
    set.add(b);
    coalitionPartnersByParty.set(a, set);
  };
  const addGroup = (partyIds: string[]) => {
    for (const a of partyIds) for (const b of partyIds) addPartner(a, b);
  };
  for (const coalition of coalitions) {
    addGroup((coalition.members ?? []).map((member) => String(member.partySequentialId)));
  }
  // Terena cabinet membership is the operative governing coalition in worlds
  // without a separate coalition document.
  const cabinetParties = new Set<string>();
  for (const member of cabinets) {
    if (member.party && member.party !== "independent") cabinetParties.add(String(member.party));
  }
  addGroup([...cabinetParties]);

  const members: MemberContext[] = [];
  for (const mandate of eligibleMandates) {
    const identity = identityOfRow(mandate)!;
    const isNPP = mandate.isNPP ?? !!mandate.nppId;
    const npp = mandate.nppId ? nppById.get(mandate.nppId.toHexString()) : undefined;
    if (isNPP && npp && npp.retiredAt != null) continue;
    const character = mandate.characterId
      ? characterById.get(mandate.characterId.toHexString())
      : undefined;
    const party = String(mandate.party ?? npp?.party ?? character?.party ?? "independent");
    const partyInfo = partyByPartyId.get(party);
    const policies = npp?.policies ?? character?.policies;
    const economic = clampPolicy(policies?.economic);
    const social = clampPolicy(policies?.social);
    const influence =
      typeof npp?.politicalInfluence === "number"
        ? npp.politicalInfluence
        : typeof character?.politicalInfluence === "number"
          ? character.politicalInfluence
          : 10;
    const favorability =
      typeof npp?.favorability === "number"
        ? npp.favorability
        : typeof character?.favorability === "number"
          ? character.favorability
          : 50;
    const electedAt = mandate.electedAt ?? null;
    const turnsSince = electedAt
      ? Math.max(0, (input.now.getTime() - electedAt.getTime()) / MS_PER_TURN)
      : 0;
    const seniorityBonus = Math.min(12, (turnsSince / TURNS_PER_YEAR) * 2);
    const name = mandate.characterName ?? npp?.name ?? character?.name ?? "Unknown";
    const strategicPreference =
      npp?.politicalProfile?.strategicPreference === "coalition_builder" ||
      npp?.politicalProfile?.strategicPreference === "principled_campaigner" ||
      npp?.politicalProfile?.strategicPreference === "institutional_operator"
        ? npp.politicalProfile.strategicPreference
        : undefined;
    const voterProfile: TerenaSpeakerVoterProfile = {
      identity,
      party,
      economic,
      social,
      ...(strategicPreference ? { strategicPreference } : {}),
      institutionalLoyalty:
        npp?.politicalProfile?.institutionalLoyalty ?? npp?.personality?.loyalty ?? 50,
      factionLoyalty: npp?.politicalProfile?.factionLoyalty ?? 50,
      stubbornness: npp?.personality?.stubbornness ?? 50,
    };
    const candidateProfile: TerenaSpeakerCandidateProfile = {
      identity,
      name,
      party,
      partyName: partyInfo?.name ?? (party === "independent" ? "Independent" : party),
      isNPP,
      influence,
      favorability,
      economic,
      social,
      seniorityBonus,
      ...(input.activeSpeakerIdentity === identity ? { isIncumbentSpeaker: true } : {}),
    };
    members.push({
      identity,
      isNPP,
      id: (isNPP ? mandate.nppId : mandate.characterId) ?? mandate.nppId ?? mandate.characterId!,
      nppId: mandate.nppId ?? null,
      characterId: mandate.characterId ?? null,
      officeId: mandate._id,
      name,
      party,
      partyName: candidateProfile.partyName!,
      state: mandate.state ?? null,
      constituencyId: mandate.constituencyId ?? null,
      electedAt,
      since: electedAt
        ? electedAt.toISOString()
        : (mandate.terenaAssemblyTerm?.assumptionDate ?? null),
      seniorityBonus,
      candidateProfile,
      voterProfile,
    });
  }
  members.sort(
    (a, b) =>
      (a.since ?? "9999").localeCompare(b.since ?? "9999") || a.identity.localeCompare(b.identity)
  );

  // Relationships are only stored for human-linked pairs; NPP candidates are
  // scored on party, coalition, ideology and standing.
  const humanCandidateCharacters = members
    .filter((member) => !member.isNPP && member.characterId)
    .map((member) => member.characterId!);
  const voterNppIds = members
    .filter((member) => member.isNPP && member.nppId)
    .map((member) => member.nppId!);
  const relationships =
    humanCandidateCharacters.length && voterNppIds.length
      ? await nppRelationshipsCollection(db)
          .find({
            characterId: { $in: humanCandidateCharacters },
            nppId: { $in: voterNppIds },
          })
          .toArray()
      : [];
  const relationshipByPair = new Map(
    relationships.map((row) => [`${row.characterId.toHexString()}:${row.nppId.toHexString()}`, row])
  );

  return {
    members,
    byIdentity: new Map(members.map((member) => [member.identity, member])),
    byOfficeId: new Map(members.map((member) => [member.officeId.toHexString(), member])),
    rawMandates,
    rawByIdentity,
    parties,
    partyByPartyId,
    nppById: nppDepartureById,
    relationshipByPair,
    coalitionPartnersByParty: new Map(
      [...coalitionPartnersByParty.entries()].map(([key, value]) => [key, [...value]])
    ),
  };
}

function relationshipFor(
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

function memberVoteScore(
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

function selectCandidateByScore(
  scored: Array<{ candidate: MemberContext; score: number }>
): MemberContext | null {
  if (scored.length === 0) return null;
  return [...scored].sort(
    (a, b) => b.score - a.score || a.candidate.identity.localeCompare(b.candidate.identity)
  )[0]!.candidate;
}

function partyNameOf(context: AssemblyContext, party: string): string {
  return (
    context.partyByPartyId.get(party)?.name ?? (party === "independent" ? "Independent" : party)
  );
}

function caucusNominations(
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

function candidateDocument(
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

function pickProceduralOfficer(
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

async function loadCurrentAssemblyTerm(db: Db): Promise<{
  cycle: number;
  termEnd: string;
  assumptionDate: string;
  assumedTurn: number | null;
} | null> {
  const latest = (await electionsCollection(db)
    .find(
      {
        countryId: "TER",
        electionType: "terAssembly",
        "terenaAssemblyMandate.assumedAt": { $exists: true },
      },
      { projection: { terenaAssemblyMandate: 1 } }
    )
    .sort({ "terenaAssemblyMandate.assumptionDate": -1 })
    .limit(1)
    .toArray()) as Array<{
    terenaAssemblyMandate?: {
      cycle: number;
      termEnd: string;
      assumptionDate: string;
      assumedTurn?: number;
    };
  }>;
  const mandate = latest[0]?.terenaAssemblyMandate;
  if (!mandate) return null;
  return {
    cycle: mandate.cycle,
    termEnd: mandate.termEnd,
    assumptionDate: mandate.assumptionDate,
    assumedTurn: typeof mandate.assumedTurn === "number" ? mandate.assumedTurn : null,
  };
}

async function openSpeakerElection(
  db: Db,
  input: {
    now: Date;
    currentTurn: number;
    civilDate: string;
    reason: TerenaSpeakerElectionReason;
    termCycle: number;
    termEnd: string;
    totalSeats: number;
    outgoingSpeakerIdentity?: string | null;
    context: AssemblyContext;
  }
): Promise<{ election: SpeakerElectionRecord; candidates: ElectionCandidate[] }> {
  const electionId = new ObjectId();
  const timing = terenaSpeakerElectionTiming(input.currentTurn);
  const nominations = caucusNominations(input.context);
  const candidateDocs: ElectionCandidate[] = [];
  const partyPositions: TerenaSpeakerPartyPosition[] = [];
  for (const nomination of nominations) {
    if (
      candidateDocs.some(
        (row) => row.terenaSpeakerCandidacy?.identity === nomination.member.identity
      )
    ) {
      continue;
    }
    const doc = candidateDocument(electionId, nomination.member, {
      now: input.now,
      nominatedBy: "party_caucus",
      partyName: partyNameOf(input.context, nomination.party),
      reason: nomination.reason,
    });
    candidateDocs.push(doc);
    partyPositions.push({
      round: 1,
      basis: "nominee",
      partyId: nomination.party,
      partyName: partyNameOf(input.context, nomination.party),
      candidateId: doc._id.toHexString(),
      candidateIdentity: nomination.member.identity,
      candidateName: nomination.member.name,
      reason: nomination.reason,
    });
  }
  const state: TerenaSpeakerElectionState = {
    stage: "nominating",
    reason: input.reason,
    termCycle: input.termCycle,
    termEnd: input.termEnd,
    openedTurn: input.currentTurn,
    openedAt: input.now,
    ...timing,
    nominationExtensions: 0,
    noQuorumExtensions: 0,
    proceduralOfficer: pickProceduralOfficer(input.context, input.outgoingSpeakerIdentity),
    partyPositions,
    ballots: {},
    rounds: [],
  };
  const election: SpeakerElectionRecord = {
    _id: electionId,
    countryId: "TER",
    electionType: "terSpeaker",
    state: "TER",
    seatId: `TER:terSpeaker:${electionId.toHexString()}`,
    cycle: input.termCycle,
    electionYear: input.termCycle,
    totalSeats: input.totalSeats,
    status: "active",
    startTurn: input.currentTurn,
    endTurn: timing.votingEndsTurn,
    startTime: input.now,
    endTime: input.now,
    createdAt: input.now,
    updatedAt: input.now,
    terenaSpeakerElection: state,
  } as SpeakerElectionRecord;
  await electionsCollection(db).insertOne(election);
  if (candidateDocs.length > 0) {
    await electionCandidatesCollection(db).insertMany(candidateDocs);
  }
  return { election, candidates: candidateDocs };
}

function activeSpeakerDocs(officials: ElectedOfficial[]): ElectedOfficial[] {
  return officials.filter(
    (row) =>
      (row.countryId ?? "TER") === "TER" &&
      row.officeType === "speaker" &&
      !row.vacatedAt &&
      row.terenaSpeakerTerm?.status !== "ended"
  );
}

function endTerm(
  row: ElectedOfficial,
  input: { now: Date; reason: string; replacementElectionId?: string }
): ElectedOfficial["terenaSpeakerTerm"] {
  const existing = row.terenaSpeakerTerm ?? {};
  const termEnd = row.terenaSpeakerTerm?.termEnd ?? isoDate(row.termEnds);
  return {
    ...existing,
    ...(termEnd ? { termEnd } : {}),
    status: "ended",
    endedAt: input.now,
    endedReason: input.reason,
    ...(input.replacementElectionId ? { replacementElectionId: input.replacementElectionId } : {}),
  };
}

async function vacateSpeakerRow(
  db: Db,
  row: ElectedOfficial,
  input: { now: Date; reason: string; replacementElectionId?: string }
) {
  await electedOfficialsCollection(db).updateOne(
    { _id: row._id, countryId: "TER", officeType: "speaker" },
    {
      $set: {
        vacatedAt: input.now,
        vacancyReason: input.reason,
        terenaSpeakerTerm: endTerm(row, input),
        updatedAt: input.now,
      },
    }
  );
}

async function seatSpeakerWinner(
  db: Db,
  input: {
    now: Date;
    currentTurn: number;
    civilDate: string;
    election: SpeakerElectionRecord;
    candidate: ElectionCandidate;
    member: MemberContext;
    round: TerenaSpeakerRound;
  }
): Promise<ElectedOfficial> {
  const state = input.election.terenaSpeakerElection;
  const activeRows = await electedOfficialsCollection(db)
    .find({
      countryId: "TER",
      officeType: "speaker",
      vacatedAt: { $exists: false },
    })
    .toArray();
  for (const row of activeRows) {
    await vacateSpeakerRow(db, row, {
      now: input.now,
      reason: "replaced-by-election",
      replacementElectionId: input.election._id.toHexString(),
    });
  }
  const termEnds = new Date(`${state.termEnd}T00:00:00.000Z`);
  const speakerOffice: ElectedOfficial = {
    _id: new ObjectId(),
    countryId: "TER",
    officeType: "speaker",
    state: input.member.state ?? undefined,
    constituencyId: input.member.constituencyId ?? undefined,
    characterId: input.member.isNPP ? null : input.member.characterId,
    nppId: input.member.isNPP ? input.member.nppId : null,
    characterName: input.member.name,
    party: input.member.party,
    isNPP: input.member.isNPP,
    seatsHeld: 0,
    electedAt: input.now,
    termEnds,
    electionId: input.election._id,
    terenaSpeakerTerm: {
      electionId: input.election._id.toHexString(),
      startDate: input.civilDate,
      startTurn: input.currentTurn,
      termEnd: state.termEnd,
      cycle: state.termCycle,
      status: "sitting",
    },
    createdAt: input.now,
    updatedAt: input.now,
  };
  await electedOfficialsCollection(db).insertOne(speakerOffice);
  return speakerOffice;
}

function updateRound(
  rounds: TerenaSpeakerRound[],
  roundNumber: 1 | 2,
  patch: Partial<TerenaSpeakerRound>
): TerenaSpeakerRound {
  let index = rounds.findIndex((row) => row.round === roundNumber);
  if (index < 0) {
    rounds.push({
      round: roundNumber,
      startedTurn: patch.startedTurn ?? 0,
      candidateIds: patch.candidateIds ?? [],
      votes: {},
      ballotsCast: 0,
      quorum: patch.quorum ?? 0,
      quorumMet: false,
      majorityThreshold: 0,
      outcome: "pending",
      ...patch,
    });
    index = rounds.length - 1;
  }
  rounds[index] = { ...rounds[index]!, ...patch };
  return rounds[index]!;
}

function activeCandidateDocs(
  candidates: ElectionCandidate[],
  context: AssemblyContext
): ElectionCandidate[] {
  return candidates.filter((candidate) => {
    if (candidate.status !== "active") return false;
    const identity = candidate.terenaSpeakerCandidacy?.identity;
    return !!identity && context.byIdentity.has(identity);
  });
}

function partyNomineeByIdentity(state: TerenaSpeakerElectionState): Map<string, string> {
  const map = new Map<string, string>();
  for (const position of state.partyPositions) {
    if (position.round === 1 && position.basis === "nominee" && position.candidateIdentity) {
      map.set(position.partyId, position.candidateIdentity);
    }
  }
  return map;
}

function partyEndorsementByIdentity(state: TerenaSpeakerElectionState): Map<string, string> {
  const map = new Map<string, string>();
  for (const position of state.partyPositions) {
    if (position.round === 2 && position.basis === "endorsement" && position.candidateIdentity) {
      map.set(position.partyId, position.candidateIdentity);
    }
  }
  return map;
}

function castNppBallots(input: {
  context: AssemblyContext;
  election: SpeakerElectionRecord;
  candidates: ElectionCandidate[];
  round: 1 | 2;
  now: Date;
}): number {
  const state = input.election.terenaSpeakerElection;
  const candidateByCandidateId = new Map(
    input.candidates.map((candidate) => [candidate._id.toHexString(), candidate])
  );
  const field: MemberContext[] = [];
  for (const candidate of input.candidates) {
    const identity = candidate.terenaSpeakerCandidacy?.identity;
    const member = identity ? input.context.byIdentity.get(identity) : null;
    if (member) field.push(member);
  }
  if (field.length === 0) return 0;
  const nominees = partyNomineeByIdentity(state);
  const endorsements = partyEndorsementByIdentity(state);
  let cast = 0;
  for (const voter of input.context.members) {
    if (!voter.isNPP) continue;
    const ballotKey = voter.identity;
    const existing = state.ballots[ballotKey];
    if (existing && candidateByCandidateId.has(existing.candidateId)) continue;
    const voterPartyNominee = nominees.get(voter.party) ?? null;
    const partyEndorsement = input.round === 2 ? (endorsements.get(voter.party) ?? null) : null;
    const scored = field.map((candidate) => ({
      candidate,
      score: memberVoteScore(input.context, voter, candidate, {
        voterPartyNominee,
        partyEndorsement,
      }),
    }));
    const chosen = selectCandidateByScore(scored);
    if (!chosen) continue;
    const candidateDoc = input.candidates.find(
      (row) => row.terenaSpeakerCandidacy?.identity === chosen.identity
    );
    if (!candidateDoc) continue;
    state.ballots[ballotKey] = {
      candidateId: candidateDoc._id.toHexString(),
      castBy: "npp",
      castTurn: input.election.terenaSpeakerElection.openedTurn,
      castAt: input.now,
    };
    cast += 1;
  }
  return cast;
}

function buildRunoffPartyPositions(input: {
  context: AssemblyContext;
  state: TerenaSpeakerElectionState;
  finalists: ElectionCandidate[];
}): TerenaSpeakerPartyPosition[] {
  const finalistMembers = input.finalists
    .map((candidate) => {
      const identity = candidate.terenaSpeakerCandidacy?.identity;
      return identity ? (input.context.byIdentity.get(identity) ?? null) : null;
    })
    .filter((member): member is MemberContext => !!member);
  if (finalistMembers.length === 0) return [];
  const positions: TerenaSpeakerPartyPosition[] = [];
  for (const party of input.context.parties) {
    const scored = finalistMembers.map((member) => ({
      candidate: member,
      score: scoreTerenaSpeakerPartyEndorsement({
        party: party.id,
        economic: party.economic,
        social: party.social,
        candidate: member.candidateProfile,
        coalitionPartners: input.context.coalitionPartnersByParty.get(party.id) ?? [],
      }),
    }));
    const chosen = selectCandidateByScore(scored);
    if (!chosen) continue;
    const doc = input.finalists.find(
      (row) => row.terenaSpeakerCandidacy?.identity === chosen.identity
    );
    positions.push({
      round: 2,
      basis: "endorsement",
      partyId: party.id,
      partyName: party.name,
      candidateId: doc?._id.toHexString() ?? null,
      candidateIdentity: chosen.identity,
      candidateName: chosen.name,
      reason: "Party organization endorsement among runoff finalists",
    });
  }
  return positions;
}

async function saveElection(db: Db, election: SpeakerElectionRecord, now: Date) {
  const state = election.terenaSpeakerElection;
  await electionsCollection(db).updateOne(
    { _id: election._id, countryId: "TER", electionType: "terSpeaker" },
    {
      $set: {
        status: election.status,
        endTurn: election.endTurn,
        updatedAt: now,
        terenaSpeakerElection: state,
      },
    }
  );
}

async function completeElection(
  db: Db,
  input: {
    now: Date;
    currentTurn: number;
    civilDate: string;
    election: SpeakerElectionRecord;
    winnerId: string;
    round: TerenaSpeakerRound;
    tieBreak?: string;
  }
): Promise<{ seated: boolean; summary: string }> {
  const state = input.election.terenaSpeakerElection;
  const candidates = await electionCandidatesCollection(db)
    .find({ electionId: input.election._id })
    .toArray();
  const winnerDoc = candidates.find((row) => row._id.toHexString() === input.winnerId);
  const winnerIdentity = winnerDoc?.terenaSpeakerCandidacy?.identity;
  const context = await loadAssemblyContext(db, { now: input.now });
  const winnerMember = winnerIdentity ? context.byIdentity.get(winnerIdentity) : null;
  if (!winnerDoc || !winnerMember) {
    state.stage = "failed";
    state.terminationReason = "winner-ineligible";
    input.election.status = "cancelled";
    input.election.endTurn = input.currentTurn;
    state.completedTurn = input.currentTurn;
    state.completedAt = input.now;
    await saveElection(db, input.election, input.now);
    await electionCandidatesCollection(db).updateMany(
      { electionId: input.election._id, status: "active" },
      { $set: { status: "withdrawn", updatedAt: input.now } }
    );
    return {
      seated: false,
      summary: "Speaker election voided: the winning candidate was no longer eligible.",
    };
  }
  const speakerOffice = await seatSpeakerWinner(db, {
    now: input.now,
    currentTurn: input.currentTurn,
    civilDate: input.civilDate,
    election: input.election,
    candidate: winnerDoc,
    member: winnerMember,
    round: input.round,
  });
  state.stage = "completed";
  state.winnerCandidateId = winnerDoc._id.toHexString();
  state.winnerIdentity = winnerMember.identity;
  state.winnerName = winnerMember.name;
  state.winnerParty = winnerMember.party;
  state.completedTurn = input.currentTurn;
  state.completedAt = input.now;
  input.election.status = "completed";
  input.election.endTurn = input.currentTurn;
  await saveElection(db, input.election, input.now);
  await electionCandidatesCollection(db).bulkWrite(
    candidates.flatMap((candidate) => {
      const result = candidate._id.equals(winnerDoc._id)
        ? ("elected" as const)
        : candidate.terenaSpeakerCandidacy && candidate.status === "active"
          ? ("defeated" as const)
          : null;
      if (!result) return [];
      return [
        {
          updateOne: {
            filter: { _id: candidate._id, electionId: input.election._id },
            update: {
              $set: {
                status: "withdrawn" as const,
                "terenaSpeakerCandidacy.result": result,
                updatedAt: input.now,
              },
            },
          },
        },
      ];
    })
  );
  const roundOutcome =
    input.round.outcome === "tie-resolved" &&
    !state.rounds.find((row) => row.round === input.round.round)?.tieBreak
      ? "elected"
      : input.round.outcome;
  const savedRound = state.rounds.find((row) => row.round === input.round.round);
  if (savedRound) savedRound.outcome = roundOutcome;
  if (input.tieBreak && savedRound) savedRound.tieBreak = input.tieBreak;
  // Persist final tie-break annotation.
  await saveElection(db, input.election, input.now);
  void speakerOffice;
  return {
    seated: true,
    summary: `${winnerMember.name} (${winnerMember.partyName}) elected Speaker of the National Assembly.`,
  };
}

export interface SpeakerLifecycleResult {
  vacancies: number;
  opened: number;
  completed: number;
  terminated: number;
  events: string[];
}

/**
 * Run inside the caller's transaction (Assembly lifecycle / tests). Checks
 * current authority, handles regular and midterm transitions, advances open
 * elections and records historical terms.
 */
export async function processTerenaSpeakerLifecycle(
  db: Db,
  input: {
    now: Date;
    currentTurn: number;
    civilDate: string;
    totalSeats: number;
    regularAssumption?: {
      cycle: number;
      termEnd: string;
      assumptionDate: string;
      assumedTurn?: number;
    } | null;
    initializing?: boolean;
  }
): Promise<SpeakerLifecycleResult> {
  const result: SpeakerLifecycleResult = {
    vacancies: 0,
    opened: 0,
    completed: 0,
    terminated: 0,
    events: [],
  };
  const speakerDocs = await electedOfficialsCollection(db)
    .find({ countryId: "TER", officeType: "speaker" })
    .sort({ electedAt: 1, createdAt: 1 })
    .toArray();
  const activeBefore = activeSpeakerDocs(speakerDocs);
  const activeSpeakerIdentityBefore = activeBefore.length
    ? identityOfRow(activeBefore[activeBefore.length - 1]!)
    : null;

  const rawMandatesAll = await electedOfficialsCollection(db)
    .find({ countryId: "TER", officeType: "terAssembly" })
    .toArray();
  const rawByIdentity = new Map<string, ElectedOfficial[]>();
  for (const row of rawMandatesAll) {
    const identity = identityOfRow(row);
    if (!identity) continue;
    const list = rawByIdentity.get(identity) ?? [];
    list.push(row);
    rawByIdentity.set(identity, list);
  }
  const nppIdsForDeparture = speakerDocs.flatMap((row) => (row.nppId ? [row.nppId] : []));
  const departureDocs = nppIdsForDeparture.length
    ? await nppsCollection(db)
        .find(
          { _id: { $in: nppIdsForDeparture } },
          { projection: { _id: 1, retiredAt: 1, terenaDepartureKind: 1 } }
        )
        .toArray()
    : [];
  const departureById = new Map(
    departureDocs.map((row) => [
      row._id.toHexString(),
      row as { retiredAt?: Date | null; terenaDepartureKind?: "death" | "retirement" },
    ])
  );

  const latestTerm = await loadCurrentAssemblyTerm(db);
  const officialTerm = rawMandatesAll
    .map((row) => row.terenaAssemblyTerm)
    .filter((term): term is NonNullable<typeof term> => !!term)
    .sort((a, b) => b.assumptionDate.localeCompare(a.assumptionDate))[0];
  const regularAssumption =
    input.regularAssumption ??
    (latestTerm && latestTerm.assumedTurn === input.currentTurn ? latestTerm : null);
  const termCycle =
    regularAssumption?.cycle ??
    latestTerm?.cycle ??
    officialTerm?.cycle ??
    Number(input.civilDate.slice(0, 4));
  const termEnd =
    regularAssumption?.termEnd ??
    latestTerm?.termEnd ??
    officialTerm?.termEnd ??
    `${Number(input.civilDate.slice(0, 4)) + 4}-06-01`;

  const activeMembers = await loadAssemblyContext(db, {
    now: input.now,
    activeSpeakerIdentity: activeSpeakerIdentityBefore,
  });

  // Determine whether a sitting Speaker must lose office.
  let outgoingIdentity: string | null = null;
  const vacatedOfficeIds: ObjectId[] = [];
  let pendingReason: TerenaSpeakerElectionReason = "vacancy";
  let regularTriggered = false;
  if (activeBefore.length > 0) {
    for (let i = 0; i < activeBefore.length; i += 1) {
      const row = activeBefore[i]!;
      const identity = identityOfRow(row);
      const rawMandate = identity ? (rawByIdentity.get(identity) ?? []) : [];
      const mandate = rawMandate.find((m) => (m.seatsHeld ?? 1) > 0);
      const suspended =
        hasSuspendedTerenaDuties(row) || rawMandate.some((m) => hasSuspendedTerenaDuties(m));
      const departure = row.nppId ? departureById.get(row.nppId.toHexString()) : undefined;
      const holderRetired = departure?.retiredAt != null;
      const holderSeated = !!identity && activeMembers.byIdentity.has(identity);
      const termEnded =
        (row.terenaSpeakerTerm?.termEnd != null &&
          input.civilDate >= row.terenaSpeakerTerm.termEnd) ||
        (isoDate(row.termEnds) != null && input.civilDate >= isoDate(row.termEnds)!);
      const regularForThisRow =
        !!regularAssumption &&
        row.terenaSpeakerTerm?.cycle !== termCycle &&
        !(
          row.terenaSpeakerTerm?.status === "sitting" && row.terenaSpeakerTerm?.cycle === termCycle
        );
      let reason: string | null = null;
      if (suspended) reason = "suspension";
      else if (holderRetired) {
        reason =
          departure?.terenaDepartureKind === "death"
            ? "death"
            : departure?.terenaDepartureKind === "retirement"
              ? "retirement"
              : "vacancy";
      } else if (!mandate) reason = "lost-mandate";
      else if (!holderSeated) reason = "vacancy";
      else if (regularForThisRow || (termEnded && regularAssumption)) reason = "term-ended";
      else if (termEnded && !regularAssumption) reason = "term-ended";
      if (!reason && activeBefore.length > 1 && i < activeBefore.length - 1) reason = "superseded";

      if (reason) {
        await vacateSpeakerRow(db, row, { now: input.now, reason });
        vacatedOfficeIds.push(row._id);
        result.vacancies += 1;
        outgoingIdentity = identity;
        if (reason === "term-ended") {
          regularTriggered = true;
          pendingReason = "regular";
        } else if (reason === "suspension") {
          pendingReason = "suspension";
          result.events.push(
            `Speaker ${row.characterName ?? "officeholder"} vacated the chair on duty suspension as Acting President.`
          );
        } else if (reason === "death" || reason === "retirement") {
          pendingReason = reason;
          result.events.push(
            `Speaker ${row.characterName ?? "officeholder"} vacated the chair (${reason}).`
          );
        } else {
          pendingReason = reason === "lost-mandate" ? "lost-mandate" : "vacancy";
          if (reason === "lost-mandate") {
            result.events.push(
              `Speaker ${row.characterName ?? "officeholder"} lost the Assembly mandate and Speaker authority.`
            );
          }
        }
      }
    }
  }

  if (regularAssumption && activeBefore.length === 0) {
    // Newly seated Assembly with no continuing Speaker: regular election.
    regularTriggered = true;
    pendingReason = "regular";
  }
  if (regularAssumption && activeBefore.length > 0) {
    const stillSitting = activeSpeakerDocs(
      await electedOfficialsCollection(db)
        .find({ countryId: "TER", officeType: "speaker" })
        .toArray()
    ).some(
      (row) =>
        row.terenaSpeakerTerm?.status === "sitting" && row.terenaSpeakerTerm?.cycle === termCycle
    );
    if (!stillSitting && !regularTriggered) {
      regularTriggered = true;
      pendingReason = "regular";
    }
  }

  let open = (await electionsCollection(db).findOne(
    {
      countryId: "TER",
      electionType: "terSpeaker",
      status: "active",
    },
    { sort: { openedTurn: -1, _id: -1 } }
  )) as SpeakerElectionRecord | null;
  if (open && !open.terenaSpeakerElection) open = null;

  const remainingActive = activeSpeakerDocs(
    await electedOfficialsCollection(db).find({ countryId: "TER", officeType: "speaker" }).toArray()
  );

  const advanceExisting = async (election: SpeakerElectionRecord) => {
    const state = election.terenaSpeakerElection;
    const context = await loadAssemblyContext(db, {
      now: input.now,
      activeSpeakerIdentity: remainingActive.length ? identityOfRow(remainingActive[0]!) : null,
    });
    const eligibleIdentities = new Set(context.members.map((member) => member.identity));
    const candidateDocs = await electionCandidatesCollection(db)
      .find({ electionId: election._id })
      .toArray();
    const ineligibleOps = candidateDocs.flatMap((doc) => {
      if (doc.status !== "active") return [];
      const identity = doc.terenaSpeakerCandidacy?.identity;
      if (identity && eligibleIdentities.has(identity)) return [];
      doc.status = "withdrawn";
      doc.withdrawnAt = input.now;
      if (doc.terenaSpeakerCandidacy) doc.terenaSpeakerCandidacy.result = "withdrawn";
      return [
        {
          updateOne: {
            filter: { _id: doc._id, electionId: election._id },
            update: {
              $set: {
                status: "withdrawn" as const,
                withdrawnAt: input.now,
                ...(doc.terenaSpeakerCandidacy
                  ? { "terenaSpeakerCandidacy.result": "withdrawn" }
                  : {}),
              },
            },
          },
        },
      ];
    });
    if (ineligibleOps.length) await electionCandidatesCollection(db).bulkWrite(ineligibleOps);
    const activeCandidates = activeCandidateDocs(candidateDocs, context);
    const candidateIdSet = new Set(activeCandidates.map((row) => row._id.toHexString()));

    const closeAsFailed = async (reason: string) => {
      state.stage = "failed";
      state.terminationReason = reason;
      election.status = "cancelled";
      election.endTurn = input.currentTurn;
      state.completedTurn = input.currentTurn;
      state.completedAt = input.now;
      await saveElection(db, election, input.now);
      await electionCandidatesCollection(db).updateMany(
        { electionId: election._id, status: "active" },
        { $set: { status: "withdrawn", updatedAt: input.now } }
      );
      result.terminated += 1;
      result.events.push(`Speaker election voided (${reason}).`);
    };

    if (state.stage === "nominating") {
      if (input.currentTurn < state.nominationEndsTurn) return;
      if (activeCandidates.length === 0) {
        if (state.nominationExtensions < TERENA_SPEAKER_MAX_NOMINATION_EXTENSIONS) {
          state.nominationExtensions += 1;
          state.nominationEndsTurn = input.currentTurn + 1;
          election.endTurn = state.votingEndsTurn;
          await saveElection(db, election, input.now);
          return;
        }
        await closeAsFailed("no-candidates");
        return;
      }
      state.stage = "voting";
      state.votingStartsTurn = input.currentTurn;
      state.votingEndsTurn = input.currentTurn + 1;
      state.ballots = {};
      state.partyPositions = state.partyPositions.filter((row) => row.round === 1);
      state.rounds.push({
        round: 1,
        startedTurn: input.currentTurn,
        candidateIds: activeCandidates.map((row) => row._id.toHexString()),
        votes: {},
        ballotsCast: 0,
        quorum: terenaSpeakerQuorum(input.totalSeats),
        quorumMet: false,
        majorityThreshold: 0,
        outcome: "pending",
      });
      castNppBallots({ context, election, candidates: activeCandidates, round: 1, now: input.now });
      election.endTurn = state.votingEndsTurn;
      await saveElection(db, election, input.now);
      return;
    }

    if (state.stage === "voting") {
      castNppBallots({ context, election, candidates: activeCandidates, round: 1, now: input.now });
      if (input.currentTurn < state.votingEndsTurn) {
        await saveElection(db, election, input.now);
        return;
      }
      const round = state.rounds.find((row) => row.round === 1);
      if (!round) return;
      const candidateIds = round.candidateIds.filter((id) => candidateIdSet.has(id));
      if (candidateIds.length === 0) {
        await closeAsFailed("no-candidates");
        return;
      }
      const tally = tallyTerenaSpeakerBallots({
        ballots: state.ballots,
        eligibleVoters: eligibleIdentities,
        candidateIds,
      });
      const resolved = resolveTerenaSpeakerRound({
        round: 1,
        candidateIds,
        votes: tally.votes,
        totalSeats: input.totalSeats,
      });
      const updated = updateRound(state.rounds, 1, {
        endedTurn: input.currentTurn,
        candidateIds,
        votes: tally.votes,
        ballotsCast: resolved.ballotsCast,
        quorum: resolved.quorum,
        quorumMet: resolved.quorumMet,
        majorityThreshold: resolved.majorityThreshold,
        outcome: resolved.outcome,
        ...(resolved.winnerCandidateId ? { winnerCandidateId: resolved.winnerCandidateId } : {}),
        ...(resolved.runoffCandidateIds ? { runoffCandidateIds: resolved.runoffCandidateIds } : {}),
        ...(resolved.tieBreak ? { tieBreak: resolved.tieBreak } : {}),
      });
      if (resolved.outcome === "no-quorum") {
        if (state.noQuorumExtensions < TERENA_SPEAKER_MAX_NO_QUORUM_EXTENSIONS) {
          state.noQuorumExtensions += 1;
          state.votingEndsTurn = input.currentTurn + 1;
          election.endTurn = state.votingEndsTurn;
          await saveElection(db, election, input.now);
          return;
        }
        await closeAsFailed("no-quorum");
        return;
      }
      if (resolved.outcome === "elected" && resolved.winnerCandidateId) {
        const outcome = await completeElection(db, {
          now: input.now,
          currentTurn: input.currentTurn,
          civilDate: input.civilDate,
          election,
          winnerId: resolved.winnerCandidateId,
          round: updated,
        });
        if (outcome.seated) result.completed += 1;
        result.events.push(outcome.summary);
        return;
      }
      if (resolved.outcome === "runoff" && resolved.runoffCandidateIds?.length) {
        const finalists = activeCandidates.filter((row) =>
          resolved.runoffCandidateIds!.includes(row._id.toHexString())
        );
        if (finalists.length === 0) {
          await closeAsFailed("no-candidates");
          return;
        }
        const finalistIds = finalists.map((row) => row._id);
        const eliminated = activeCandidates.filter(
          (row) => !resolved.runoffCandidateIds!.includes(row._id.toHexString())
        );
        if (eliminated.length) {
          await electionCandidatesCollection(db).updateMany(
            { _id: { $in: eliminated.map((row) => row._id) }, electionId: election._id },
            {
              $set: {
                status: "withdrawn",
                withdrawnAt: input.now,
                updatedAt: input.now,
                "terenaSpeakerCandidacy.result": "defeated",
              },
            }
          );
          for (const row of eliminated) {
            row.status = "withdrawn";
            if (row.terenaSpeakerCandidacy) row.terenaSpeakerCandidacy.result = "defeated";
          }
        }
        state.stage = "runoff";
        state.runoffEndsTurn = input.currentTurn + 1;
        state.ballots = {};
        state.partyPositions = [
          ...state.partyPositions.filter((row) => row.round === 1),
          ...buildRunoffPartyPositions({ context, state, finalists }),
        ];
        state.rounds.push({
          round: 2,
          startedTurn: input.currentTurn,
          candidateIds: finalistIds.map((id) => id.toHexString()),
          votes: {},
          ballotsCast: 0,
          quorum: terenaSpeakerQuorum(input.totalSeats),
          quorumMet: false,
          majorityThreshold: 0,
          outcome: "pending",
        });
        castNppBallots({ context, election, candidates: finalists, round: 2, now: input.now });
        election.endTurn = state.runoffEndsTurn;
        await saveElection(db, election, input.now);
        return;
      }
      await saveElection(db, election, input.now);
      return;
    }

    if (state.stage === "runoff") {
      const round = state.rounds.find((row) => row.round === 2);
      if (!round) return;
      const finalistCandidates = activeCandidates.filter((row) =>
        round.candidateIds.includes(row._id.toHexString())
      );
      if (finalistCandidates.length === 0) {
        await closeAsFailed("no-candidates");
        return;
      }
      castNppBallots({
        context,
        election,
        candidates: finalistCandidates,
        round: 2,
        now: input.now,
      });
      if (input.currentTurn < (state.runoffEndsTurn ?? state.votingEndsTurn)) {
        await saveElection(db, election, input.now);
        return;
      }
      const candidateIds = finalistCandidates.map((row) => row._id.toHexString());
      const tally = tallyTerenaSpeakerBallots({
        ballots: state.ballots,
        eligibleVoters: eligibleIdentities,
        candidateIds,
      });
      const round1 = state.rounds.find((row) => row.round === 1);
      const seniority: Record<string, { since: string | null; identity: string }> = {};
      for (const candidate of finalistCandidates) {
        const member = context.byIdentity.get(candidate.terenaSpeakerCandidacy?.identity ?? "");
        if (member)
          seniority[candidate._id.toHexString()] = {
            since: member.since,
            identity: member.identity,
          };
      }
      const resolved = resolveTerenaSpeakerRound({
        round: 2,
        candidateIds,
        votes: tally.votes,
        totalSeats: input.totalSeats,
        previousVotes: round1?.votes ?? {},
        seniority,
      });
      const updated = updateRound(state.rounds, 2, {
        endedTurn: input.currentTurn,
        candidateIds,
        votes: tally.votes,
        ballotsCast: resolved.ballotsCast,
        quorum: resolved.quorum,
        quorumMet: resolved.quorumMet,
        majorityThreshold: resolved.majorityThreshold,
        outcome: resolved.outcome,
        ...(resolved.winnerCandidateId ? { winnerCandidateId: resolved.winnerCandidateId } : {}),
        ...(resolved.tieBreak ? { tieBreak: resolved.tieBreak } : {}),
      });
      if (resolved.outcome === "no-quorum") {
        if (state.noQuorumExtensions < TERENA_SPEAKER_MAX_NO_QUORUM_EXTENSIONS) {
          state.noQuorumExtensions += 1;
          state.runoffEndsTurn = input.currentTurn + 1;
          election.endTurn = state.runoffEndsTurn;
          await saveElection(db, election, input.now);
          return;
        }
        await closeAsFailed("no-quorum");
        return;
      }
      if (
        (resolved.outcome === "elected" || resolved.outcome === "tie-resolved") &&
        resolved.winnerCandidateId
      ) {
        const outcome = await completeElection(db, {
          now: input.now,
          currentTurn: input.currentTurn,
          civilDate: input.civilDate,
          election,
          winnerId: resolved.winnerCandidateId,
          round: updated,
          tieBreak: resolved.tieBreak,
        });
        if (outcome.seated) result.completed += 1;
        result.events.push(outcome.summary);
        return;
      }
      await saveElection(db, election, input.now);
    }
  };

  if (open) {
    await advanceExisting(open);
    return result;
  }

  // No open election: decide whether one is due.
  const currentActive = activeSpeakerDocs(
    await electedOfficialsCollection(db).find({ countryId: "TER", officeType: "speaker" }).toArray()
  );
  const hasActive = currentActive.length > 0;
  let shouldOpen = false;
  let reason: TerenaSpeakerElectionReason = pendingReason;
  if (regularTriggered) {
    shouldOpen = true;
    reason = "regular";
  } else if (!hasActive) {
    shouldOpen = true;
    reason = pendingReason;
  }
  if (!shouldOpen) return result;
  if (input.initializing && !regularTriggered) return result;
  if (activeMembers.members.length === 0) return result;

  const latest = (await electionsCollection(db).findOne(
    { countryId: "TER", electionType: "terSpeaker" },
    { sort: { openedTurn: -1, _id: -1 } }
  )) as SpeakerElectionRecord | null;
  if (
    latest &&
    latest.status === "cancelled" &&
    (latest.terenaSpeakerElection?.openedTurn ?? 0) >= input.currentTurn
  ) {
    return result;
  }
  if (
    reason === "regular" &&
    latest &&
    latest.status === "completed" &&
    latest.terenaSpeakerElection?.termCycle === termCycle
  ) {
    return result;
  }
  if (reason === "regular" && hasActive) {
    const sittingSameCycle = currentActive.some(
      (row) =>
        row.terenaSpeakerTerm?.cycle === termCycle && row.terenaSpeakerTerm?.status === "sitting"
    );
    if (sittingSameCycle) return result;
  }
  const opened = await openSpeakerElection(db, {
    now: input.now,
    currentTurn: input.currentTurn,
    civilDate: input.civilDate,
    reason,
    termCycle,
    termEnd,
    totalSeats: input.totalSeats,
    outgoingSpeakerIdentity: outgoingIdentity,
    context: activeMembers,
  });
  result.opened += 1;
  if (vacatedOfficeIds.length > 0) {
    await electedOfficialsCollection(db).updateMany(
      {
        _id: { $in: vacatedOfficeIds },
        countryId: "TER",
        officeType: "speaker",
      },
      {
        $set: {
          "terenaSpeakerTerm.replacementElectionId": opened.election._id.toHexString(),
          updatedAt: input.now,
        },
      }
    );
  }
  if (reason === "regular") {
    result.events.push(
      `The newly seated Assembly opened nominations for Speaker (term beginning ${input.civilDate}).`
    );
  } else {
    result.events.push(`Assembly opened a replacement election for Speaker (${reason}).`);
  }
  return result;
}

/* ------------------------------------------------------------------ */
