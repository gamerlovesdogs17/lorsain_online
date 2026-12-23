/**
 * Native Terena Assembly Floor Leader and Whip institutions.
 *
 * Every represented parliamentary party elects both offices from its seated
 * Assembly delegation. Human members control their own candidacies and votes;
 * seated NPC members file and vote through bounded, deterministic decisions.
 * Floor Leaders set legislative priorities, while Whips issue voting
 * recommendations whose effect on NPC legislators is influence, never command.
 */
import { createHash } from "node:crypto";
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { billsCollection } from "@/lib/db/repositories/bills";
import { terenaAssemblyLeadershipElectionsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipElections";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import { terenaWhipRecommendationsCollection } from "@/lib/db/repositories/terenaWhipRecommendations";
import { terenaFloorLeaderPrioritiesCollection } from "@/lib/db/repositories/terenaFloorLeaderPriorities";
import { hasSuspendedTerenaDuties } from "../../actingDuties";
import { terenaOpeningId } from "../../openingIds";
import {
  TERENA_LEADERSHIP_CHALLENGE_MIN_TURNS,
  TERENA_LEADERSHIP_CHALLENGE_SHARE,
  TERENA_LEADERSHIP_MAX_QUORUM_EXTENSIONS,
  TERENA_LEADERSHIP_OFFICES,
  TERENA_LEADERSHIP_RUNOFF_TURNS,
  TERENA_LEADERSHIP_VOTING_TURNS,
  tallyTerenaLeadershipRound,
  terenaLeadershipElectionTiming,
  terenaLeadershipEligibility,
  terenaLeadershipPermissions,
  terenaPartyQualifiesForLeadership,
  type TerenaLeadershipDelegationMember,
  type TerenaLeadershipPermissions,
  type TerenaLeadershipTallyResult,
} from "./rules";
import type {
  TerenaLeadershipBallot,
  TerenaLeadershipCandidate,
  TerenaLeadershipElection,
  TerenaLeadershipElectionStatus,
  TerenaLeadershipOffice,
  TerenaLeadershipRound,
  TerenaLeadershipTerm,
  TerenaLeadershipTermEndReason,
  TerenaWhipRecommendation,
  TerenaWhipRecommendationChoice,
} from "./types";

const OFFICE_LABELS: Record<TerenaLeadershipOffice, string> = {
  floorLeader: "Floor Leader",
  whip: "Whip",
};

export function terenaLeadershipOfficeLabel(office: TerenaLeadershipOffice): string {
  return OFFICE_LABELS[office];
}

interface PartyDoc {
  sequentialId: number;
  name: string;
  color?: string;
  canonicalPartyId?: string | null;
}

export interface TerenaDelegationMember extends TerenaLeadershipDelegationMember {
  avatarUrl: string | null;
  sequentialId: number | null;
  partyColor: string;
  termCycle: number | null;
  politicalInfluence: number;
  favorability: number;
  policies: { economic: number; social: number } | null;
  loyalty: number;
  ambition: number;
  stubbornness: number;
  institutionalLoyalty: number;
  profileHref: string;
}

interface SeatedMandateRow {
  _id: ObjectId;
  nppId?: ObjectId | null;
  characterId?: ObjectId | null;
  characterName?: string;
  party?: string;
  seatsHeld?: number;
  constituencyId?: string | null;
  isNPP?: boolean;
  terenaAssemblyTerm?: { cycle?: number };
  terenaDutySuspension?: Parameters<typeof hasSuspendedTerenaDuties>[0]["terenaDutySuspension"];
  countryId?: string;
}

interface PersonRow {
  _id: ObjectId;
  name?: string;
  party?: string;
  avatarUrl?: string;
  sequentialId?: number;
  retiredAt?: Date | null;
  policies?: { economic?: number; social?: number } | null;
  personality?: { loyalty?: number; ambition?: number; stubbornness?: number } | null;
  politicalProfile?: { institutionalLoyalty?: number } | null;
  politicalInfluence?: number;
  favorability?: number;
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function profileHref(isNPP: boolean, sequentialId: number | null, id: ObjectId): string {
  if (sequentialId != null) {
    return isNPP ? `/politicians/npp/${sequentialId}` : `/character/${sequentialId}`;
  }
  return isNPP ? `/politicians/npp/${id.toHexString()}` : `/character/${id.toHexString()}`;
}

function stableRoll(key: string): number {
  const digest = createHash("sha256").update(key).digest();
  return digest.readUInt32BE(0) / 0x1_0000_0000;
}

export async function loadTerenaAssemblyDelegation(db: Db): Promise<{
  members: TerenaDelegationMember[];
  parties: PartyDoc[];
}> {
  const mandates = (await electedOfficialsCollection(db)
    .find({
      countryId: "TER",
      officeType: "terAssembly",
      seatsHeld: { $gt: 0 },
    })
    .toArray()) as SeatedMandateRow[];
  const nppIds = mandates.flatMap((row) => (row.nppId ? [row.nppId] : []));
  const characterIds = mandates.flatMap((row) =>
    !row.nppId && row.characterId ? [row.characterId] : []
  );
  const [npps, characters, parties] = await Promise.all([
    nppIds.length
      ? nppsCollection(db)
          .find(
            { _id: { $in: nppIds }, countryId: "TER" },
            {
              projection: {
                name: 1,
                party: 1,
                avatarUrl: 1,
                sequentialId: 1,
                retiredAt: 1,
                policies: 1,
                personality: 1,
                politicalProfile: 1,
                politicalInfluence: 1,
                favorability: 1,
              },
            }
          )
          .toArray()
      : Promise.resolve([]),
    characterIds.length
      ? charactersCollection(db)
          .find(
            { _id: { $in: characterIds }, countryId: "TER" },
            {
              projection: {
                name: 1,
                party: 1,
                avatarUrl: 1,
                sequentialId: 1,
                policies: 1,
                politicalInfluence: 1,
                favorability: 1,
              },
            }
          )
          .toArray()
      : Promise.resolve([]),
    politicalPartiesCollection(db)
      .find(
        { countryId: "TER" },
        { projection: { sequentialId: 1, name: 1, color: 1, canonicalPartyId: 1 } }
      )
      .toArray() as Promise<PartyDoc[]>,
  ]);
  const nppById = new Map((npps as PersonRow[]).map((row) => [row._id.toHexString(), row]));
  const characterById = new Map(
    (characters as PersonRow[]).map((row) => [row._id.toHexString(), row])
  );
  const partyBySeq = new Map(parties.map((party) => [String(party.sequentialId), party]));

  const members: TerenaDelegationMember[] = [];
  const seen = new Set<string>();
  for (const mandate of mandates) {
    const isNPP = Boolean(mandate.nppId) || mandate.isNPP === true;
    const personId = isNPP ? mandate.nppId : mandate.characterId;
    if (!personId) continue;
    const identity = `${isNPP ? "npp" : "player"}:${personId.toHexString()}`;
    if (seen.has(identity)) continue;
    const person = isNPP
      ? nppById.get(personId.toHexString())
      : characterById.get(personId.toHexString());
    if (!person) continue;
    seen.add(identity);
    const party = mandate.party ?? person.party ?? "independent";
    const partyDoc = partyBySeq.get(party);
    const economic = person.policies?.economic;
    const social = person.policies?.social;
    const policies =
      typeof economic === "number" && typeof social === "number" ? { economic, social } : null;
    members.push({
      identity,
      name: mandate.characterName ?? person.name ?? "Unknown member",
      party,
      partyName: partyDoc?.name ?? (party === "independent" ? "Independent" : `Party ${party}`),
      isNPP,
      nppId: isNPP ? personId.toHexString() : null,
      characterId: isNPP ? null : personId.toHexString(),
      memberOfficeId: mandate._id.toHexString(),
      constituencyId: mandate.constituencyId ?? null,
      seatsHeld: Math.max(1, finiteNumber(mandate.seatsHeld, 1)),
      suspended: hasSuspendedTerenaDuties(mandate),
      retired: isNPP ? person.retiredAt != null : false,
      avatarUrl: person.avatarUrl ?? null,
      sequentialId: person.sequentialId ?? null,
      partyColor: partyDoc?.color ?? "#607086",
      termCycle:
        typeof mandate.terenaAssemblyTerm?.cycle === "number"
          ? mandate.terenaAssemblyTerm.cycle
          : null,
      politicalInfluence: finiteNumber(person.politicalInfluence, 40),
      favorability: finiteNumber(person.favorability, 50),
      policies,
      loyalty: finiteNumber(person.personality?.loyalty, 50),
      ambition: finiteNumber(person.personality?.ambition, 50),
      stubbornness: finiteNumber(person.personality?.stubbornness, 40),
      institutionalLoyalty: finiteNumber(person.politicalProfile?.institutionalLoyalty, 50),
      profileHref: profileHref(isNPP, person.sequentialId ?? null, personId),
    });
  }
  return { members, parties };
}

export function representedTerenaParties(members: readonly TerenaDelegationMember[]): Array<{
  party: string;
  partyName: string;
  partyColor: string;
  seats: number;
  members: TerenaDelegationMember[];
}> {
  const map = new Map<
    string,
    {
      party: string;
      partyName: string;
      partyColor: string;
      seats: number;
      members: TerenaDelegationMember[];
    }
  >();
  for (const member of members) {
    if (!terenaPartyQualifiesForLeadership(member.party)) continue;
    const group = map.get(member.party) ?? {
      party: member.party,
      partyName: member.partyName,
      partyColor: member.partyColor,
      seats: 0,
      members: [],
    };
    group.seats += member.seatsHeld;
    group.members.push(member);
    map.set(member.party, group);
  }
  return [...map.values()].sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party));
}

