/**
 * Terena Assembly committee host: membership sync, chair elections, review
 * records, oversight questions and bounded NPC committee activity.
 *
 * Committees are advisory. Their records are public and never change a bill's
 * status or block a floor vote. Command functions return HTTP-shaped results
 * so routes stay thin; the turn host can call processTerenaCommitteeTurn.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { terenaAssemblyCommitteesCollection } from "@/lib/db/repositories/terenaAssemblyCommittees";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { hasSuspendedTerenaDuties } from "../../actingDuties";
import {
  TERENA_ASSEMBLY_COMMITTEES,
  TERENA_COMMITTEE_ASSIGNMENT_WINDOW_TURNS,
  TERENA_COMMITTEE_CHAIR_ELECTION_TURNS,
  TERENA_COMMITTEE_IDS,
  TERENA_COMMITTEE_MAX_PER_MEMBER,
  TERENA_COMMITTEE_OVERSIGHT_TARGETS,
  TERENA_COMMITTEE_RECORD_LIMIT,
  TERENA_COMMITTEE_SIZE,
  allocateCommitteeSeats,
  committeeDefinition,
  committeeForBill,
  decideCommitteeChair,
  tallyCommitteeRecommendations,
  type CommitteeChairCandidate,
  type TerenaCommitteeId,
  type TerenaCommitteeRecommendation,
} from "./rules";

export const TERENA_COMMITTEES_COLLECTION = "terenaAssemblyCommittees";

export type TerenaCommitteeAssignmentSource =
  "floor_leader" | "npc_floor_leader" | "member_request" | "automatic" | "preserved";

export interface TerenaCommitteeAssignmentRequest {
  id: string;
  memberId: string;
  name: string;
  party: string;
  partyName: string;
  committeeId: TerenaCommitteeId;
  requestedAtTurn: number;
  status: "pending" | "granted" | "declined";
  resolvedAtTurn?: number;
}

export interface TerenaCommitteeAssignmentWindow {
  openedTurn: number;
  closesTurn: number;
  termCycle: number;
  closed: boolean;
}

export interface TerenaCommitteeMember {
  memberId: string;
  name: string;
  party: string;
  partyName: string;
  partyColor: string;
  isNPP: boolean;
  characterId: string;
  nppId?: string;
  constituencyId?: string | null;
  avatarUrl?: string | null;
  sequentialId?: number | null;
  /** How this seat was filled; Floor Leader appointments always carry their source. */
  source?: TerenaCommitteeAssignmentSource;
  appointedAtTurn?: number;
}

export interface TerenaCommitteeCandidateRecord {
  memberId: string;
  name: string;
  party: string;
  partyName: string;
  nominatedBy: "party" | "self";
}

export interface TerenaCommitteeChairElection {
  id: string;
  status: "open" | "completed";
  openedTurn: number;
  closesTurn: number;
  candidates: TerenaCommitteeCandidateRecord[];
  ballots: Record<
    string,
    { voterId: string; candidateId: string; castAtTurn: number; castAt: Date }
  >;
  winnerMemberId?: string | null;
  winnerName?: string | null;
  completedTurn?: number;
}

export interface TerenaCommitteeChairTerm {
  memberId: string;
  name: string;
  party: string;
  partyName: string;
  electionId: string;
  sinceTurn: number;
  endedTurn?: number;
  endedReason?: "term-ended" | "lost-membership" | "replaced";
}

export interface TerenaCommitteeReviewRecord {
  billId: string;
  billTitle: string;
  memberId: string;
  memberName: string;
  party: string;
  recommendation: TerenaCommitteeRecommendation;
  note: string;
  amendment?: { title: string; text: string };
  recordedAtTurn: number;
  recordedAt: Date;
}

export interface TerenaCommitteeOversightRecord {
  id: string;
  question: string;
  targetOffice: string;
  askedBy: string;
  askedByName: string;
  askedByParty: string;
  askedAtTurn: number;
  askedAt: Date;
  status: "open" | "answered";
  answer?: string;
  answeredBy?: string;
  answeredByName?: string;
  answeredAtTurn?: number;
  answeredAt?: Date;
}

