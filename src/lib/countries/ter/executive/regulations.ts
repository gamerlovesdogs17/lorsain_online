/**
 * Terena executive regulations and directives. The President or a seated
 * minister may issue a regulation or administrative directive within their
 * authority. Major regulations and regulations under co-approval orders enter
 * a bounded Assembly review; human ballots are stored beside autonomous NPC
 * votes and the review host resolves the tally.
 */
import { ObjectId, type Db } from "mongodb";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { loadTerenaAssemblyRoster } from "./censure/shared";
import { readTerenaConstitutionalOrder } from "../constitutionalAmendments";
import {
  findSeatedTerenaPresident,
  isTerenaExecutiveScope,
  loadTerenaPolicyStance,
  terenaExecutivePositionName,
  type TerenaExecutiveActorKind,
} from "./shared";
import {
  readTerenaExecutiveState,
  writeTerenaExecutiveState,
  type TerenaExecutiveRegulation,
  type TerenaExecutiveRegulationKind,
  type TerenaRegulationVoteChoice,
} from "./state";
import {
  TERENA_DIRECTIVE_MAX_ACTIVE,
  TERENA_REGULATION_KINDS,
  TERENA_REGULATION_RESOLVED_LIMIT,
  terenaExecutiveTextError,
  terenaRegulationReviewEndsTurn,
  terenaRegulationReviewRule,
  terenaSeatThreshold,
} from "./rules";

export interface TerenaRegulationCommandResult {
  status: number;
  body: Record<string, unknown>;
}

function validTime(now: Date, currentTurn: number): boolean {
  return Number.isFinite(now.getTime()) && Number.isSafeInteger(currentTurn) && currentTurn >= 1;
}

export function pruneTerenaRegulations(
  regulations: TerenaExecutiveRegulation[]
): TerenaExecutiveRegulation[] {
  const underReview = regulations.filter((row) => row.status === "under_review");
  const others = regulations.filter((row) => row.status !== "under_review");
  const keepOthers = Math.max(0, TERENA_REGULATION_RESOLVED_LIMIT - underReview.length);
  return [...underReview, ...others.slice(-keepOthers)];
}

async function actorMayIssue(
  tx: Db,
  actor: { id: ObjectId; kind: TerenaExecutiveActorKind },
  scope: string
): Promise<{
  allowed: boolean;
  name: string;
  party: string | null;
  stance: Awaited<ReturnType<typeof loadTerenaPolicyStance>>["stance"];
}> {
  const president = await findSeatedTerenaPresident(tx, actor);
  if (president) {
    const profile = await loadTerenaPolicyStance(tx, actor);
    return {
      allowed: true,
      name: president.characterName ?? "President",
      party: president.party ?? profile.party,
      stance: profile.stance,
    };
  }
  if (scope === "president") {
    return { allowed: false, name: "", party: null, stance: null };
  }
  const seat = await cabinetMembersCollection(tx).findOne({
    countryId: "TER",
    positionId: scope,
    ...(actor.kind === "npp"
      ? { isNPP: true, nppId: actor.id }
      : { characterId: actor.id, isNPP: { $ne: true } }),
  });
  if (!seat) return { allowed: false, name: "", party: null, stance: null };
  const profile = await loadTerenaPolicyStance(tx, actor);
  return {
    allowed: true,
    name: seat.characterName,
    party: seat.party ?? profile.party,
    stance: profile.stance,
  };
}

