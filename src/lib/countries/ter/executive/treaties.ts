/**
 * Terena treaty approval workflow. The seated President proposes a treaty;
 * whether it goes to the Assembly depends on the operative treaty approval
 * rule. Human Assembly ballots and autonomous NPC votes are stored on the
 * durable treaty record and resolved by the executive lifecycle host.
 */
import { ObjectId, type Db } from "mongodb";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { loadTerenaAssemblyRoster } from "./censure/shared";
import { readTerenaConstitutionalOrder } from "../constitutionalAmendments";
import {
  findSeatedTerenaPresident,
  loadTerenaPolicyStance,
  type TerenaExecutiveActorKind,
} from "./shared";
import {
  readTerenaExecutiveState,
  writeTerenaExecutiveState,
  type TerenaTreaty,
  type TerenaTreatyCategory,
  type TerenaTreatyVoteChoice,
} from "./state";
import {
  TERENA_TREATY_CATEGORIES,
  TERENA_TREATY_RESOLVED_LIMIT,
  terenaTreatyProcedure,
  terenaTreatyTextError,
} from "./rules";

export interface TerenaTreatyCommandResult {
  status: number;
  body: Record<string, unknown>;
}

function validTime(now: Date, currentTurn: number): boolean {
  return Number.isFinite(now.getTime()) && Number.isSafeInteger(currentTurn) && currentTurn >= 1;
}

export function pruneTerenaTreaties(treaties: TerenaTreaty[]): TerenaTreaty[] {
  const voting = treaties.filter((row) => row.status === "voting");
  const others = treaties.filter((row) => row.status !== "voting");
  const keepOthers = Math.max(0, TERENA_TREATY_RESOLVED_LIMIT - voting.length);
  return [...voting, ...others.slice(-keepOthers)];
}

export async function proposeTerenaTreaty(
  db: Db,
  input: {
    actorId: ObjectId;
    actorKind: TerenaExecutiveActorKind;
    title: string;
    summary: string;
    partner: string;
    category: TerenaTreatyCategory;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaTreatyCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid treaty proposal time." } };
  }
  if (!TERENA_TREATY_CATEGORIES.includes(input.category)) {
    return { status: 400, body: { error: "Unknown treaty category." } };
  }
  const textError = terenaTreatyTextError(input);
  if (textError) return { status: 400, body: { error: textError } };
  const title = input.title.trim();
  const summary = input.summary.trim();
  const partner = input.partner.trim();
  return withAtomicStatusResult(db, async (tx) => {
    const president = await findSeatedTerenaPresident(tx, {
      id: input.actorId,
      kind: input.actorKind,
    });
    if (!president) {
      return { status: 403, body: { error: "Only the seated President may propose treaties." } };
    }
    const state = await readTerenaExecutiveState(tx);
    const duplicate = state.treaties.find(
      (row) =>
        row.status === "voting" &&
        row.partner.toLowerCase() === partner.toLowerCase() &&
        row.title.toLowerCase() === title.toLowerCase()
    );
    if (duplicate) {
      return {
        status: 409,
        body: {
          error: "A treaty with this partner and title is already before the Assembly.",
          treatyId: duplicate._id.toHexString(),
        },
      };
    }
    const order = await readTerenaConstitutionalOrder(tx);
    const roster = await loadTerenaAssemblyRoster(tx);
    const procedure = terenaTreatyProcedure(order, roster.totalSeats, input.currentTurn);
    const profile = await loadTerenaPolicyStance(tx, {
      id: input.actorId,
      kind: input.actorKind,
    });
    const treaty: TerenaTreaty = {
      _id: new ObjectId(),
      title,
      summary,
      partner,
      category: input.category,
      status: procedure.requiresAssemblyApproval ? "voting" : "ratified",
      proposedByKind: input.actorKind,
      proposedById: input.actorId,
      proposedByName: president.characterName ?? "President",
      proposedByParty: president.party ?? profile.party,
      proposedByStance: profile.stance,
      proposedTurn: input.currentTurn,
      proposedAt: input.now,
      requiresAssemblyApproval: procedure.requiresAssemblyApproval,
      votingStartsTurn: procedure.votingStartsTurn,
      votingEndsTurn: procedure.votingEndsTurn,
      seatsRequired: procedure.seatsRequired,
      totalSeatsAtProposal: procedure.requiresAssemblyApproval ? roster.totalSeats : null,
      votes: {},
      tally: null,
      decidedTurn: procedure.requiresAssemblyApproval ? null : input.currentTurn,
      decidedAt: procedure.requiresAssemblyApproval ? null : input.now,
      withdrawalReason: null,
      withdrawnTurn: null,
    };
    state.treaties = pruneTerenaTreaties([...state.treaties, treaty]);
    state.revision += 1;
    await writeTerenaExecutiveState(tx, state, input.now);
    return {
      status: 201,
      body: {
        message: procedure.requiresAssemblyApproval
          ? `${title} was proposed to the Assembly for ratification through turn ${procedure.votingEndsTurn}.`
          : `${title} was ratified under the President's treaty authority.`,
        treatyId: treaty._id.toHexString(),
        status: treaty.status,
        requiresAssemblyApproval: procedure.requiresAssemblyApproval,
        votingStartsTurn: treaty.votingStartsTurn,
        votingEndsTurn: treaty.votingEndsTurn,
        seatsRequired: treaty.seatsRequired,
      },
    };
  });
}