export interface TerenaCommitteeDocument {
  _id: string;
  committeeId: TerenaCommitteeId;
  name: string;
  termCycle: number;
  members: TerenaCommitteeMember[];
  chair: TerenaCommitteeChairTerm | null;
  chairElection: TerenaCommitteeChairElection | null;
  chairHistory: TerenaCommitteeChairTerm[];
  reviews: TerenaCommitteeReviewRecord[];
  oversight: TerenaCommitteeOversightRecord[];
  assignmentWindow?: TerenaCommitteeAssignmentWindow;
  assignmentRequests?: TerenaCommitteeAssignmentRequest[];
  assignmentHistory?: Array<{
    atTurn: number;
    action: "appointed" | "removed" | "requested" | "declined" | "automatic";
    memberId: string;
    party: string;
    actorId?: string;
    source?: TerenaCommitteeAssignmentSource;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface TerenaCommitteeRoster {
  members: TerenaCommitteeMember[];
  partySeats: Record<string, number>;
  termCycle: number;
}

export interface CommitteeCommandResult {
  status: number;
  body: Record<string, unknown>;
}

function committeesCollection(db: Db) {
  return terenaAssemblyCommitteesCollection<TerenaCommitteeDocument>(db);
}

function stableRank(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

function holderIdOf(row: { nppId?: ObjectId | null; characterId?: ObjectId | null }) {
  if (row.nppId) return `npp:${row.nppId.toHexString()}`;
  if (row.characterId) return `player:${row.characterId.toHexString()}`;
  return null;
}

/** Load the sitting Assembly roster enriched with party names and portraits. */
export async function loadTerenaAssemblyRoster(db: Db): Promise<TerenaCommitteeRoster> {
  const officials = await electedOfficialsCollection(db)
    .find({ countryId: "TER", officeType: "terAssembly" })
    .toArray();
  const seated = officials.filter(
    (row) =>
      (row.seatsHeld ?? 1) > 0 &&
      holderIdOf(row) !== null &&
      row.characterName &&
      row.characterName !== "Vacant" &&
      row.characterName !== "Unknown"
  );
  const termCycle = seated.reduce(
    (max, row) => Math.max(max, row.terenaAssemblyTerm?.cycle ?? 0),
    0
  );
  const nppIds = [
    ...new Set(
      seated.flatMap((row) => (row.nppId ? [row.nppId] : [])).map((id) => id.toHexString())
    ),
  ].map((id) => new ObjectId(id));
  const characterIds = [
    ...new Set(
      seated
        .flatMap((row) => (!row.nppId && row.characterId ? [row.characterId] : []))
        .map((id) => id.toHexString())
    ),
  ].map((id) => new ObjectId(id));
  const [nppRows, characterRows, partyRows] = await Promise.all([
    nppIds.length
      ? nppsCollection(db)
          .find(
            { _id: { $in: nppIds } },
            { projection: { name: 1, party: 1, avatarUrl: 1, sequentialId: 1, retiredAt: 1 } }
          )
          .toArray()
      : [],
    characterIds.length
      ? charactersCollection(db)
          .find(
            { _id: { $in: characterIds } },
            { projection: { name: 1, party: 1, avatarUrl: 1, sequentialId: 1 } }
          )
          .toArray()
      : [],
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1, color: 1 } })
      .toArray(),
  ]);
  const nppById = new Map(nppRows.map((row) => [row._id.toHexString(), row]));
  const characterById = new Map(characterRows.map((row) => [row._id.toHexString(), row]));
  const partyBySeq = new Map(partyRows.map((row) => [String(row.sequentialId), row]));
  const members: TerenaCommitteeMember[] = [];
  const seen = new Set<string>();
  const partySeats: Record<string, number> = {};
  for (const row of seated) {
    if (hasSuspendedTerenaDuties(row)) continue;
    const memberId = holderIdOf(row);
    if (!memberId || seen.has(memberId)) continue;
    const isNPP = Boolean(row.nppId);
    const live = isNPP
      ? nppById.get(row.nppId!.toHexString())
      : row.characterId
        ? characterById.get(row.characterId.toHexString())
        : undefined;
    if (isNPP && live && "retiredAt" in live && live.retiredAt != null) continue;
    const party = live?.party ?? row.party ?? "independent";
    const partyDoc = partyBySeq.get(party);
    const holderHex = isNPP ? row.nppId!.toHexString() : row.characterId!.toHexString();
    members.push({
      memberId,
      name: live?.name ?? row.characterName ?? "Member",
      party,
      partyName: partyDoc?.name ?? (party === "independent" ? "Independent" : party),
      partyColor: partyDoc?.color ?? "#777777",
      isNPP,
      characterId: holderHex,
      ...(isNPP ? { nppId: holderHex } : {}),
      constituencyId: row.constituencyId ?? null,
      avatarUrl: live?.avatarUrl ?? null,
      sequentialId: live?.sequentialId ?? null,
    });
    seen.add(memberId);
    partySeats[party] = (partySeats[party] ?? 0) + (row.seatsHeld ?? 1);
  }
  members.sort((a, b) => a.party.localeCompare(b.party) || a.name.localeCompare(b.name));
  return { members, partySeats, termCycle };
}

function createChairElection(
  members: readonly TerenaCommitteeMember[],
  now: Date,
  currentTurn: number
): TerenaCommitteeChairElection | null {
  if (members.length === 0) return null;
  const byParty = new Map<string, TerenaCommitteeMember>();
  for (const member of [...members].sort(
    (a, b) =>
      stableRank(`${a.party}:${a.memberId}`) - stableRank(`${b.party}:${b.memberId}`) ||
      a.memberId.localeCompare(b.memberId)
  )) {
    if (!byParty.has(member.party)) byParty.set(member.party, member);
  }
  const candidates: TerenaCommitteeCandidateRecord[] = Array.from(byParty.values())
    .sort((a, b) => a.party.localeCompare(b.party) || a.memberId.localeCompare(b.memberId))
    .map((member) => ({
      memberId: member.memberId,
      name: member.name,
      party: member.party,
      partyName: member.partyName,
      nominatedBy: "party" as const,
    }));
  return {
    id: new ObjectId().toHexString(),
    status: "open",
    openedTurn: currentTurn,
    closesTurn: currentTurn + TERENA_COMMITTEE_CHAIR_ELECTION_TURNS,
    candidates,
    ballots: {},
  };
}

interface ActiveFloorLeader {
  memberId: string;
  party: string;
  isHuman: boolean;
}

/** Active Floor Leaders who are still seated for the same party. Whips have no assignment role. */
async function loadActiveFloorLeaders(db: Db, roster: TerenaCommitteeRoster) {
  const terms = await terenaAssemblyLeadershipTermsCollection(db)
    .find({ countryId: "TER", office: "floorLeader", endedTurn: null })
    .toArray();
  const seated = new Map(roster.members.map((member) => [member.memberId, member]));
  const byParty = new Map<string, ActiveFloorLeader>();
  for (const term of terms) {
    const member = seated.get(term.holderIdentity);
    if (!member || member.party !== term.party) continue;
    if (!byParty.has(term.party)) {
      byParty.set(term.party, {
        memberId: term.holderIdentity,
        party: term.party,
        isHuman: term.holderIdentity.startsWith("player:"),
      });
    }
  }
  return byParty;
}

function committeeSizeWithQuota(
  members: readonly TerenaCommitteeMember[],
  party: string,
  quota: number
): number {
  return Math.min(
    quota - members.filter((member) => member.party === party).length,
    TERENA_COMMITTEE_SIZE - members.length
  );
}

function autoScore(termCycle: number, committeeId: string, memberId: string): number {
  return stableRank(`${termCycle}:${committeeId}:${memberId}`);
}

/**
 * Ensure all six committees exist for the current Assembly term. Floor Leader
 * appointments, member requests and valid existing assignments are preserved;
 * only parties with no available Floor Leader, or seats still open after the
 * six-turn assignment window, fall back to automatic proportional assignment.
 */
