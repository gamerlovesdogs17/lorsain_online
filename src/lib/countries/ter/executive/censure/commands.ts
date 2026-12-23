/**
 * Terena ministerial censure commands: file a motion and cast a human vote.
 * Each command runs in its own atomic transaction with server-side eligibility
 * and custody checks. Human ballots are never overwritten by the NPC host.
 */
import { ObjectId, type Db } from "mongodb";
import type { TerenaCensureMotion } from "@/lib/db/types/terenaCensure";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { terenaCensureMotionsCollection } from "@/lib/db/repositories/terenaCensureMotions";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import {
  cabinetHolderKind,
  loadTerenaAssemblyRoster,
  targetSnapshotOf,
  terenaCensurePositionExists,
  terenaCensurePositionName,
} from "./shared";
import {
  TERENA_CENSURE_DEBATE_TURNS,
  TERENA_CENSURE_VOTING_TURNS,
  terenaCensureSeatsRequired,
  type TerenaCensureChoice,
} from "./rules";

export interface TerenaCensureCommandResult {
  status: number;
  body: Record<string, unknown>;
}

function validTime(now: Date, currentTurn: number): boolean {
  return Number.isFinite(now.getTime()) && Number.isSafeInteger(currentTurn) && currentTurn >= 1;
}

export async function fileTerenaCensureMotion(
  db: Db,
  input: {
    characterId: ObjectId;
    positionId: string;
    statement?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaCensureCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid censure filing time." } };
  }
  if (!terenaCensurePositionExists(input.positionId)) {
    return { status: 400, body: { error: "Unknown ministerial office." } };
  }
  const statement = input.statement?.trim().slice(0, 500) || undefined;
  return withAtomicStatusResult(db, async (tx) => {
    const roster = await loadTerenaAssemblyRoster(tx);
    const filer = roster.byIdentity.get(`player:${input.characterId.toHexString()}`);
    if (!filer || filer.kind !== "human" || filer.eligibleSeats < 1) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may file censure." },
      };
    }
    const member = await cabinetMembersCollection(tx).findOne({
      countryId: "TER",
      positionId: input.positionId,
    });
    if (!member) {
      return { status: 409, body: { error: "That ministerial office is vacant." } };
    }
    const touched = await cabinetMembersCollection(tx).updateOne(
      { _id: member._id, countryId: "TER", positionId: input.positionId },
      { $set: { updatedAt: input.now } }
    );
    if (touched.matchedCount !== 1) {
      return { status: 409, body: { error: "The cabinet changed. Please refresh." } };
    }
    const open = await terenaCensureMotionsCollection(tx).findOne({
      countryId: "TER",
      "target.positionId": input.positionId,
      status: { $in: ["debating", "voting"] },
    });
    if (open) {
      return {
        status: 409,
        body: {
          error: "A censure motion against this minister is already before the Assembly.",
          motionId: open._id.toHexString(),
        },
      };
    }
    const recentFailed = await terenaCensureMotionsCollection(tx).findOne(
      {
        countryId: "TER",
        "target.positionId": input.positionId,
        status: "failed",
        retryAfterTurn: { $gt: input.currentTurn },
      },
      { sort: { resolvedTurn: -1, _id: -1 } }
    );
    if (recentFailed?.retryAfterTurn) {
      return {
        status: 409,
        body: {
          error: `The Assembly may not file another censure motion against this office until turn ${recentFailed.retryAfterTurn}.`,
          retryAfterTurn: recentFailed.retryAfterTurn,
        },
      };
    }
    const target = targetSnapshotOf(member);
    const debateEndsTurn = input.currentTurn + TERENA_CENSURE_DEBATE_TURNS;
    const votingStartsTurn = debateEndsTurn;
    const votingEndsTurn = votingStartsTurn + TERENA_CENSURE_VOTING_TURNS;
    const motionId = new ObjectId();
    const seatsRequired = terenaCensureSeatsRequired(roster.totalSeats);
    const motion: TerenaCensureMotion = {
      _id: motionId,
      countryId: "TER",
      status: "debating",
      target,
      filedByCharacterId: input.characterId,
      filedByName: filer.name,
      ...(filer.party !== "independent" ? { filedByParty: filer.party } : {}),
      filedTurn: input.currentTurn,
      ...(statement ? { statement } : {}),
      debateEndsTurn,
      votingStartsTurn,
      votingEndsTurn,
      actionRevision: 0,
      votes: {},
      totalSeatsAtFiling: roster.totalSeats,
      seatsRequiredAtFiling: seatsRequired,
      retryAfterTurn: null,
      cancelReason: null,
      resolvedTurn: null,
      resolvedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    };
    await terenaCensureMotionsCollection(tx).insertOne(motion);
    return {
      status: 201,
      body: {
        message: `Censure motion filed against ${member.characterName}, ${terenaCensurePositionName(member.positionId)}. Debate runs through turn ${debateEndsTurn}; voting opens on turn ${votingStartsTurn}.`,
        motionId: motionId.toHexString(),
        status: motion.status,
        debateEndsTurn,
        votingStartsTurn,
        votingEndsTurn,
        holderKind: cabinetHolderKind(member),
      },
    };
  });
}