export async function issueTerenaRegulation(
  db: Db,
  input: {
    actorId: ObjectId;
    actorKind: TerenaExecutiveActorKind;
    kind: TerenaExecutiveRegulationKind;
    title: string;
    text: string;
    legalBasis: string;
    scope: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaRegulationCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid regulation issuance time." } };
  }
  if (!TERENA_REGULATION_KINDS.includes(input.kind)) {
    return { status: 400, body: { error: "Unknown executive instrument kind." } };
  }
  if (!isTerenaExecutiveScope(input.scope)) {
    return { status: 400, body: { error: "Unknown executive scope." } };
  }
  const textError = terenaExecutiveTextError(input);
  if (textError) return { status: 400, body: { error: textError } };
  const title = input.title.trim();
  const text = input.text.trim();
  const legalBasis = input.legalBasis.trim();
  return withAtomicStatusResult(db, async (tx) => {
    const actor = { id: input.actorId, kind: input.actorKind };
    const issuer = await actorMayIssue(tx, actor, input.scope);
    if (!issuer.allowed) {
      return {
        status: 403,
        body: {
          error:
            input.scope === "president"
              ? "Only the seated President may issue instruments for the presidency."
              : "Only the seated President or the minister holding that office may issue this instrument.",
        },
      };
    }
    const order = await readTerenaConstitutionalOrder(tx);
    const reviewRule = terenaRegulationReviewRule(order, input.kind);
    if (!reviewRule.allowed) {
      return {
        status: 409,
        body: { error: "The constitutional order does not allow this kind of regulation." },
      };
    }
    const state = await readTerenaExecutiveState(tx);
    if (input.kind === "directive") {
      const activeDirectives = state.regulations.filter(
        (row) => row.kind === "directive" && row.status === "effective" && row.scope === input.scope
      ).length;
      if (activeDirectives >= TERENA_DIRECTIVE_MAX_ACTIVE) {
        return {
          status: 409,
          body: {
            error: `This office already has ${TERENA_DIRECTIVE_MAX_ACTIVE} active directives. Revoke one before issuing another.`,
          },
        };
      }
    }
    const requiresReview = reviewRule.requiresAssemblyReview;
    const roster = requiresReview ? await loadTerenaAssemblyRoster(tx) : null;
    const totalSeats = roster?.totalSeats ?? null;
    const seatsRequired =
      requiresReview && totalSeats !== null
        ? terenaSeatThreshold(totalSeats, reviewRule.annulFraction)
        : null;
    const regulation: TerenaExecutiveRegulation = {
      _id: new ObjectId(),
      kind: input.kind,
      title,
      text,
      legalBasis,
      scope: input.scope,
      issuerKind: input.actorKind,
      issuerId: input.actorId,
      issuerName: issuer.name,
      issuerParty: issuer.party,
      issuerStance: issuer.stance,
      issuedTurn: input.currentTurn,
      issuedAt: input.now,
      status: requiresReview ? "under_review" : "effective",
      reviewEndsTurn: requiresReview ? terenaRegulationReviewEndsTurn(input.currentTurn) : null,
      seatsRequired,
      totalSeatsAtIssue: totalSeats,
      votes: {},
      tally: null,
      decidedTurn: requiresReview ? null : input.currentTurn,
      decidedAt: requiresReview ? null : input.now,
      revokedTurn: null,
      revokedAt: null,
    };
    state.regulations = pruneTerenaRegulations([...state.regulations, regulation]);
    state.revision += 1;
    await writeTerenaExecutiveState(tx, state, input.now);
    return {
      status: 201,
      body: {
        message: requiresReview
          ? `${regulation.title} was issued and entered Assembly review through turn ${regulation.reviewEndsTurn}.`
          : `${regulation.title} was issued and took effect.`,
        regulationId: regulation._id.toHexString(),
        kind: regulation.kind,
        scope: input.scope,
        scopeName:
          input.scope === "president" ? "Presidency" : terenaExecutivePositionName(input.scope),
        status: regulation.status,
        requiresAssemblyReview: requiresReview,
        reviewEndsTurn: regulation.reviewEndsTurn,
        seatsRequired: regulation.seatsRequired,
      },
    };
  });
}

export async function castTerenaRegulationVote(
  db: Db,
  input: {
    characterId: ObjectId;
    regulationId: ObjectId;
    choice: TerenaRegulationVoteChoice;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaRegulationCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid review vote time." } };
  }
  if (!["annul", "uphold", "abstain"].includes(input.choice)) {
    return { status: 400, body: { error: "Unknown review vote." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const state = await readTerenaExecutiveState(tx);
    const regulation = state.regulations.find((row) => row._id.equals(input.regulationId));
    if (!regulation) return { status: 404, body: { error: "Regulation not found." } };
    if (regulation.status !== "under_review") {
      return { status: 409, body: { error: "This regulation is not under Assembly review." } };
    }
    if (regulation.reviewEndsTurn !== null && input.currentTurn >= regulation.reviewEndsTurn) {
      return { status: 409, body: { error: "Voting on this regulation has closed." } };
    }
    const roster = await loadTerenaAssemblyRoster(tx);
    const key = `player:${input.characterId.toHexString()}`;
    const voter = roster.byIdentity.get(key);
    if (!voter || voter.kind !== "human" || voter.eligibleSeats < 1) {
      return {
        status: 403,
        body: {
          error: "Only a seated Assembly member with active duties may vote on regulations.",
        },
      };
    }
    const existing = regulation.votes[key];
    if (existing) {
      if (existing.choice === input.choice) {
        return {
          status: 200,
          body: {
            message: "Your review vote is already recorded.",
            regulationId: input.regulationId.toHexString(),
            choice: input.choice,
            recorded: false,
          },
        };
      }
      return { status: 409, body: { error: "You have already voted on this regulation." } };
    }
    regulation.votes[key] = {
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
        message: "Your review vote was recorded.",
        regulationId: input.regulationId.toHexString(),
        choice: input.choice,
        recorded: true,
      },
    };
  });
}

export async function revokeTerenaRegulation(
  db: Db,
  input: {
    actorId: ObjectId;
    actorKind: TerenaExecutiveActorKind;
    regulationId: ObjectId;
    reason?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaRegulationCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid revocation time." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const president = await findSeatedTerenaPresident(tx, {
      id: input.actorId,
      kind: input.actorKind,
    });
    const state = await readTerenaExecutiveState(tx);
    const regulation = state.regulations.find((row) => row._id.equals(input.regulationId));
    if (!regulation) return { status: 404, body: { error: "Regulation not found." } };
    const isIssuer =
      regulation.issuerKind === input.actorKind && regulation.issuerId.equals(input.actorId);
    if (!president && !isIssuer) {
      return {
        status: 403,
        body: {
          error: "Only the President or the issuing officeholder may revoke this instrument.",
        },
      };
    }
    if (regulation.status === "annulled" || regulation.status === "revoked") {
      return { status: 409, body: { error: "This instrument is no longer in force." } };
    }
    regulation.status = "revoked";
    regulation.revokedTurn = input.currentTurn;
    regulation.revokedAt = input.now;
    state.revision += 1;
    await writeTerenaExecutiveState(tx, state, input.now);
    return {
      status: 200,
      body: {
        message: `${regulation.title} was revoked.`,
        regulationId: regulation._id.toHexString(),
      },
    };
  });
}