export async function syncTerenaCommittees(
  db: Db,
  input: { now: Date; currentTurn: number }
): Promise<{ committees: number; changed: number; termCycle: number }> {
  const roster = await loadTerenaAssemblyRoster(db);
  if (roster.members.length === 0) {
    return { committees: 0, changed: 0, termCycle: roster.termCycle };
  }
  const memberById = new Map(roster.members.map((member) => [member.memberId, member]));
  const [existingDocs, leaders] = await Promise.all([
    committeesCollection(db)
      .find({ _id: { $in: [...TERENA_COMMITTEE_IDS] } })
      .toArray(),
    loadActiveFloorLeaders(db, roster),
  ]);
  const existingById = new Map(existingDocs.map((doc) => [doc._id, doc]));
  const allocations = allocateCommitteeSeats(
    Object.entries(roster.partySeats).map(([party, seats]) => ({ party, seats })),
    TERENA_COMMITTEE_SIZE
  );

  // Pass 1: preserve valid existing assignments across all committees, within
  // each party's proportional quota and the two-committee member capacity.
  const usage = new Map<string, number>();
  const keptByCommittee = new Map<TerenaCommitteeId, TerenaCommitteeMember[]>();
  for (const definition of TERENA_ASSEMBLY_COMMITTEES) {
    const existing = existingById.get(definition.id);
    const termChanged = !existing || existing.termCycle !== roster.termCycle;
    const kept: TerenaCommitteeMember[] = [];
    if (!termChanged && existing) {
      for (const prior of existing.members) {
        const live = memberById.get(prior.memberId);
        if (!live || live.party !== prior.party) continue;
        if ((usage.get(prior.memberId) ?? 0) >= TERENA_COMMITTEE_MAX_PER_MEMBER) continue;
        if (
          kept.filter((member) => member.party === prior.party).length >=
          (allocations.get(prior.party) ?? 0)
        )
          continue;
        usage.set(prior.memberId, (usage.get(prior.memberId) ?? 0) + 1);
        kept.push({
          ...live,
          source: prior.source ?? "preserved",
          ...(prior.appointedAtTurn != null ? { appointedAtTurn: prior.appointedAtTurn } : {}),
        });
      }
    }
    keptByCommittee.set(definition.id, kept);
  }

  const ops: AnyBulkWriteOperation<TerenaCommitteeDocument>[] = [];
  let changed = 0;
  for (const definition of TERENA_ASSEMBLY_COMMITTEES) {
    const existing = existingById.get(definition.id);
    const termChanged = !existing || existing.termCycle !== roster.termCycle;
    const members = [...(keptByCommittee.get(definition.id) ?? [])];
    const window: TerenaCommitteeAssignmentWindow =
      termChanged ||
      !existing?.assignmentWindow ||
      existing.assignmentWindow.termCycle !== roster.termCycle
        ? {
            openedTurn: input.currentTurn,
            closesTurn: input.currentTurn + TERENA_COMMITTEE_ASSIGNMENT_WINDOW_TURNS,
            termCycle: roster.termCycle,
            closed: false,
          }
        : {
            ...existing.assignmentWindow,
            closed:
              existing.assignmentWindow.closed ||
              input.currentTurn >= existing.assignmentWindow.closesTurn,
          };
    const requests: TerenaCommitteeAssignmentRequest[] = termChanged
      ? []
      : [...(existing?.assignmentRequests ?? [])];
    const history = termChanged ? [] : [...(existing?.assignmentHistory ?? [])];
    const add = (member: TerenaCommitteeMember, source: TerenaCommitteeAssignmentSource) => {
      if (members.some((row) => row.memberId === member.memberId)) return false;
      if ((usage.get(member.memberId) ?? 0) >= TERENA_COMMITTEE_MAX_PER_MEMBER) return false;
      if (members.length >= TERENA_COMMITTEE_SIZE) return false;
      const quota = allocations.get(member.party) ?? 0;
      if (members.filter((row) => row.party === member.party).length >= quota) return false;
      members.push({ ...member, source, appointedAtTurn: input.currentTurn });
      usage.set(member.memberId, (usage.get(member.memberId) ?? 0) + 1);
      history.push({
        atTurn: input.currentTurn,
        action:
          source === "member_request"
            ? "requested"
            : source === "automatic"
              ? "automatic"
              : "appointed",
        memberId: member.memberId,
        party: member.party,
        source,
      });
      return true;
    };

    // Pending member requests are considered first while their seat is open.
    for (const request of requests) {
      if (request.status !== "pending" || request.committeeId !== definition.id) continue;
      const live = memberById.get(request.memberId);
      if (!live || live.party !== request.party) {
        request.status = "declined";
        request.resolvedAtTurn = input.currentTurn;
        continue;
      }
      if (add(live, "member_request")) {
        request.status = "granted";
        request.resolvedAtTurn = input.currentTurn;
      }
    }

    const fillParty = (party: string, source: TerenaCommitteeAssignmentSource) => {
      const quota = allocations.get(party) ?? 0;
      while (committeeSizeWithQuota(members, party, quota) > 0) {
        const candidate = roster.members
          .filter(
            (member) =>
              member.party === party &&
              !members.some((row) => row.memberId === member.memberId) &&
              (usage.get(member.memberId) ?? 0) < TERENA_COMMITTEE_MAX_PER_MEMBER
          )
          .sort(
            (a, b) =>
              autoScore(roster.termCycle, definition.id, a.memberId) -
                autoScore(roster.termCycle, definition.id, b.memberId) ||
              a.memberId.localeCompare(b.memberId)
          )[0];
        if (!candidate || !add(candidate, source)) break;
      }
    };

    for (const party of Array.from(allocations.keys()).sort((a, b) => a.localeCompare(b))) {
      const leader = leaders.get(party);
      const remaining = committeeSizeWithQuota(members, party, allocations.get(party) ?? 0);
      if (remaining <= 0) continue;
      if (leader?.isHuman && !window.closed) continue;
      if (leader && !leader.isHuman) {
        fillParty(party, "npc_floor_leader");
      } else {
        fillParty(party, "automatic");
      }
    }

    const sameMembers =
      existing != null &&
      existing.termCycle === roster.termCycle &&
      existing.members.length === members.length &&
      existing.members.every((member, index) => {
        const next = members[index];
        return (
          member.memberId === next?.memberId &&
          member.party === next?.party &&
          (member.source ?? "preserved") === (next?.source ?? "preserved")
        );
      });
    const sameWindow =
      existing?.assignmentWindow?.openedTurn === window.openedTurn &&
      existing?.assignmentWindow?.closesTurn === window.closesTurn &&
      existing?.assignmentWindow?.closed === window.closed;
    const sameRequests =
      JSON.stringify(existing?.assignmentRequests ?? []) === JSON.stringify(requests);
    if (sameMembers && sameWindow && sameRequests) continue;

    let chair = existing?.chair ?? null;
    let chairHistory = existing?.chairHistory ?? [];
    let chairElection = existing?.chairElection ?? null;
    if (termChanged) {
      if (chair) {
        chairHistory = [
          ...chairHistory,
          { ...chair, endedTurn: input.currentTurn, endedReason: "term-ended" },
        ];
      }
      chair = null;
      chairElection = null;
    } else if (chair && !members.some((member) => member.memberId === chair!.memberId)) {
      chairHistory = [
        ...chairHistory,
        { ...chair, endedTurn: input.currentTurn, endedReason: "lost-membership" },
      ];
      chair = null;
      chairElection = null;
    }
    if (!chair && (!chairElection || chairElection.status !== "open")) {
      chairElection = createChairElection(members, input.now, input.currentTurn);
    }
    const fields = {
      committeeId: definition.id,
      name: definition.name,
      termCycle: roster.termCycle,
      members,
      chair,
      chairElection,
      chairHistory: chairHistory.slice(-40),
      reviews: existing?.reviews ?? [],
      oversight: existing?.oversight ?? [],
      assignmentWindow: window,
      assignmentRequests: requests.slice(-80),
      assignmentHistory: history.slice(-80),
      createdAt: existing?.createdAt ?? input.now,
      updatedAt: input.now,
    };
    ops.push({
      updateOne: { filter: { _id: definition.id }, update: { $set: fields }, upsert: true },
    });
    changed += 1;
  }
  if (ops.length > 0) await committeesCollection(db).bulkWrite(ops);
  return { committees: TERENA_ASSEMBLY_COMMITTEES.length, changed, termCycle: roster.termCycle };
}