export async function castTerenaTreatyVote(
  db: Db,
  input: {
    characterId: ObjectId;
    treatyId: ObjectId;
    choice: TerenaTreatyVoteChoice;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaTreatyCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid treaty vote time." } };
  }
  if (!["ratify", "reject", "abstain"].includes(input.choice)) {
    return { status: 400, body: { error: "Unknown treaty vote." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const state = await readTerenaExecutiveState(tx);
    const treaty = state.treaties.find((row) => row._id.equals(input.treatyId));
    if (!treaty) return { status: 404, body: { error: "Treaty not found." } };
    if (treaty.status !== "voting") {
      return { status: 409, body: { error: "This treaty is not open for Assembly ratification." } };
    }
    if (treaty.votingEndsTurn !== null && input.currentTurn >= treaty.votingEndsTurn) {
      return { status: 409, body: { error: "Voting on this treaty has closed." } };
    }
    const roster = await loadTerenaAssemblyRoster(tx);
    const key = `player:${input.characterId.toHexString()}`;
    const voter = roster.byIdentity.get(key);
    if (!voter || voter.kind !== "human" || voter.eligibleSeats < 1) {
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may vote on treaties." },
      };
    }
    const existing = treaty.votes[key];
    if (existing) {
      if (existing.choice === input.choice) {
        return {
          status: 200,
          body: {
            message: "Your treaty vote is already recorded.",
            treatyId: input.treatyId.toHexString(),
            choice: input.choice,
            recorded: false,
          },
        };
      }
      return { status: 409, body: { error: "You have already voted on this treaty." } };
    }
    treaty.votes[key] = {
      choice: input.choice,
      voterKind: "human",
      voterName: voter.name,
      ...(voter.party !== "independent" ? { party: voter.party } : {}),
      seats: voter.seats,
      castTurn: input.currentTurn,
      castAt: input.now,
    };
    state.revision += 1;
    await writeTerenaExecutiveState(tx, state, input.now);
    return {
      status: 200,
      body: {
        message: "Your treaty vote was recorded.",
        treatyId: input.treatyId.toHexString(),
        choice: input.choice,
        recorded: true,
      },
    };
  });
}

export async function withdrawTerenaTreaty(
  db: Db,
  input: {
    actorId: ObjectId;
    actorKind: TerenaExecutiveActorKind;
    treatyId: ObjectId;
    reason?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaTreatyCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid treaty withdrawal time." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const president = await findSeatedTerenaPresident(tx, {
      id: input.actorId,
      kind: input.actorKind,
    });
    if (!president) {
      return { status: 403, body: { error: "Only the seated President may withdraw a treaty." } };
    }
    const state = await readTerenaExecutiveState(tx);
    const treaty = state.treaties.find((row) => row._id.equals(input.treatyId));
    if (!treaty) return { status: 404, body: { error: "Treaty not found." } };
    if (treaty.status !== "voting") {
      return {
        status: 409,
        body: { error: "Only a treaty awaiting ratification can be withdrawn." },
      };
    }
    treaty.status = "withdrawn";
    treaty.withdrawnTurn = input.currentTurn;
    treaty.withdrawalReason = input.reason?.trim().slice(0, 240) || null;
    treaty.decidedTurn = input.currentTurn;
    treaty.decidedAt = input.now;
    state.revision += 1;
    await writeTerenaExecutiveState(tx, state, input.now);
    return {
      status: 200,
      body: {
        message: `${treaty.title} was withdrawn from Assembly consideration.`,
        treatyId: treaty._id.toHexString(),
      },
    };
  });
}