export function currentTerenaAssemblyCycle(members: readonly TerenaDelegationMember[]): number {
  const cycles = members
    .map((member) => member.termCycle)
    .filter((value): value is number => typeof value === "number");
  return cycles.length > 0 ? Math.max(...cycles) : 0;
}

interface CanonicalClaim {
  nppId: string;
  partyCanonicalId: string;
  office: TerenaLeadershipOffice;
}

async function canonicalClaims(): Promise<CanonicalClaim[]> {
  const startingFigures = (await import("../../data/terena_starting_figures.json")).default;
  const figures = startingFigures.figures as readonly {
    id: string;
    roles?: readonly { type?: string; party_id?: string }[];
  }[];
  const claims: CanonicalClaim[] = [];
  for (const figure of figures) {
    for (const role of figure.roles ?? []) {
      if (role.type !== "floor_leader" && role.type !== "whip") continue;
      if (!role.party_id) continue;
      claims.push({
        nppId: terenaOpeningId("npp", figure.id).toHexString(),
        partyCanonicalId: role.party_id,
        office: role.type === "floor_leader" ? "floorLeader" : "whip",
      });
    }
  }
  return claims;
}

function candidateFromMember(
  member: TerenaDelegationMember,
  input: {
    nominatedBy: TerenaLeadershipCandidate["nominatedBy"];
    nominatedTurn: number;
  }
): TerenaLeadershipCandidate {
  return {
    _id: new ObjectId(),
    identity: member.identity,
    name: member.name,
    party: member.party,
    partyName: member.partyName,
    isNPP: member.isNPP,
    nppId: member.nppId ? new ObjectId(member.nppId) : null,
    characterId: member.characterId ? new ObjectId(member.characterId) : null,
    memberOfficeId: new ObjectId(member.memberOfficeId),
    constituencyId: member.constituencyId,
    avatarUrl: member.avatarUrl,
    sequentialId: member.sequentialId,
    nominatedBy: input.nominatedBy,
    nominatedTurn: input.nominatedTurn,
  };
}