function chooseNpcChairVote(
  memberId: string,
  party: string,
  candidates: readonly TerenaCommitteeCandidateRecord[]
): string | null {
  if (candidates.length === 0) return null;
  const sameParty = candidates.filter((candidate) => candidate.party === party);
  const pool = sameParty.length > 0 ? sameParty : candidates;
  return (
    [...pool].sort(
      (a, b) =>
        stableRank(`${memberId}:${a.memberId}`) - stableRank(`${memberId}:${b.memberId}`) ||
        a.memberId.localeCompare(b.memberId)
    )[0]?.memberId ?? null
  );
}

function npcReviewRecommendation(
  member: TerenaCommitteeMember,
  bill: { sponsorParty?: string | null },
  seed: string
): TerenaCommitteeRecommendation {
  if (bill.sponsorParty && bill.sponsorParty === member.party) return "recommend_pass";
  const roll = stableRank(seed) % 3;
  return roll === 0 ? "recommend_reject" : "recommend_amend";
}

async function appendReview(
  db: Db,
  committeeId: TerenaCommitteeId,
  review: TerenaCommitteeReviewRecord,
  now: Date
): Promise<boolean> {
  const existing = await committeesCollection(db).findOne({ _id: committeeId });
  if (!existing) return false;
  const reviews = [...existing.reviews, review].slice(-TERENA_COMMITTEE_RECORD_LIMIT);
  await committeesCollection(db).updateOne(
    { _id: committeeId },
    { $set: { reviews, updatedAt: now } }
  );
  return true;
}

async function appendOversight(
  db: Db,
  committeeId: TerenaCommitteeId,
  record: TerenaCommitteeOversightRecord,
  now: Date
): Promise<boolean> {
  const existing = await committeesCollection(db).findOne({ _id: committeeId });
  if (!existing) return false;
  const oversight = [...existing.oversight, record].slice(-TERENA_COMMITTEE_RECORD_LIMIT);
  await committeesCollection(db).updateOne(
    { _id: committeeId },
    { $set: { oversight, updatedAt: now } }
  );
  return true;
}

export interface CommitteeTurnResult {
  committeesSynced: number;
  chairElectionsOpened: number;
  chairElectionsClosed: number;
  chairsSeated: number;
  reviewsRecorded: number;
  questionsAsked: number;
}

/**
 * Bounded NPC committee work for the turn host. NPC committee members vote in
 * open chair elections and a small number of members record reviews on open
 * bills. Human ballots and reviews are never overwritten.
 */
