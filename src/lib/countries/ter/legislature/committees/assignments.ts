/**
 * Terena Assembly committee assignment commands: Floor Leader appointments,
 * replacements, member requests and refusals. Assignment authority follows
 * the standing orders in rules.ts and never belongs to Whips.
 */
import { ObjectId, type Db, type Document } from "mongodb";
import { terenaAssemblyCommitteesCollection } from "@/lib/db/repositories/terenaAssemblyCommittees";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import {
  TERENA_COMMITTEE_IDS,
  TERENA_COMMITTEE_MAX_PER_MEMBER,
  TERENA_COMMITTEE_SIZE,
  allocateCommitteeSeats,
  committeeDefinition,
} from "./rules";
import {
  createChairElection,
  isActiveFloorLeaderForParty,
  loadTerenaAssemblyRoster,
  type CommitteeCommandResult,
  type TerenaCommitteeDocument,
  type TerenaCommitteeMember,
} from "./host";

function committeesCollection(db: Db) {
  return terenaAssemblyCommitteesCollection<TerenaCommitteeDocument>(db);
}

/**
 * Membership limits span all six committee documents. Every assignment write
 * bumps one shared custody revision first, so concurrent transactions conflict
 * and retry against fresh membership counts instead of overfilling a party.
 */
async function claimCommitteeAssignmentCustody(tx: Db, now: Date): Promise<void> {
  await countryGameStatesCollection<
    Document & { _id: "TER"; terenaCommitteeAssignmentRevision?: number }
  >(tx).updateOne(
    { _id: "TER" },
    {
      $inc: { terenaCommitteeAssignmentRevision: 1 },
      $set: { updatedAt: now },
      $setOnInsert: { countryId: "TER", createdAt: now },
    },
    { upsert: true }
  );
}

/* ------------------------------------------------------------------ */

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
    await claimCommitteeAssignmentCustody(tx, input.now);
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
    await claimCommitteeAssignmentCustody(tx, input.now);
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
    await claimCommitteeAssignmentCustody(tx, input.now);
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
    await claimCommitteeAssignmentCustody(tx, input.now);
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