export async function castTerenaCensureVote(
  db: Db,
  input: {
    characterId: ObjectId;
    motionId: ObjectId;
    choice: TerenaCensureChoice;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaCensureCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid censure vote time." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const motion = await terenaCensureMotionsCollection(tx).findOne({
      _id: input.motionId,
      countryId: "TER",
    });
    if (!motion) return { status: 404, body: { error: "Censure motion not found." } };
    if (motion.status === "debating") {
      return {
        status: 409,
        body: {
          error:
            input.currentTurn < motion.votingStartsTurn
              ? "Debate on this censure motion is still open."
              : "Voting on this censure motion is closed.",
        },
      };
    }
    if (motion.status !== "voting") {
      return { status: 409, body: { error: "This censure motion has already been decided." } };
    }
    if (input.currentTurn < motion.votingStartsTurn || input.currentTurn >= motion.votingEndsTurn) {
      return { status: 409, body: { error: "Voting is not open for this censure motion." } };
    }
    const roster = await loadTerenaAssemblyRoster(tx);
    const voterKey = `player:${input.characterId.toHexString()}`;
    const voter = roster.byIdentity.get(voterKey);
    if (!voter || voter.kind !== "human" || voter.eligibleSeats < 1) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may vote on censure." },
      };
    }
    const existing = motion.votes?.[voterKey];
    if (existing) {
      if (existing.choice === input.choice) {
        return {
          status: 200,
          body: {
            message: "Your vote is already recorded.",
            motionId: input.motionId.toHexString(),
            choice: input.choice,
            recorded: false,
          },
        };
      }
      return { status: 409, body: { error: "You have already voted on this censure motion." } };
    }
    const vote = {
      choice: input.choice,
      voterKind: "human" as const,
      voterName: voter.name,
      ...(voter.party !== "independent" ? { party: voter.party } : {}),
      seats: voter.seats,
      castTurn: input.currentTurn,
      castAt: input.now,
    };
    const updated = await terenaCensureMotionsCollection(tx).updateOne(
      {
        _id: input.motionId,
        countryId: "TER",
        status: "voting",
        actionRevision: motion.actionRevision,
      },
      {
        $set: { [`votes.${voterKey}`]: vote, updatedAt: input.now },
        $inc: { actionRevision: 1 },
      }
    );
    if (updated.matchedCount !== 1) {
      return { status: 409, body: { error: "The censure motion changed. Please refresh." } };
    }
    return {
      status: 200,
      body: {
        message: "Your censure vote was recorded.",
        motionId: input.motionId.toHexString(),
        choice: input.choice,
        recorded: true,
      },
    };
  });
}