export async function processTerenaCommitteeTurn(
  db: Db,
  input: { now: Date; currentTurn: number }
): Promise<CommitteeTurnResult> {
  const result: CommitteeTurnResult = {
    committeesSynced: 0,
    chairElectionsOpened: 0,
    chairElectionsClosed: 0,
    chairsSeated: 0,
    reviewsRecorded: 0,
    questionsAsked: 0,
  };
  const synced = await syncTerenaCommittees(db, input);
  result.committeesSynced = synced.committees;
  const docs = await committeesCollection(db)
    .find({ _id: { $in: [...TERENA_COMMITTEE_IDS] } })
    .toArray();
  if (docs.length === 0) return result;
  const roster = await loadTerenaAssemblyRoster(db);
  const openBills = await billsCollection(db)
    .find(
      { countryId: "TER", status: { $in: ["proposed", "active", "active_both"] } },
      { projection: { _id: 1, title: 1, summary: 1, category: 1, sponsorParty: 1 } }
    )
    .sort({ proposedAt: -1, _id: 1 })
    .limit(40)
    .toArray();

  const committeeOps: AnyBulkWriteOperation<TerenaCommitteeDocument>[] = [];
  for (const definition of TERENA_ASSEMBLY_COMMITTEES) {
    const doc = docs.find((row) => row._id === definition.id);
    if (!doc) continue;
    // Chair election: open if vacant, cast NPC ballots, close when due.
    let election = doc.chairElection;
    if (!doc.chair && (!election || election.status !== "open") && doc.members.length > 0) {
      election = createChairElection(doc.members, input.now, input.currentTurn);
      if (election) {
        doc.chairElection = election;
        committeeOps.push({
          updateOne: {
            filter: { _id: doc._id },
            update: { $set: { chairElection: election, updatedAt: input.now } },
          },
        });
        result.chairElectionsOpened += 1;
      }
    }
    if (election && election.status === "open") {
      const ballotFields: Record<string, unknown> = {};
      for (const member of doc.members) {
        if (!member.isNPP) continue;
        if (election.ballots[member.memberId]) continue;
        const candidateId = chooseNpcChairVote(member.memberId, member.party, election.candidates);
        if (!candidateId) continue;
        const ballot = {
          voterId: member.memberId,
          candidateId,
          castAtTurn: input.currentTurn,
          castAt: input.now,
        };
        election.ballots[member.memberId] = ballot;
        ballotFields[`chairElection.ballots.${member.memberId}`] = ballot;
      }
      if (Object.keys(ballotFields).length > 0) {
        committeeOps.push({
          updateOne: {
            filter: {
              _id: doc._id,
              "chairElection.id": election.id,
              "chairElection.status": "open",
            },
            update: { $set: { ...ballotFields, updatedAt: input.now } },
          },
        });
      }
      if (input.currentTurn >= election.closesTurn) {
        const currentElection = doc.chairElection;
        if (currentElection?.status === "open" && currentElection.id === election.id) {
          const ballots = Object.values(currentElection.ballots);
          const candidates: CommitteeChairCandidate[] = currentElection.candidates.map((row) => ({
            memberId: row.memberId,
            party: row.party,
          }));
          const decided = decideCommitteeChair(
            ballots.map((row) => ({ voterId: row.voterId, candidateId: row.candidateId })),
            candidates,
            roster.partySeats
          );
          const winner = doc.members.find((member) => member.memberId === decided.winnerMemberId);
          const completedElection: TerenaCommitteeChairElection = {
            ...currentElection,
            status: "completed",
            winnerMemberId: winner?.memberId ?? null,
            winnerName: winner?.name ?? null,
            completedTurn: input.currentTurn,
          };
          const chair: TerenaCommitteeChairTerm | null = winner
            ? {
                memberId: winner.memberId,
                name: winner.name,
                party: winner.party,
                partyName: winner.partyName,
                electionId: currentElection.id,
                sinceTurn: input.currentTurn,
              }
            : null;
          doc.chair = chair;
          doc.chairElection = completedElection;
          committeeOps.push({
            updateOne: {
              filter: {
                _id: doc._id,
                "chairElection.id": currentElection.id,
                "chairElection.status": "open",
              },
              update: { $set: { chair, chairElection: completedElection, updatedAt: input.now } },
            },
          });
          result.chairElectionsClosed += 1;
          if (winner) result.chairsSeated += 1;
        }
      }
    }
  }
  if (committeeOps.length > 0) await committeesCollection(db).bulkWrite(committeeOps);

  for (const definition of TERENA_ASSEMBLY_COMMITTEES) {
    const doc = docs.find((row) => row._id === definition.id);
    if (!doc) continue;
    // At most one NPC review per committee per turn, only on a relevant bill.
    const relevantBills = openBills.filter(
      (bill) => committeeForBill(bill, [definition]) === definition.id
    );
    const freshDoc = doc;
    if (freshDoc) {
      for (const bill of relevantBills) {
        const billId = bill._id.toHexString();
        const npcMembers = freshDoc.members.filter((member) => member.isNPP);
        if (npcMembers.length === 0) continue;
        const reviewer = [...npcMembers]
          .sort(
            (a, b) =>
              stableRank(`${input.currentTurn}:${billId}:${a.memberId}`) -
                stableRank(`${input.currentTurn}:${billId}:${b.memberId}`) ||
              a.memberId.localeCompare(b.memberId)
          )
          .find(
            (member) =>
              !freshDoc.reviews.some(
                (review) => review.billId === billId && review.memberId === member.memberId
              )
          );
        if (!reviewer) continue;
        const recommendation = npcReviewRecommendation(
          reviewer,
          bill,
          `${reviewer.memberId}:${billId}`
        );
        const recorded = await appendReview(
          db,
          doc.committeeId,
          {
            billId,
            billTitle: bill.title,
            memberId: reviewer.memberId,
            memberName: reviewer.name,
            party: reviewer.party,
            recommendation,
            note: "Recorded after committee review of the bill.",
            recordedAtTurn: input.currentTurn,
            recordedAt: input.now,
          },
          input.now
        );
        if (recorded) {
          result.reviewsRecorded += 1;
          break;
        }
      }
    }
  }

  // One oversight question every twelve turns, rotating through committees.
  if (input.currentTurn % 12 === 0) {
    const definition =
      TERENA_ASSEMBLY_COMMITTEES[(input.currentTurn / 12 - 1) % TERENA_ASSEMBLY_COMMITTEES.length];
    if (definition) {
      const freshDoc = await committeesCollection(db).findOne({ _id: definition.id });
      const asker = freshDoc?.members
        .filter((member) => member.isNPP && member.memberId !== freshDoc.chair?.memberId)
        .sort(
          (a, b) =>
            stableRank(`${input.currentTurn}:${definition.id}:${a.memberId}`) -
              stableRank(`${input.currentTurn}:${definition.id}:${b.memberId}`) ||
            a.memberId.localeCompare(b.memberId)
        )[0];
      if (freshDoc && asker) {
        const targetOffice = TERENA_COMMITTEE_OVERSIGHT_TARGETS[definition.id];
        const added = await appendOversight(
          db,
          definition.id,
          {
            id: new ObjectId().toHexString(),
            question: `What progress has the ministry made on the matters before the ${definition.name} Committee?`,
            targetOffice,
            askedBy: asker.memberId,
            askedByName: asker.name,
            askedByParty: asker.party,
            askedAtTurn: input.currentTurn,
            askedAt: input.now,
            status: "open",
          },
          input.now
        );
        if (added) result.questionsAsked += 1;
      }
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

function committeeMemberForCharacter(
  doc: TerenaCommitteeDocument,
  characterId: ObjectId
): TerenaCommitteeMember | null {
  const memberId = `player:${characterId.toHexString()}`;
  return (
    doc.members.find(
      (member) => member.memberId === memberId && member.characterId === characterId.toHexString()
    ) ?? null
  );
}

function textField(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

export async function nominateForCommitteeChair(
  db: Db,
  input: { committeeId: string; characterId: ObjectId; now: Date; currentTurn: number }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const member = committeeMemberForCharacter(doc, input.characterId);
    if (!member) {
      return {
        status: 403,
        body: { error: "Only a seated member of this committee may stand for chair." },
      };
    }
    const election = doc.chairElection;
    if (!election || election.status !== "open") {
      return { status: 409, body: { error: "There is no open chair election." } };
    }
    if (input.currentTurn >= election.closesTurn) {
      return { status: 409, body: { error: "Chair nominations have closed." } };
    }
    if (election.candidates.some((candidate) => candidate.memberId === member.memberId)) {
      return { status: 200, body: { message: "Your chair candidacy is already recorded." } };
    }
    const candidates = [
      ...election.candidates,
      {
        memberId: member.memberId,
        name: member.name,
        party: member.party,
        partyName: member.partyName,
        nominatedBy: "self" as const,
      },
    ];
    const updated = await committeesCollection(tx).updateOne(
      {
        _id: doc._id,
        "chairElection.id": election.id,
        "chairElection.status": "open",
      },
      { $set: { "chairElection.candidates": candidates, updatedAt: input.now } }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "The chair election changed. Please refresh." } };
    }
    return { status: 200, body: { message: "You are a candidate for committee chair." } };
  });
}