async function openLeadershipElection(
  db: Db,
  input: {
    party: string;
    partyName: string;
    office: TerenaLeadershipOffice;
    cycle: number;
    reason: TerenaLeadershipElection["reason"];
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaLeadershipElection> {
  const timing = terenaLeadershipElectionTiming(input.currentTurn);
  const doc: TerenaLeadershipElection = {
    _id: new ObjectId(),
    countryId: "TER",
    party: input.party,
    partyName: input.partyName,
    office: input.office,
    cycle: input.cycle,
    reason: input.reason,
    status: "nominating",
    openedTurn: input.currentTurn,
    nominationEndsTurn: timing.nominationEndsTurn,
    votingEndsTurn: timing.votingEndsTurn,
    runoffEndsTurn: null,
    quorumExtensions: 0,
    candidates: [],
    ballots: {},
    rounds: [],
    winnerIdentity: null,
    winnerName: null,
    completedTurn: null,
    completedAt: null,
    cancelledReason: null,
    createdAt: input.now,
    updatedAt: input.now,
  };
  await terenaAssemblyLeadershipElectionsCollection(db).insertOne(doc);
  return doc;
}

function activeRoundOf(election: TerenaLeadershipElection): 1 | 2 {
  return (election.runoffEndsTurn ?? null) != null ? 2 : 1;
}

function roundEndOf(election: TerenaLeadershipElection, round: 1 | 2): number {
  return round === 2
    ? (election.runoffEndsTurn ?? election.votingEndsTurn)
    : election.votingEndsTurn;
}

function currentCandidateIds(election: TerenaLeadershipElection, round: 1 | 2): string[] {
  if (round === 2) {
    const last = election.rounds[election.rounds.length - 1];
    if (last?.runoffCandidateIds?.length) return last.runoffCandidateIds;
    const runoff = election.candidates
      .filter((row) => row._id)
      .slice(0, 2)
      .map((row) => row._id.toHexString());
    return runoff;
  }
  return election.candidates.map((row) => row._id.toHexString());
}

function memberScoreForCandidate(
  voter: TerenaDelegationMember,
  candidate: TerenaLeadershipCandidate,
  candidateMember: TerenaDelegationMember | undefined,
  incumbentIdentity: string | null,
  electionSeed: string
): number {
  let score =
    finiteNumber(candidateMember?.politicalInfluence, 40) * 0.25 +
    finiteNumber(candidateMember?.favorability, 50) * 0.12 +
    voter.loyalty * 0.06 +
    (candidate.identity === incumbentIdentity ? 18 : 0) +
    stableRoll(`${electionSeed}:${voter.identity}:${candidate.identity}`) * 6;
  if (voter.policies && candidateMember?.policies) {
    const distance = Math.min(
      10,
      Math.abs(voter.policies.economic - candidateMember.policies.economic) +
        Math.abs(voter.policies.social - candidateMember.policies.social)
    );
    score += (10 - distance) * 1.4;
  }
  return score;
}

function chooseNpcBallotCandidate(
  election: TerenaLeadershipElection,
  voter: TerenaDelegationMember,
  candidateIds: readonly string[],
  byIdentity: Map<string, TerenaDelegationMember>,
  incumbentIdentity: string | null
): string | null {
  const candidates = election.candidates.filter((row) =>
    candidateIds.includes(row._id.toHexString())
  );
  if (candidates.length === 0) return null;
  const ranked = candidates
    .map((candidate) => ({
      candidate,
      score: memberScoreForCandidate(
        voter,
        candidate,
        byIdentity.get(candidate.identity),
        incumbentIdentity,
        election._id.toHexString()
      ),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.candidate._id.toHexString().localeCompare(b.candidate._id.toHexString())
    );
  return ranked[0]?.candidate._id.toHexString() ?? null;
}

async function completeElection(
  db: Db,
  input: {
    election: TerenaLeadershipElection;
    round: TerenaLeadershipRound;
    winner: TerenaLeadershipCandidate;
    now: Date;
    currentTurn: number;
  }
): Promise<void> {
  const { election, round, winner } = input;
  const rounds: TerenaLeadershipRound[] = [...election.rounds, round];
  await terenaAssemblyLeadershipElectionsCollection(db).updateOne(
    { _id: election._id, countryId: "TER", status: "voting" },
    {
      $set: {
        status: "completed",
        rounds,
        winnerIdentity: winner.identity,
        winnerName: winner.name,
        completedTurn: input.currentTurn,
        completedAt: input.now,
        ballots: election.ballots,
        updatedAt: input.now,
      },
    }
  );
  await terenaAssemblyLeadershipTermsCollection(db).updateMany(
    { countryId: "TER", party: election.party, office: election.office, endedTurn: null },
    {
      $set: {
        endedTurn: input.currentTurn,
        endedReason: "replaced" satisfies TerenaLeadershipTermEndReason,
        updatedAt: input.now,
      },
    }
  );
  const term: TerenaLeadershipTerm = {
    _id: new ObjectId(),
    countryId: "TER",
    party: election.party,
    partyName: election.partyName,
    office: election.office,
    holderIdentity: winner.identity,
    holderName: winner.name,
    isNPP: winner.isNPP,
    nppId: winner.nppId,
    characterId: winner.characterId,
    memberOfficeId: winner.memberOfficeId,
    cycle: election.cycle,
    electedTurn: input.currentTurn,
    endedTurn: null,
    endedReason: null,
    source: "election",
    electionId: election._id,
    createdAt: input.now,
    updatedAt: input.now,
  };
  await terenaAssemblyLeadershipTermsCollection(db).insertOne(term);
}

async function cancelElection(
  db: Db,
  election: TerenaLeadershipElection,
  reason: string,
  now: Date,
  currentTurn: number,
  rounds?: TerenaLeadershipRound[]
): Promise<void> {
  await terenaAssemblyLeadershipElectionsCollection(db).updateOne(
    { _id: election._id, countryId: "TER", status: { $in: ["nominating", "voting"] } },
    {
      $set: {
        status: "cancelled",
        cancelledReason: reason,
        completedTurn: currentTurn,
        completedAt: now,
        ...(rounds ? { rounds } : {}),
        updatedAt: now,
      },
    }
  );
}

export interface TerenaLeadershipLifecycleResult {
  termsClosed: number;
  canonicalTermsCreated: number;
  electionsOpened: number;
  npcNominations: number;
  npcBallots: number;
  roundsTallied: number;
  runoffsOpened: number;
  electionsCompleted: number;
  electionsCancelled: number;
  termsCreated: number;
}

export async function processTerenaAssemblyLeadershipLifecycle(
  db: Db,
  input: { now: Date; currentTurn: number }
): Promise<TerenaLeadershipLifecycleResult> {
  const result: TerenaLeadershipLifecycleResult = {
    termsClosed: 0,
    canonicalTermsCreated: 0,
    electionsOpened: 0,
    npcNominations: 0,
    npcBallots: 0,
    roundsTallied: 0,
    runoffsOpened: 0,
    electionsCompleted: 0,
    electionsCancelled: 0,
    termsCreated: 0,
  };
  if (
    !Number.isFinite(input.now.getTime()) ||
    !Number.isSafeInteger(input.currentTurn) ||
    input.currentTurn < 1
  ) {
    return result;
  }
  const { members } = await loadTerenaAssemblyDelegation(db);
  const memberByIdentity = new Map(members.map((member) => [member.identity, member]));
  const parties = representedTerenaParties(members);
  const partyByKey = new Map(parties.map((party) => [party.party, party]));
  const assemblyCycle = currentTerenaAssemblyCycle(members);
  const termCycle = assemblyCycle > 0 ? assemblyCycle : input.currentTurn;

  // Close terms whose holder left the eligible delegation, in one batch.
  const activeTerms = await terenaAssemblyLeadershipTermsCollection(db)
    .find({ countryId: "TER", endedTurn: null })
    .toArray();
  const activeTermByKey = new Map<string, TerenaLeadershipTerm>();
  const termCloseOps: AnyBulkWriteOperation<TerenaLeadershipTerm>[] = [];
  for (const term of activeTerms) {
    const member = memberByIdentity.get(term.holderIdentity);
    const eligibility = terenaLeadershipEligibility({ member, party: term.party });
    if (!eligibility.eligible) {
      const reason: TerenaLeadershipTermEndReason = !member
        ? "lost_mandate"
        : member.party !== term.party
          ? "party_changed"
          : "lost_mandate";
      termCloseOps.push({
        updateOne: {
          filter: { _id: term._id, endedTurn: null },
          update: {
            $set: { endedTurn: input.currentTurn, endedReason: reason, updatedAt: input.now },
          },
        },
      });
      continue;
    }
    activeTermByKey.set(`${term.party}:${term.office}`, term);
  }
  if (termCloseOps.length > 0) {
    const closedTerms = await terenaAssemblyLeadershipTermsCollection(db).bulkWrite(termCloseOps);
    result.termsClosed += closedTerms.modifiedCount;
  }

  // Cancel active elections for parties that no longer have a seated delegation.
  const activeElections = await terenaAssemblyLeadershipElectionsCollection(db)
    .find({ countryId: "TER", status: { $in: ["nominating", "voting"] } })
    .toArray();
  for (const election of activeElections) {
    if (!partyByKey.has(election.party)) {
      await cancelElection(db, election, "no-delegation", input.now, input.currentTurn);
      result.electionsCancelled += 1;
    }
  }

  // Make sure every represented party has a term or a live contest for each office.
  const liveElections = activeElections.filter((election) => partyByKey.has(election.party));
  const electionByKey = new Map<string, TerenaLeadershipElection>();
  for (const election of liveElections) {
    electionByKey.set(`${election.party}:${election.office}`, election);
  }
  const claims = await canonicalClaims();
  const partyDocs = (await politicalPartiesCollection(db)
    .find({ countryId: "TER" }, { projection: { sequentialId: 1, canonicalPartyId: 1 } })
    .toArray()) as Array<{ sequentialId: number; canonicalPartyId?: string | null }>;
  const canonicalBySequential = new Map(
    partyDocs.map((row) => [String(row.sequentialId), row.canonicalPartyId ?? null])
  );
  const termCounts = new Map<string, number>();
  const termCountRows = await terenaAssemblyLeadershipTermsCollection(db)
    .aggregate<{ _id: { party: string; office: string }; n: number }>([
      { $match: { countryId: "TER" } },
      { $group: { _id: { party: "$party", office: "$office" }, n: { $sum: 1 } } },
    ])
    .toArray();
  for (const row of termCountRows) termCounts.set(`${row._id.party}:${row._id.office}`, row.n);
  const canonicalTerms: TerenaLeadershipTerm[] = [];
  for (const party of parties) {
    for (const office of TERENA_LEADERSHIP_OFFICES) {
      const key = `${party.party}:${office}`;
      const activeTerm = activeTermByKey.get(key);
      let election = electionByKey.get(key);
      const termHistoryCount = termCounts.get(key) ?? 0;
      if (!activeTerm && termHistoryCount === 0) {
        const canonicalPartyId = canonicalBySequential.get(party.party) ?? null;
        const claim = canonicalPartyId
          ? claims.find((row) => row.office === office && row.partyCanonicalId === canonicalPartyId)
          : undefined;
        const canonicalMember = claim ? memberByIdentity.get(`npp:${claim.nppId}`) : undefined;
        if (
          canonicalMember &&
          canonicalMember.party === party.party &&
          terenaLeadershipEligibility({ member: canonicalMember, party: party.party }).eligible
        ) {
          const term: TerenaLeadershipTerm = {
            _id: new ObjectId(),
            countryId: "TER",
            party: party.party,
            partyName: party.partyName,
            office,
            holderIdentity: canonicalMember.identity,
            holderName: canonicalMember.name,
            isNPP: canonicalMember.isNPP,
            nppId: canonicalMember.nppId ? new ObjectId(canonicalMember.nppId) : null,
            characterId: canonicalMember.characterId
              ? new ObjectId(canonicalMember.characterId)
              : null,
            memberOfficeId: new ObjectId(canonicalMember.memberOfficeId),
            cycle: termCycle,
            electedTurn: input.currentTurn,
            endedTurn: null,
            endedReason: null,
            source: "canonical_opening",
            electionId: null,
            createdAt: input.now,
            updatedAt: input.now,
          };
          canonicalTerms.push(term);
          activeTermByKey.set(key, term);
          result.canonicalTermsCreated += 1;
          result.termsCreated += 1;
          continue;
        }
      }
      if (election) continue;
      const needsRegularElection = Boolean(
        activeTerm && assemblyCycle > 0 && activeTerm.cycle < assemblyCycle
      );
      if (activeTerm && !needsRegularElection) continue;
      const reason: TerenaLeadershipElection["reason"] = activeTerm ? "new_term" : "vacancy";
      election = await openLeadershipElection(db, {
        party: party.party,
        partyName: party.partyName,
        office,
        cycle: termCycle,
        reason,
        now: input.now,
        currentTurn: input.currentTurn,
      });
      electionByKey.set(key, election);
      result.electionsOpened += 1;
    }
  }
  if (canonicalTerms.length > 0) {
    await terenaAssemblyLeadershipTermsCollection(db).insertMany(canonicalTerms);
  }

  // Nominating contests: autonomous NPC nominations, eligibility cleanup and opening of voting.
  const nominatingOps: AnyBulkWriteOperation<TerenaLeadershipElection>[] = [];
  for (const [key, initial] of [...electionByKey.entries()]) {
    if (initial.status !== "nominating") continue;
    const party = partyByKey.get(initial.party);
    if (!party) continue;
    const election = initial;
    const partyMembers = members.filter((member) => member.party === election.party);
    const partyByMemberIdentity = new Map(partyMembers.map((member) => [member.identity, member]));
    const activeTerm = activeTermByKey.get(key) ?? null;
    const eligibleMembers = partyMembers.filter(
      (member) => terenaLeadershipEligibility({ member, party: election.party }).eligible
    );
    const npcMembers = eligibleMembers
      .filter((member) => member.isNPP)
      .map((member) => ({
        member,
        score:
          (activeTerm?.holderIdentity === member.identity ? 20 : 0) +
          member.politicalInfluence * 0.25 +
          member.favorability * 0.12 +
          member.institutionalLoyalty * 80 * 0.002 +
          member.ambition * 0.15 +
          member.loyalty * 0.08 +
          stableRoll(`${election._id.toHexString()}:nom:${member.identity}`) * 5,
      }))
      .sort((a, b) => b.score - a.score || a.member.identity.localeCompare(b.member.identity));
    const nominated = new Set(election.candidates.map((candidate) => candidate.identity));
    const npcCandidateCount = election.candidates.filter((candidate) => candidate.isNPP).length;
    const targetNpcCandidates = 2;
    let added = 0;
    for (const entry of npcMembers) {
      if (npcCandidateCount + added >= targetNpcCandidates) break;
      if (nominated.has(entry.member.identity)) continue;
      const candidate = candidateFromMember(entry.member, {
        nominatedBy: "npc_delegation",
        nominatedTurn: input.currentTurn,
      });
      election.candidates.push(candidate);
      nominated.add(entry.member.identity);
      added += 1;
      result.npcNominations += 1;
    }
    let candidatesChanged = added > 0;
    const eligibleCandidates = election.candidates.filter((candidate) =>
      partyByMemberIdentity.has(candidate.identity)
    );
    if (eligibleCandidates.length !== election.candidates.length) {
      election.candidates = eligibleCandidates;
      candidatesChanged = true;
    }
    if (input.currentTurn >= election.nominationEndsTurn) {
      if (election.candidates.length === 0) {
        await cancelElection(db, election, "no-candidates", input.now, input.currentTurn);
        result.electionsCancelled += 1;
        electionByKey.delete(key);
        continue;
      }
      election.status = "voting";
      election.votingEndsTurn = Math.max(
        election.votingEndsTurn,
        input.currentTurn + TERENA_LEADERSHIP_VOTING_TURNS
      );
      election.updatedAt = input.now;
      nominatingOps.push({
        updateOne: {
          filter: { _id: election._id, countryId: "TER", status: "nominating" },
          update: {
            $set: {
              status: "voting",
              votingEndsTurn: election.votingEndsTurn,
              candidates: election.candidates,
              updatedAt: input.now,
            },
          },
        },
      });
      electionByKey.set(key, election);
    } else if (candidatesChanged) {
      election.updatedAt = input.now;
      nominatingOps.push({
        updateOne: {
          filter: { _id: election._id, countryId: "TER", status: "nominating" },
          update: { $set: { candidates: election.candidates, updatedAt: input.now } },
        },
      });
    }
  }
  if (nominatingOps.length > 0) {
    await terenaAssemblyLeadershipElectionsCollection(db).bulkWrite(nominatingOps);
  }

  // Voting contests: tally due rounds, open runoffs, extend quorum, or cast NPC ballots.
  const votingOps: AnyBulkWriteOperation<TerenaLeadershipElection>[] = [];
  for (const [key, election] of [...electionByKey.entries()]) {
    if (election.status !== "voting") continue;
    const party = partyByKey.get(election.party);
    if (!party) continue;
    const partyMembers = members.filter((member) => member.party === election.party);
    const partyByMemberIdentity = new Map(partyMembers.map((member) => [member.identity, member]));
    const activeTerm = activeTermByKey.get(key) ?? null;
    const eligibleMembers = partyMembers.filter(
      (member) => terenaLeadershipEligibility({ member, party: election.party }).eligible
    );
    const eligibleIdentities = eligibleMembers.map((member) => member.identity);
    const round = activeRoundOf(election);
    const roundEnd = roundEndOf(election, round);
    const candidateIds = currentCandidateIds(election, round).filter((id) => {
      const candidate = election.candidates.find((row) => row._id.toHexString() === id);
      return candidate ? partyByMemberIdentity.has(candidate.identity) : false;
    });
    if (candidateIds.length === 0) {
      await cancelElection(db, election, "no-candidates", input.now, input.currentTurn);
      result.electionsCancelled += 1;
      continue;
    }
    if (input.currentTurn >= roundEnd) {
      const tally: TerenaLeadershipTallyResult = tallyTerenaLeadershipRound({
        round,
        candidateIds,
        ballots: election.ballots,
        eligibleVoterIdentities: eligibleIdentities,
        totalDelegationSeats: party.seats,
        endedTurn: input.currentTurn,
      });
      result.roundsTallied += 1;
      if (tally.outcome === "no-quorum") {
        if (election.quorumExtensions < TERENA_LEADERSHIP_MAX_QUORUM_EXTENSIONS) {
          const nextExtensions = election.quorumExtensions + 1;
          const extendedEnd = input.currentTurn + TERENA_LEADERSHIP_VOTING_TURNS;
          if (round === 2) election.runoffEndsTurn = extendedEnd;
          else election.votingEndsTurn = extendedEnd;
          election.quorumExtensions = nextExtensions;
          election.updatedAt = input.now;
          votingOps.push({
            updateOne: {
              filter: { _id: election._id, countryId: "TER", status: "voting" },
              update: {
                $set: {
                  quorumExtensions: nextExtensions,
                  ...(round === 2
                    ? { runoffEndsTurn: extendedEnd }
                    : { votingEndsTurn: extendedEnd }),
                  updatedAt: input.now,
                },
              },
            },
          });
        } else {
          const finalRound: TerenaLeadershipRound = { ...tally, outcome: "no-quorum" };
          const rounds = [...election.rounds, finalRound];
          election.rounds = rounds;
          await cancelElection(db, election, "no-quorum", input.now, input.currentTurn, rounds);
          result.electionsCancelled += 1;
        }
        continue;
      }
      if (tally.outcome === "runoff" && tally.runoffCandidateIds?.length) {
        const roundRecord: TerenaLeadershipRound = {
          ...tally,
          runoffCandidateIds: tally.runoffCandidateIds,
        };
        const runoffEndsTurn = input.currentTurn + TERENA_LEADERSHIP_RUNOFF_TURNS;
        const runoffCandidates = election.candidates.filter((candidate) =>
          tally.runoffCandidateIds!.includes(candidate._id.toHexString())
        );
        election.rounds = [roundRecord];
        election.candidates = runoffCandidates;
        election.ballots = {};
        election.runoffEndsTurn = runoffEndsTurn;
        election.updatedAt = input.now;
        votingOps.push({
          updateOne: {
            filter: { _id: election._id, countryId: "TER", status: "voting" },
            update: {
              $set: {
                rounds: [roundRecord],
                candidates: runoffCandidates,
                ballots: {},
                runoffEndsTurn,
                updatedAt: input.now,
              },
            },
          },
        });
        result.runoffsOpened += 1;
        continue;
      }
      if (tally.outcome === "elected" && tally.winnerCandidateId) {
        const winner = election.candidates.find(
          (candidate) => candidate._id.toHexString() === tally.winnerCandidateId
        );
        if (!winner) continue;
        const roundRecord: TerenaLeadershipRound = { ...tally };
        await completeElection(db, {
          election,
          round: roundRecord,
          winner,
          now: input.now,
          currentTurn: input.currentTurn,
        });
        result.electionsCompleted += 1;
        result.termsCreated += 1;
      }
      continue;
    }

    // Autonomous NPC ballots during an open voting window, in one update per contest.
    const ballots = { ...election.ballots };
    const ballotFields: Record<string, TerenaLeadershipBallot> = {};
    let addedBallots = 0;
    for (const member of eligibleMembers) {
      if (!member.isNPP) continue;
      const voterKey = member.identity;
      if (ballots[voterKey]) continue;
      const choice = chooseNpcBallotCandidate(
        election,
        member,
        candidateIds,
        partyByMemberIdentity,
        activeTerm?.holderIdentity ?? null
      );
      if (!choice) continue;
      const ballot: TerenaLeadershipBallot = {
        candidateId: choice,
        castTurn: input.currentTurn,
        castAt: input.now,
        source: "npc",
      };
      ballots[voterKey] = ballot;
      ballotFields[`ballots.${voterKey}`] = ballot;
      addedBallots += 1;
    }
    if (addedBallots > 0) {
      result.npcBallots += addedBallots;
      election.ballots = ballots;
      election.updatedAt = input.now;
      votingOps.push({
        updateOne: {
          filter: { _id: election._id, countryId: "TER", status: "voting" },
          update: { $set: { ...ballotFields, updatedAt: input.now } },
        },
      });
    }
  }
  if (votingOps.length > 0) {
    await terenaAssemblyLeadershipElectionsCollection(db).bulkWrite(votingOps);
  }

  return result;
}

export interface LeadershipCommandResult {
  status: number;
  body: Record<string, unknown>;
}

async function loadMemberForCharacter(db: Db, characterId: ObjectId) {
  const { members } = await loadTerenaAssemblyDelegation(db);
  return members.find((member) => member.characterId === characterId.toHexString()) ?? null;
}

export async function nominateForTerenaAssemblyLeadership(
  db: Db,
  input: {
    characterId: ObjectId;
    office: TerenaLeadershipOffice;
    now: Date;
    currentTurn: number;
  }
): Promise<LeadershipCommandResult> {
  const member = await loadMemberForCharacter(db, input.characterId);
  if (!member) {
    return {
      status: 403,
      body: { error: "Only a seated Assembly member may stand for party leadership." },
    };
  }
  const eligibility = terenaLeadershipEligibility({ member, party: member.party });
  if (!eligibility.eligible) {
    return { status: 403, body: { error: eligibility.reason ?? "You are not eligible." } };
  }
  const election = await terenaAssemblyLeadershipElectionsCollection(db).findOne({
    countryId: "TER",
    party: member.party,
    office: input.office,
    status: "nominating",
  });
  if (!election) {
    return { status: 409, body: { error: "No nomination window is open for that office." } };
  }
  if (input.currentTurn >= election.nominationEndsTurn) {
    return { status: 409, body: { error: "The nomination window has closed." } };
  }
  if (election.candidates.some((candidate) => candidate.identity === member.identity)) {
    return { status: 409, body: { error: "You are already standing for this office." } };
  }
  const candidate = candidateFromMember(member, {
    nominatedBy: "self",
    nominatedTurn: input.currentTurn,
  });
  const updated = await terenaAssemblyLeadershipElectionsCollection(db).updateOne(
    {
      _id: election._id,
      countryId: "TER",
      status: "nominating",
      "candidates.identity": { $ne: member.identity },
    } as never,
    {
      $push: { candidates: candidate },
      $set: { updatedAt: input.now },
    } as never
  );
  if (updated.modifiedCount === 0) {
    return { status: 409, body: { error: "The contest changed. Please refresh and try again." } };
  }
  return {
    status: 200,
    body: {
      message: `You are standing for ${terenaLeadershipOfficeLabel(input.office)}.`,
      candidateId: candidate._id.toHexString(),
      electionId: election._id.toHexString(),
    },
  };
}

export async function withdrawTerenaAssemblyLeadershipCandidacy(
  db: Db,
  input: {
    characterId: ObjectId;
    office: TerenaLeadershipOffice;
    now: Date;
    currentTurn: number;
  }
): Promise<LeadershipCommandResult> {
  const member = await loadMemberForCharacter(db, input.characterId);
  if (!member) {
    return {
      status: 403,
      body: { error: "Only a seated Assembly member may withdraw a candidacy." },
    };
  }
  const election = await terenaAssemblyLeadershipElectionsCollection(db).findOne({
    countryId: "TER",
    party: member.party,
    office: input.office,
    status: "nominating",
  });
  if (!election) {
    return { status: 409, body: { error: "There is no open candidacy to withdraw." } };
  }
  if (input.currentTurn >= election.nominationEndsTurn) {
    return {
      status: 409,
      body: { error: "Candidacies can only be withdrawn during the nomination window." },
    };
  }
  const candidate = election.candidates.find((row) => row.identity === member.identity);
  if (!candidate) {
    return { status: 409, body: { error: "You have no candidacy in that contest." } };
  }
  await terenaAssemblyLeadershipElectionsCollection(db).updateOne(
    { _id: election._id, countryId: "TER", status: "nominating" },
    {
      $pull: { candidates: { identity: member.identity } },
      $set: { updatedAt: input.now },
    } as never
  );
  return { status: 200, body: { message: "Your candidacy was withdrawn." } };
}

export async function castTerenaAssemblyLeadershipBallot(
  db: Db,
  input: {
    characterId: ObjectId;
    electionId: ObjectId;
    candidateId: ObjectId;
    now: Date;
    currentTurn: number;
  }
): Promise<LeadershipCommandResult> {
  const member = await loadMemberForCharacter(db, input.characterId);
  if (!member) {
    return {
      status: 403,
      body: { error: "Only a seated Assembly member may vote in party leadership elections." },
    };
  }
  const election = await terenaAssemblyLeadershipElectionsCollection(db).findOne({
    _id: input.electionId,
    countryId: "TER",
  });
  if (!election || election.status !== "voting") {
    return { status: 409, body: { error: "That leadership election is not open for voting." } };
  }
  if (member.party !== election.party) {
    return {
      status: 403,
      body: { error: "Only members of that party's seated delegation may vote." },
    };
  }
  const eligibility = terenaLeadershipEligibility({ member, party: election.party });
  if (!eligibility.eligible) {
    return { status: 403, body: { error: eligibility.reason ?? "You are not eligible to vote." } };
  }
  const round = activeRoundOf(election);
  if (input.currentTurn >= roundEndOf(election, round)) {
    return { status: 409, body: { error: "The leadership ballot has closed." } };
  }
  const candidateId = input.candidateId.toHexString();
  const activeCandidateIds = currentCandidateIds(election, round);
  if (!activeCandidateIds.includes(candidateId)) {
    return { status: 409, body: { error: "That candidate is not on the current ballot." } };
  }
  if (election.ballots[member.identity]) {
    if (election.ballots[member.identity]!.candidateId === candidateId) {
      return { status: 200, body: { message: "Your ballot is already recorded." } };
    }
    return { status: 409, body: { error: "You have already voted in this round." } };
  }
  const ballot: TerenaLeadershipBallot = {
    candidateId,
    castTurn: input.currentTurn,
    castAt: input.now,
    source: "human",
  };
  const updated = await terenaAssemblyLeadershipElectionsCollection(db).updateOne(
    {
      _id: election._id,
      countryId: "TER",
      status: "voting",
      [`ballots.${member.identity}`]: { $exists: false },
    } as never,
    { $set: { [`ballots.${member.identity}`]: ballot, updatedAt: input.now } }
  );
  if (updated.modifiedCount === 0) {
    return { status: 409, body: { error: "Your ballot could not be recorded. Please refresh." } };
  }
  return { status: 200, body: { message: "Your ballot was recorded." } };
}

/**
 * Open a midterm leadership challenge when the incumbent has served the
 * standing minimum and no contest is already underway. Challenges are opened
 * through the ordinary election path and decided by the seated delegation.
 */
export async function openTerenaLeadershipChallenge(
  db: Db,
  input: {
    challengerCharacterId: ObjectId;
    office: TerenaLeadershipOffice;
    now: Date;
    currentTurn: number;
  }
): Promise<LeadershipCommandResult> {
  const challenger = await loadMemberForCharacter(db, input.challengerCharacterId);
  if (!challenger) {
    return {
      status: 403,
      body: { error: "Only a seated Assembly member may challenge a party leader." },
    };
  }
  const eligibility = terenaLeadershipEligibility({ member: challenger, party: challenger.party });
  if (!eligibility.eligible) {
    return {
      status: 403,
      body: { error: eligibility.reason ?? "You are not eligible to challenge." },
    };
  }
  const { members } = await loadTerenaAssemblyDelegation(db);
  const partySeats = members
    .filter((member) => member.party === challenger.party)
    .reduce((sum, member) => sum + member.seatsHeld, 0);
  const term = await terenaAssemblyLeadershipTermsCollection(db).findOne({
    countryId: "TER",
    party: challenger.party,
    office: input.office,
    endedTurn: null,
  });
  if (!term) {
    return { status: 409, body: { error: "That party has no sitting leader to challenge." } };
  }
  if (input.currentTurn - term.electedTurn < TERENA_LEADERSHIP_CHALLENGE_MIN_TURNS) {
    return {
      status: 409,
      body: {
        error: `A challenge may be filed after ${TERENA_LEADERSHIP_CHALLENGE_MIN_TURNS} turns in office.`,
      },
    };
  }
  if (term.holderIdentity === challenger.identity) {
    return { status: 409, body: { error: "The incumbent cannot challenge themselves." } };
  }
  const existing = await terenaAssemblyLeadershipElectionsCollection(db).findOne({
    countryId: "TER",
    party: challenger.party,
    office: input.office,
    status: { $in: ["nominating", "voting"] },
  });
  if (existing) {
    return {
      status: 409,
      body: { error: "A leadership election is already underway for that office." },
    };
  }
  const minimumSupporters = Math.max(1, Math.ceil(partySeats * TERENA_LEADERSHIP_CHALLENGE_SHARE));
  if (minimumSupporters > partySeats) {
    return { status: 409, body: { error: "Not enough seated members to support a challenge." } };
  }
  const member = challenger;
  const assemblyCycle = currentTerenaAssemblyCycle(members);
  const election = await openLeadershipElection(db, {
    party: member.party,
    partyName: member.partyName,
    office: input.office,
    cycle: assemblyCycle > 0 ? assemblyCycle : input.currentTurn,
    reason: "challenge",
    now: input.now,
    currentTurn: input.currentTurn,
  });
  const candidate = candidateFromMember(member, {
    nominatedBy: "self",
    nominatedTurn: input.currentTurn,
  });
  await terenaAssemblyLeadershipElectionsCollection(db).updateOne(
    { _id: election._id, countryId: "TER", status: "nominating" },
    { $push: { candidates: candidate }, $set: { updatedAt: input.now } } as never
  );
  return {
    status: 200,
    body: {
      message: `Your challenge for ${terenaLeadershipOfficeLabel(input.office)} is open for nominations.`,
      electionId: election._id.toHexString(),
    },
  };
}

async function requireActiveLeader(
  db: Db,
  input: { characterId: ObjectId; office: TerenaLeadershipOffice; party: string }
): Promise<
  { member: TerenaDelegationMember; term: TerenaLeadershipTerm } | LeadershipCommandResult
> {
  const member = await loadMemberForCharacter(db, input.characterId);
  if (!member) {
    return {
      status: 403,
      body: { error: "Only a seated Assembly member may act for a party delegation." },
    };
  }
  if (member.party !== input.party) {
    return {
      status: 403,
      body: { error: "You do not belong to that party's Assembly delegation." },
    };
  }
  const term = await terenaAssemblyLeadershipTermsCollection(db).findOne({
    countryId: "TER",
    party: input.party,
    office: input.office,
    endedTurn: null,
  });
  if (!term || term.holderIdentity !== member.identity) {
    return {
      status: 403,
      body: { error: `Only the sitting ${terenaLeadershipOfficeLabel(input.office)} may do that.` },
    };
  }
  return { member, term };
}

export async function issueTerenaWhipRecommendation(
  db: Db,
  input: {
    characterId: ObjectId;
    party: string;
    billId: ObjectId;
    recommendation: TerenaWhipRecommendationChoice;
    note?: string | null;
    now: Date;
    currentTurn: number;
  }
): Promise<LeadershipCommandResult> {
  const authorized = await requireActiveLeader(db, {
    characterId: input.characterId,
    office: "whip",
    party: input.party,
  });
  if ("status" in authorized) return authorized;
  const bill = await billsCollection(db).findOne(
    { _id: input.billId, countryId: "TER" },
    { projection: { _id: 1 } }
  );
  if (!bill) return { status: 404, body: { error: "That bill was not found." } };
  await terenaWhipRecommendationsCollection(db).updateMany(
    { countryId: "TER", party: input.party, billId: input.billId, active: true },
    { $set: { active: false, supersededAt: input.now } }
  );
  const recommendation: TerenaWhipRecommendation = {
    _id: new ObjectId(),
    countryId: "TER",
    party: input.party,
    billId: input.billId,
    issuedByIdentity: authorized.member.identity,
    issuedByName: authorized.member.name,
    recommendation: input.recommendation,
    note: input.note ?? null,
    issuedTurn: input.currentTurn,
    issuedAt: input.now,
    active: true,
    supersededAt: null,
  };
  await terenaWhipRecommendationsCollection(db).insertOne(recommendation);
  return {
    status: 200,
    body: {
      message: `The ${authorized.member.partyName} whip recommendation was issued.`,
      recommendationId: recommendation._id.toHexString(),
    },
  };
}

export async function loadTerenaWhipRecommendation(
  db: Db,
  billId: ObjectId,
  party: string
): Promise<TerenaWhipRecommendation | null> {
  return terenaWhipRecommendationsCollection(db).findOne({
    countryId: "TER",
    billId,
    party,
    active: true,
  });
}

export async function setTerenaFloorLeaderPriority(
  db: Db,
  input: {
    characterId: ObjectId;
    party: string;
    billId: ObjectId;
    priority: "priority" | "oppose";
    note?: string | null;
    now: Date;
    currentTurn: number;
  }
): Promise<LeadershipCommandResult> {
  const authorized = await requireActiveLeader(db, {
    characterId: input.characterId,
    office: "floorLeader",
    party: input.party,
  });
  if ("status" in authorized) return authorized;
  const bill = await billsCollection(db).findOne(
    { _id: input.billId, countryId: "TER" },
    { projection: { _id: 1 } }
  );
  if (!bill) return { status: 404, body: { error: "That bill was not found." } };
  await terenaFloorLeaderPrioritiesCollection(db).updateMany(
    { countryId: "TER", party: input.party, billId: input.billId, active: true },
    { $set: { active: false, supersededAt: input.now } }
  );
  const priority = {
    _id: new ObjectId(),
    countryId: "TER" as const,
    party: input.party,
    billId: input.billId,
    priority: input.priority,
    note: input.note ?? null,
    issuedByIdentity: authorized.member.identity,
    issuedByName: authorized.member.name,
    issuedTurn: input.currentTurn,
    issuedAt: input.now,
    active: true,
    supersededAt: null,
  };
  await terenaFloorLeaderPrioritiesCollection(db).insertOne(priority);
  return {
    status: 200,
    body: {
      message: `The ${authorized.member.partyName} Floor Leader priority was recorded.`,
      priorityId: priority._id.toHexString(),
    },
  };
}

export interface TerenaLeadershipReadModel {
  currentTurn: number;
  parties: Array<{
    party: string;
    partyName: string;
    partyColor: string;
    seats: number;
    floorLeader: LeaderView | null;
    whip: LeaderView | null;
    permissions: Record<TerenaLeadershipOffice, TerenaLeadershipPermissions>;
    contests: ContestView[];
  }>;
  recentElections: ContestView[];
  history: TermView[];
  viewer: {
    identity: string | null;
    party: string | null;
    seated: boolean;
    canNominate: Array<{ electionId: string; office: TerenaLeadershipOffice }>;
  };
}

export interface LeaderView {
  office: TerenaLeadershipOffice;
  officeLabel: string;
  identity: string;
  name: string;
  isNPP: boolean;
  party: string;
  partyName: string;
  partyColor: string;
  avatarUrl: string | null;
  sequentialId: number | null;
  profileHref: string;
  electedTurn: number;
  termCycle: number;
  source: TerenaLeadershipTerm["source"];
  termId: string;
}

export interface ContestCandidateView {
  id: string;
  identity: string;
  name: string;
  isNPP: boolean;
  avatarUrl: string | null;
  sequentialId: number | null;
  profileHref: string;
  nominatedBy: TerenaLeadershipCandidate["nominatedBy"];
  votes: number;
  isViewer: boolean;
}

export interface ContestView {
  electionId: string;
  party: string;
  partyName: string;
  partyColor: string;
  office: TerenaLeadershipOffice;
  officeLabel: string;
  reason: TerenaLeadershipElection["reason"];
  status: TerenaLeadershipElectionStatus;
  cycle: number;
  openedTurn: number;
  nominationEndsTurn: number;
  votingEndsTurn: number;
  round: 1 | 2;
  roundEndsTurn: number;
  candidates: ContestCandidateView[];
  ballotsCast: number;
  quorum: number;
  delegationSeats: number;
  winnerIdentity: string | null;
  winnerName: string | null;
  completedTurn: number | null;
  viewerHasVoted: boolean;
  viewerBallotCandidateId: string | null;
}

export interface TermView {
  termId: string;
  party: string;
  partyName: string;
  office: TerenaLeadershipOffice;
  officeLabel: string;
  holderIdentity: string;
  holderName: string;
  isNPP: boolean;
  profileHref: string | null;
  electedTurn: number;
  endedTurn: number | null;
  endedReason: TerenaLeadershipTermEndReason | null;
  termCycle: number;
  source: TerenaLeadershipTerm["source"];
}

function termHolderView(
  term: TerenaLeadershipTerm,
  member: TerenaDelegationMember | undefined
): LeaderView {
  const partyColor = member?.partyColor ?? "#607086";
  const personId = term.nppId ?? term.characterId ?? new ObjectId("000000000000000000000000");
  return {
    office: term.office,
    officeLabel: terenaLeadershipOfficeLabel(term.office),
    identity: term.holderIdentity,
    name: term.holderName,
    isNPP: term.isNPP,
    party: term.party,
    partyName: term.partyName,
    partyColor,
    avatarUrl: member?.avatarUrl ?? null,
    sequentialId: member?.sequentialId ?? null,
    profileHref: member?.profileHref ?? profileHref(term.isNPP, null, personId),
    electedTurn: term.electedTurn,
    termCycle: term.cycle,
    source: term.source,
    termId: term._id.toHexString(),
  };
}

function contestView(
  election: TerenaLeadershipElection,
  input: {
    party: { partyColor: string; seats: number };
    viewerIdentity: string | null;
    byIdentity: Map<string, TerenaDelegationMember>;
  }
): ContestView {
  const round = activeRoundOf(election);
  const roundEndsTurn = roundEndOf(election, round);
  const votes: Record<string, number> = {};
  for (const [identity, ballot] of Object.entries(election.ballots)) {
    const member = input.byIdentity.get(identity);
    if (!member) continue;
    votes[ballot.candidateId] = (votes[ballot.candidateId] ?? 0) + 1;
  }
  return {
    electionId: election._id.toHexString(),
    party: election.party,
    partyName: election.partyName,
    partyColor: input.party.partyColor,
    office: election.office,
    officeLabel: terenaLeadershipOfficeLabel(election.office),
    reason: election.reason,
    status: election.status,
    cycle: election.cycle,
    openedTurn: election.openedTurn,
    nominationEndsTurn: election.nominationEndsTurn,
    votingEndsTurn: election.votingEndsTurn,
    round,
    roundEndsTurn,
    candidates: election.candidates.map((candidate) => {
      const member = input.byIdentity.get(candidate.identity);
      const id = candidate._id.toHexString();
      return {
        id,
        identity: candidate.identity,
        name: candidate.name,
        isNPP: candidate.isNPP,
        avatarUrl: candidate.avatarUrl ?? member?.avatarUrl ?? null,
        sequentialId: candidate.sequentialId ?? member?.sequentialId ?? null,
        profileHref:
          member?.profileHref ??
          profileHref(
            candidate.isNPP,
            candidate.sequentialId ?? null,
            candidate.nppId ?? candidate.characterId ?? candidate._id
          ),
        nominatedBy: candidate.nominatedBy,
        votes: votes[id] ?? 0,
        isViewer: input.viewerIdentity != null && candidate.identity === input.viewerIdentity,
      };
    }),
    ballotsCast: election.ballots ? Object.keys(election.ballots).length : 0,
    quorum: Math.floor(Math.max(0, input.party.seats) / 2) + 1,
    delegationSeats: input.party.seats,
    winnerIdentity: election.winnerIdentity ?? null,
    winnerName: election.winnerName ?? null,
    completedTurn: election.completedTurn ?? null,
    viewerHasVoted:
      input.viewerIdentity != null && Boolean(election.ballots?.[input.viewerIdentity]),
    viewerBallotCandidateId:
      input.viewerIdentity != null
        ? (election.ballots?.[input.viewerIdentity]?.candidateId ?? null)
        : null,
  };
}

export async function readTerenaAssemblyLeadership(
  db: Db,
  input: { currentTurn: number; viewerCharacterId?: ObjectId | null }
): Promise<TerenaLeadershipReadModel> {
  const [{ members }, terms, elections, viewerCharacter] = await Promise.all([
    loadTerenaAssemblyDelegation(db),
    terenaAssemblyLeadershipTermsCollection(db)
      .find({ countryId: "TER" })
      .sort({ endedTurn: -1, electedTurn: -1, _id: -1 })
      .limit(300)
      .toArray(),
    terenaAssemblyLeadershipElectionsCollection(db)
      .find({ countryId: "TER" })
      .sort({ openedTurn: -1, _id: -1 })
      .limit(60)
      .toArray(),
    input.viewerCharacterId
      ? charactersCollection(db).findOne(
          { _id: input.viewerCharacterId, countryId: "TER" },
          { projection: { _id: 1 } }
        )
      : Promise.resolve(null),
  ]);
  const byIdentity = new Map(members.map((member) => [member.identity, member]));
  const viewerIdentity = viewerCharacter ? `player:${viewerCharacter._id.toHexString()}` : null;
  const viewerMember = viewerIdentity ? byIdentity.get(viewerIdentity) : undefined;
  const parties = representedTerenaParties(members);
  const activeTerms = terms.filter((term) => term.endedTurn == null);
  const partyViews = parties.map((party) => {
    const floorLeaderTerm = activeTerms.find(
      (term) => term.party === party.party && term.office === "floorLeader"
    );
    const whipTerm = activeTerms.find(
      (term) => term.party === party.party && term.office === "whip"
    );
    const contests = elections
      .filter(
        (election) =>
          election.party === party.party &&
          (election.status === "nominating" || election.status === "voting")
      )
      .map((election) => contestView(election, { party, viewerIdentity, byIdentity }));
    return {
      party: party.party,
      partyName: party.partyName,
      partyColor: party.partyColor,
      seats: party.seats,
      floorLeader: floorLeaderTerm
        ? termHolderView(floorLeaderTerm, byIdentity.get(floorLeaderTerm.holderIdentity))
        : null,
      whip: whipTerm ? termHolderView(whipTerm, byIdentity.get(whipTerm.holderIdentity)) : null,
      permissions: {
        floorLeader: terenaLeadershipPermissions("floorLeader"),
        whip: terenaLeadershipPermissions("whip"),
      },
      contests,
    };
  });
  const recentElections = elections
    .filter((election) => election.status === "completed" || election.status === "cancelled")
    .map((election) => {
      const party = parties.find((row) => row.party === election.party) ?? {
        partyColor: "#607086",
        seats: 0,
      };
      return contestView(election, { party, viewerIdentity, byIdentity });
    });
  const canNominate: Array<{ electionId: string; office: TerenaLeadershipOffice }> = [];
  if (viewerMember) {
    for (const election of elections) {
      if (
        election.status === "nominating" &&
        election.party === viewerMember.party &&
        !election.candidates.some((candidate) => candidate.identity === viewerMember.identity)
      ) {
        canNominate.push({ electionId: election._id.toHexString(), office: election.office });
      }
    }
  }
  return {
    currentTurn: input.currentTurn,
    parties: partyViews,
    recentElections,
    history: terms.slice(0, 100).map((term) => {
      const member = byIdentity.get(term.holderIdentity);
      return {
        termId: term._id.toHexString(),
        party: term.party,
        partyName: term.partyName,
        office: term.office,
        officeLabel: terenaLeadershipOfficeLabel(term.office),
        holderIdentity: term.holderIdentity,
        holderName: term.holderName,
        isNPP: term.isNPP,
        profileHref: member?.profileHref ?? null,
        electedTurn: term.electedTurn,
        endedTurn: term.endedTurn,
        endedReason: term.endedReason,
        termCycle: term.cycle,
        source: term.source,
      } satisfies TermView;
    }),
    viewer: {
      identity: viewerIdentity,
      party: viewerMember?.party ?? null,
      seated: Boolean(viewerMember),
      canNominate,
    },
  };
}