export async function castCommitteeChairBallot(
  db: Db,
  input: {
    committeeId: string;
    characterId: ObjectId;
    candidateId: string;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const member = committeeMemberForCharacter(doc, input.characterId);
    if (!member) {
      return { status: 403, body: { error: "Only a seated member of this committee may vote." } };
    }
    const election = doc.chairElection;
    if (!election || election.status !== "open") {
      return { status: 409, body: { error: "There is no open chair election." } };
    }
    if (input.currentTurn >= election.closesTurn) {
      return { status: 409, body: { error: "Chair voting has closed." } };
    }
    const candidate = election.candidates.find((row) => row.memberId === input.candidateId);
    if (!candidate) {
      return { status: 409, body: { error: "That member is not a candidate for chair." } };
    }
    const updated = await committeesCollection(tx).updateOne(
      {
        _id: doc._id,
        "chairElection.id": election.id,
        "chairElection.status": "open",
      },
      {
        $set: {
          [`chairElection.ballots.${member.memberId}`]: {
            voterId: member.memberId,
            candidateId: candidate.memberId,
            castAtTurn: input.currentTurn,
            castAt: input.now,
          },
          updatedAt: input.now,
        },
      }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "The chair election changed. Please refresh." } };
    }
    return { status: 200, body: { message: `Ballot recorded for ${candidate.name}.` } };
  });
}

const OPEN_BILL_STATUSES = ["proposed", "active", "active_both"];

export async function submitCommitteeBillReview(
  db: Db,
  input: {
    committeeId: string;
    characterId: ObjectId;
    billId: string;
    recommendation: TerenaCommitteeRecommendation;
    note?: string;
    amendmentTitle?: string;
    amendmentText?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    if (!ObjectId.isValid(input.billId)) {
      return { status: 400, body: { error: "A valid bill is required." } };
    }
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const member = committeeMemberForCharacter(doc, input.characterId);
    if (!member) {
      return {
        status: 403,
        body: { error: "Only a seated member of this committee may record a review." },
      };
    }
    const bill = await billsCollection(tx).findOne({
      _id: new ObjectId(input.billId),
      countryId: "TER",
    });
    if (!bill) return { status: 404, body: { error: "Bill not found." } };
    if (!OPEN_BILL_STATUSES.includes(bill.status)) {
      return { status: 409, body: { error: "This bill is no longer open for committee review." } };
    }
    const relevant = committeeForBill(bill);
    if (relevant && relevant !== definition.id) {
      const other = committeeDefinition(relevant);
      return {
        status: 409,
        body: { error: `This bill falls to the ${other?.name ?? "relevant"} Committee.` },
      };
    }
    const note = input.note == null ? "" : textField(input.note, 0, 600);
    if (note === null)
      return { status: 400, body: { error: "Keep the review note under 600 characters." } };
    let amendment: { title: string; text: string } | undefined;
    if (input.amendmentTitle != null || input.amendmentText != null) {
      const title = textField(input.amendmentTitle, 3, 120);
      const text = textField(input.amendmentText, 10, 4000);
      if (!title || !text) {
        return {
          status: 400,
          body: { error: "An amendment needs a short title and text." },
        };
      }
      amendment = { title, text };
    }
    if (input.recommendation === "recommend_amend" && !amendment) {
      return {
        status: 400,
        body: { error: "Add amendment text with an amendment recommendation." },
      };
    }
    const review: TerenaCommitteeReviewRecord = {
      billId: input.billId,
      billTitle: bill.title,
      memberId: member.memberId,
      memberName: member.name,
      party: member.party,
      recommendation: input.recommendation,
      note,
      ...(amendment ? { amendment } : {}),
      recordedAtTurn: input.currentTurn,
      recordedAt: input.now,
    };
    const fresh = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!fresh) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const withoutOwn = fresh.reviews.filter(
      (row) => !(row.billId === input.billId && row.memberId === member.memberId)
    );
    const reviews = [...withoutOwn, review].slice(-TERENA_COMMITTEE_RECORD_LIMIT);
    const updated = await committeesCollection(tx).updateOne(
      { _id: fresh._id },
      { $set: { reviews, updatedAt: input.now } }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "The committee record changed. Please refresh." } };
    }
    const report = tallyCommitteeRecommendations(
      reviews
        .filter((row) => row.billId === input.billId)
        .map((row) => ({
          memberId: row.memberId,
          recommendation: row.recommendation,
          recordedAtTurn: row.recordedAtTurn,
        })),
      fresh.members.map((row) => row.memberId)
    );
    return {
      status: 200,
      body: {
        message: "Committee review recorded.",
        report: {
          status: report.status,
          recommendation: report.recommendation,
          recorded: report.recorded,
          quorum: report.quorum,
        },
      },
    };
  });
}

export async function askCommitteeOversightQuestion(
  db: Db,
  input: {
    committeeId: string;
    characterId: ObjectId;
    question: string;
    targetOffice?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const member = committeeMemberForCharacter(doc, input.characterId);
    if (!member) {
      return {
        status: 403,
        body: { error: "Only a seated member of this committee may question a minister." },
      };
    }
    const question = textField(input.question, 10, 500);
    if (!question) {
      return { status: 400, body: { error: "Write a question between 10 and 500 characters." } };
    }
    const targetOffice =
      textField(input.targetOffice, 2, 80) ?? TERENA_COMMITTEE_OVERSIGHT_TARGETS[definition.id];
    const fresh = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!fresh) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const record: TerenaCommitteeOversightRecord = {
      id: new ObjectId().toHexString(),
      question,
      targetOffice,
      askedBy: member.memberId,
      askedByName: member.name,
      askedByParty: member.party,
      askedAtTurn: input.currentTurn,
      askedAt: input.now,
      status: "open",
    };
    const oversight = [...fresh.oversight, record].slice(-TERENA_COMMITTEE_RECORD_LIMIT);
    await committeesCollection(tx).updateOne(
      { _id: fresh._id },
      { $set: { oversight, updatedAt: input.now } }
    );
    return {
      status: 200,
      body: { message: "Oversight question recorded.", questionId: record.id },
    };
  });
}

export async function answerCommitteeOversightQuestion(
  db: Db,
  input: {
    committeeId: string;
    characterId: ObjectId;
    questionId: string;
    answer: string;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const [cabinetRole, electedRole] = await Promise.all([
      cabinetMembersCollection(tx).findOne({
        countryId: "TER",
        characterId: input.characterId,
      }),
      electedOfficialsCollection(tx).findOne({
        countryId: "TER",
        characterId: input.characterId,
        isNPP: { $ne: true },
        officeType: { $in: ["president", "vicePresident", "primeMinister"] },
      }),
    ]);
    if (!cabinetRole && !electedRole) {
      return {
        status: 403,
        body: { error: "Only a seated Terena minister or the President may answer." },
      };
    }
    const answer = textField(input.answer, 10, 1000);
    if (!answer) {
      return { status: 400, body: { error: "Write an answer between 10 and 1000 characters." } };
    }
    const fresh = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!fresh) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const target = fresh.oversight.find((row) => row.id === input.questionId);
    if (!target) return { status: 404, body: { error: "Oversight question not found." } };
    if (target.status === "answered") {
      return { status: 409, body: { error: "This question already has an answer." } };
    }
    const actor = cabinetRole?.characterName ?? electedRole?.characterName ?? "Executive office";
    const oversight = fresh.oversight.map((row) =>
      row.id === input.questionId
        ? {
            ...row,
            status: "answered" as const,
            answer,
            answeredBy: input.characterId.toHexString(),
            answeredByName: actor,
            answeredAtTurn: input.currentTurn,
            answeredAt: input.now,
          }
        : row
    );
    await committeesCollection(tx).updateOne(
      { _id: fresh._id, "oversight.id": input.questionId, "oversight.status": "open" },
      { $set: { oversight, updatedAt: input.now } }
    );
    return { status: 200, body: { message: "Answer recorded in the committee record." } };
  });
}

/* ------------------------------------------------------------------ */
/* Committee assignment authority (Floor Leaders and member requests)  */
/* ------------------------------------------------------------------ */

async function isActiveFloorLeaderForParty(
  db: Db,
  characterId: ObjectId,
  party: string
): Promise<boolean> {
  const term = await terenaAssemblyLeadershipTermsCollection(db).findOne({
    countryId: "TER",
    office: "floorLeader",
    party,
    holderIdentity: `player:${characterId.toHexString()}`,
    endedTurn: null,
  });
  return term != null;
}

function memberCommitteesCount(docs: readonly TerenaCommitteeDocument[], memberId: string): number {
  return docs.filter((doc) => doc.members.some((member) => member.memberId === memberId)).length;
}

export async function appointCommitteeMember(
  db: Db,
  input: {
    committeeId: string;
    actorCharacterId: ObjectId;
    memberId: string;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const roster = await loadTerenaAssemblyRoster(tx);
    const target = roster.members.find((member) => member.memberId === input.memberId);
    if (!target) {
      return { status: 409, body: { error: "That member is not eligible for committee service." } };
    }
    if (doc.members.some((member) => member.memberId === target.memberId)) {
      return { status: 200, body: { message: `${target.name} already sits on this committee.` } };
    }
    if (!(await isActiveFloorLeaderForParty(tx, input.actorCharacterId, target.party))) {
      return {
        status: 403,
        body: {
          error: "Only your party's Assembly Floor Leader may appoint its committee members.",
        },
      };
    }
    const allocation = allocateCommitteeSeats(
      Object.entries(roster.partySeats).map(([party, seats]) => ({ party, seats })),
      TERENA_COMMITTEE_SIZE
    );
    const partySeatsUsed = doc.members.filter((member) => member.party === target.party).length;
    if (partySeatsUsed >= (allocation.get(target.party) ?? 0)) {
      return {
        status: 409,
        body: {
          error:
            "Your party's allocated seats on this committee are already full. Remove a member first.",
        },
      };
    }
    if (doc.members.length >= TERENA_COMMITTEE_SIZE) {
      return { status: 409, body: { error: "This committee is already at its full size." } };
    }
    const allDocs = await committeesCollection(tx)
      .find({ _id: { $in: [...TERENA_COMMITTEE_IDS] } })
      .toArray();
    if (memberCommitteesCount(allDocs, target.memberId) >= TERENA_COMMITTEE_MAX_PER_MEMBER) {
      return {
        status: 409,
        body: {
          error: `An Assembly member may sit on at most ${TERENA_COMMITTEE_MAX_PER_MEMBER} committees at once.`,
        },
      };
    }
    const members: TerenaCommitteeMember[] = [
      ...doc.members,
      { ...target, source: "floor_leader", appointedAtTurn: input.currentTurn },
    ];
    const requests = (doc.assignmentRequests ?? []).map((request) =>
      request.status === "pending" &&
      request.committeeId === definition.id &&
      request.memberId === target.memberId
        ? { ...request, status: "granted" as const, resolvedAtTurn: input.currentTurn }
        : request
    );
    const history = [
      ...(doc.assignmentHistory ?? []),
      {
        atTurn: input.currentTurn,
        action: "appointed" as const,
        memberId: target.memberId,
        party: target.party,
        actorId: input.actorCharacterId.toHexString(),
        source: "floor_leader" as const,
      },
    ].slice(-80);
    const updated = await committeesCollection(tx).updateOne(
      {
        _id: doc._id,
        updatedAt: doc.updatedAt,
        "members.memberId": { $ne: target.memberId },
      },
      {
        $set: {
          members,
          assignmentRequests: requests,
          assignmentHistory: history,
          updatedAt: input.now,
        },
      }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "Committee membership changed. Please refresh." } };
    }
    return {
      status: 200,
      body: { message: `${target.name} was appointed to the ${definition.name} Committee.` },
    };
  });
}

export async function removeCommitteeMember(
  db: Db,
  input: {
    committeeId: string;
    actorCharacterId: ObjectId;
    memberId: string;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const target = doc.members.find((member) => member.memberId === input.memberId);
    if (!target) {
      return { status: 404, body: { error: "That member does not sit on this committee." } };
    }
    if (!(await isActiveFloorLeaderForParty(tx, input.actorCharacterId, target.party))) {
      return {
        status: 403,
        body: {
          error: "Only your party's Assembly Floor Leader may replace its committee members.",
        },
      };
    }
    const members = doc.members.filter((member) => member.memberId !== target.memberId);
    let chair = doc.chair ?? null;
    let chairHistory = doc.chairHistory ?? [];
    let chairElection = doc.chairElection ?? null;
    if (chair?.memberId === target.memberId) {
      chairHistory = [
        ...chairHistory,
        { ...chair, endedTurn: input.currentTurn, endedReason: "replaced" as const },
      ];
      chair = null;
      chairElection =
        members.length > 0 ? createChairElection(members, input.now, input.currentTurn) : null;
    }
    const history = [
      ...(doc.assignmentHistory ?? []),
      {
        atTurn: input.currentTurn,
        action: "removed" as const,
        memberId: target.memberId,
        party: target.party,
        actorId: input.actorCharacterId.toHexString(),
      },
    ].slice(-80);
    const updated = await committeesCollection(tx).updateOne(
      { _id: doc._id, updatedAt: doc.updatedAt },
      {
        $set: {
          members,
          chair,
          chairHistory: chairHistory.slice(-40),
          chairElection,
          assignmentHistory: history,
          updatedAt: input.now,
        },
      }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "Committee membership changed. Please refresh." } };
    }
    return {
      status: 200,
      body: { message: `${target.name} was removed from the ${definition.name} Committee.` },
    };
  });
}

export async function requestCommitteeAssignment(
  db: Db,
  input: {
    committeeId: string;
    characterId: ObjectId;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const roster = await loadTerenaAssemblyRoster(tx);
    const memberId = `player:${input.characterId.toHexString()}`;
    const member = roster.members.find((row) => row.memberId === memberId);
    if (!member) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member may request a committee assignment." },
      };
    }
    if (doc.members.some((row) => row.memberId === memberId)) {
      return { status: 200, body: { message: "You already sit on this committee." } };
    }
    const requests = [...(doc.assignmentRequests ?? [])];
    if (
      requests.some(
        (request) =>
          request.committeeId === definition.id &&
          request.memberId === memberId &&
          request.status === "pending"
      )
    ) {
      return { status: 200, body: { message: "Your request is already with your Floor Leader." } };
    }
    const allDocs = await committeesCollection(tx)
      .find({ _id: { $in: [...TERENA_COMMITTEE_IDS] } })
      .toArray();
    const pendingElsewhere = allDocs
      .flatMap((row) => row.assignmentRequests ?? [])
      .filter(
        (request) =>
          request.memberId === memberId &&
          request.status === "pending" &&
          request.committeeId !== definition.id
      ).length;
    if (
      memberCommitteesCount(allDocs, memberId) + pendingElsewhere >=
      TERENA_COMMITTEE_MAX_PER_MEMBER
    ) {
      return {
        status: 409,
        body: {
          error: `An Assembly member may request at most ${TERENA_COMMITTEE_MAX_PER_MEMBER} committee seats at once.`,
        },
      };
    }
    requests.push({
      id: new ObjectId().toHexString(),
      memberId,
      name: member.name,
      party: member.party,
      partyName: member.partyName,
      committeeId: definition.id,
      requestedAtTurn: input.currentTurn,
      status: "pending",
    });
    const history = [
      ...(doc.assignmentHistory ?? []),
      {
        atTurn: input.currentTurn,
        action: "requested" as const,
        memberId,
        party: member.party,
      },
    ].slice(-80);
    const updated = await committeesCollection(tx).updateOne(
      { _id: doc._id, updatedAt: doc.updatedAt },
      {
        $set: {
          assignmentRequests: requests.slice(-80),
          assignmentHistory: history,
          updatedAt: input.now,
        },
      }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "Committee records changed. Please refresh." } };
    }
    return {
      status: 200,
      body: { message: "Your committee request was sent to your party's Floor Leader." },
    };
  });
}

export async function declineCommitteeAssignmentRequest(
  db: Db,
  input: {
    committeeId: string;
    requestId: string;
    actorCharacterId: ObjectId;
    now: Date;
    currentTurn: number;
  }
): Promise<CommitteeCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const definition = committeeDefinition(input.committeeId);
    if (!definition) return { status: 404, body: { error: "Committee not found." } };
    const doc = await committeesCollection(tx).findOne({ _id: definition.id });
    if (!doc) return { status: 409, body: { error: "Committee records are not ready yet." } };
    const request = (doc.assignmentRequests ?? []).find((row) => row.id === input.requestId);
    if (!request) return { status: 404, body: { error: "Assignment request not found." } };
    if (request.status !== "pending") {
      return { status: 409, body: { error: "That request has already been resolved." } };
    }
    if (!(await isActiveFloorLeaderForParty(tx, input.actorCharacterId, request.party))) {
      return {
        status: 403,
        body: { error: "Only your party's Assembly Floor Leader may answer its requests." },
      };
    }
    const requests = doc.assignmentRequests!.map((row) =>
      row.id === request.id
        ? { ...row, status: "declined" as const, resolvedAtTurn: input.currentTurn }
        : row
    );
    const history = [
      ...(doc.assignmentHistory ?? []),
      {
        atTurn: input.currentTurn,
        action: "declined" as const,
        memberId: request.memberId,
        party: request.party,
        actorId: input.actorCharacterId.toHexString(),
      },
    ].slice(-80);
    const updated = await committeesCollection(tx).updateOne(
      { _id: doc._id, updatedAt: doc.updatedAt },
      { $set: { assignmentRequests: requests, assignmentHistory: history, updatedAt: input.now } }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "Committee records changed. Please refresh." } };
    }
    return { status: 200, body: { message: "The committee request was declined." } };
  });
}
