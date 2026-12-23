import { ObjectId, type Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyCivicEvent,
  CivilSocietyMembership,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyCivicEventsCollection,
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { loadCivilSocietyConstitution, organizationAlignmentWithGovernment } from "../constitution";
import {
  CIVIL_SOCIETY_EVENT_CAPACITY_COST,
  CIVIL_SOCIETY_EVENT_MAX_DURATION,
  CIVIL_SOCIETY_EVENT_MIN_DURATION,
  clamp,
} from "../rules";
import {
  chargeCharacterAction,
  cleanTitle,
  fail,
  hasBlockedWords,
  isLeader,
  MAX_CIVIC_EVENT_DURATION,
  resolveOrganizationBySlug,
  runCharacterPayment,
  type CivilSocietyCommandResult,
} from "./common";

export async function createCivicEvent(
  db: Db,
  character: Character,
  slug: string,
  input: {
    kind: CivilSocietyCivicEvent["kind"];
    title: string;
    description: string;
    issueId?: string;
    regionIds?: string[];
    durationTurns?: number;
    paidPromotion?: boolean;
  }
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (!isLeader(org, character._id)) {
    return fail(403, "Only the organization's leader can organize a public event.");
  }
  if (!(await chargeCharacterAction(character, 2)))
    return fail(400, "Organizing an event requires 2 actions.");
  const title = cleanTitle(input.title, 140);
  const description = cleanTitle(input.description, 900);
  if (title.length < 5) return fail(400, "Event title must be at least 5 characters.");
  if (hasBlockedWords(`${title} ${description}`))
    return fail(400, "Event text contains prohibited language.");
  const issueId =
    input.issueId && org.issueIds.includes(input.issueId) ? input.issueId : org.issueIds[0];
  const kind = input.kind;
  const minDuration = CIVIL_SOCIETY_EVENT_MIN_DURATION[kind];
  const maxDuration = Math.min(MAX_CIVIC_EVENT_DURATION, CIVIL_SOCIETY_EVENT_MAX_DURATION[kind]);
  const duration = clamp(Math.round(input.durationTurns ?? minDuration), minDuration, maxDuration);
  const capacityCost = CIVIL_SOCIETY_EVENT_CAPACITY_COST[kind];
  if (org.capacity < capacityCost) {
    return fail(
      400,
      "The organization does not have enough organizing capacity for this event yet."
    );
  }
  const moneyCost = input.paidPromotion ? 500 : 0;
  if (moneyCost > 0 && org.treasury < moneyCost) {
    return fail(400, "The organization treasury cannot cover the optional paid promotion.");
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const constitution = await loadCivilSocietyConstitution(db);
  const alignment = await organizationAlignmentWithGovernment(db, org, constitution.governingLean);
  const needsPermit =
    (kind === "protest" || kind === "demonstration") &&
    constitution.civilRule.permitRequiredForProtest
      ? true
      : (kind === "campaign" || kind === "petition") &&
        constitution.civilRule.permitRequiredForCampaign;
  let permitStatus: CivilSocietyCivicEvent["permitStatus"] = "not_required";
  let permitNote: string | undefined;
  let blocked = false;
  if (needsPermit) {
    if (constitution.civilRule.mode === "restricted_political_expression" && alignment < -0.15) {
      permitStatus = "denied";
      permitNote =
        "The permit was refused because the action criticizes the governing order under the restricted expression regime.";
      blocked = true;
    } else if (constitution.civilRule.mode === "restricted_political_expression") {
      permitStatus = "granted";
      permitNote = "A permit was granted after review under the restricted expression regime.";
    } else {
      permitStatus = "granted";
      permitNote = "A permit was granted under the security-qualified assembly rules.";
    }
  }
  const regionIds = [
    ...new Set(input.regionIds?.length ? input.regionIds : org.regionIds.slice(0, 3)),
  ].slice(0, 6);
  const baseParticipants = Math.max(
    20,
    Math.min(
      60000,
      Math.round(
        Math.sqrt(Math.max(1, org.baseConstituents + org.explicitMemberCount * 500)) * 0.9 +
          org.explicitMemberCount * 12 +
          org.capacity * 18
      )
    )
  );
  const eventId = new ObjectId();
  const event: CivilSocietyCivicEvent = {
    _id: eventId,
    orgId: org._id,
    orgName: org.name,
    countryId: "TER",
    kind,
    title,
    description: description || `${org.name} organized this ${kind.replace(/_/g, " ")}.`,
    issueId,
    regionIds,
    status: blocked ? "blocked" : "active",
    startTurn: turn,
    durationTurns: duration,
    endTurn: turn + duration,
    plannedParticipants: baseParticipants,
    actualParticipants: blocked ? 0 : baseParticipants + (moneyCost > 0 ? 50 : 0),
    participantCharacterIds: [character._id],
    capacityCost,
    moneyCost,
    evidenceRefs: [`org:${org.canonicalId}`, `issue:${issueId ?? "general"}`],
    permitStatus,
    ...(permitNote ? { permitNote } : {}),
    ...(blocked ? { outcomeSummary: permitNote ?? "The event was blocked before it began." } : {}),
    createdByKind: "character",
    createdById: character._id.toHexString(),
    createdByName: character.name,
    createdTurn: turn,
    updatedAt: now,
  };
  const spent = await runCharacterPayment(db, character, 0, 2, async (tx) => {
    const orgUpdate = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(
      tx
    ).updateOne(
      {
        _id: org._id,
        capacity: { $gte: capacityCost },
        ...(moneyCost > 0 ? { treasury: { $gte: moneyCost } } : {}),
      },
      {
        $inc: { capacity: -capacityCost, ...(moneyCost > 0 ? { treasury: -moneyCost } : {}) },
        $set: { lastActionTurn: turn, updatedAt: now },
      }
    );
    if (orgUpdate.modifiedCount === 0) {
      throw new Error("ORG_RESOURCE_CHANGED");
    }
    await civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(tx).insertOne(event);
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: new ObjectId(),
      orgId: org._id,
      countryId: "TER",
      kind: "public_statement",
      targetKind: "government",
      targetName: org.name,
      stance: alignment < -0.1 ? "oppose" : alignment > 0.1 ? "support" : "neutral",
      issueId,
      turn,
      active: true,
      expiresTurn: turn + duration + 2,
      note: `${org.name} announced ${kind} "${title}".`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      evidenceRefs: [`event:${eventId.toHexString()}`],
      createdAt: now,
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "ORG_RESOURCE_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "The organization's resources changed. Reload and try again.",
      };
    }
    throw error;
  });
  if (!spent.ok) return fail(spent.status, spent.error);
  return {
    ok: true,
    status: 201,
    eventId: eventId.toHexString(),
    statusLabel: event.status,
    permitStatus: event.permitStatus,
    outcomeSummary: event.outcomeSummary,
    participants: event.actualParticipants,
  };
}

export async function rsvpCivicEvent(
  db: Db,
  character: Character,
  eventId: string
): Promise<CivilSocietyCommandResult> {
  if (!isTerenaCountry(character.countryId))
    return fail(403, "Only Terena characters can attend Terena civic events.");
  if (!ObjectId.isValid(eventId)) return fail(400, "Invalid event.");
  const event = await civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db).findOne({
    _id: new ObjectId(eventId),
    countryId: "TER",
  });
  if (!event) return fail(404, "Event not found.");
  if (event.status !== "active" && event.status !== "planned") {
    return fail(400, "This event is not open for participation.");
  }
  if (event.participantCharacterIds.some((id) => id.equals(character._id))) {
    return fail(409, "You are already recorded as a participant.");
  }
  if (!(await chargeCharacterAction(character, 1)))
    return fail(400, "Participating requires 1 action.");
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const joined = await runCharacterPayment(db, character, 0, 1, async (tx) => {
    const result = await civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(tx).updateOne(
      { _id: event._id, status: event.status, participantCharacterIds: { $ne: character._id } },
      {
        $push: { participantCharacterIds: character._id },
        $inc: { actualParticipants: 1 },
        $set: { updatedAt: now },
      }
    );
    if (result.modifiedCount === 0) throw new Error("EVENT_CHANGED");
    await civilSocietyMembershipsCollection<CivilSocietyMembership>(tx).updateOne(
      { orgId: event.orgId, memberKind: "character", memberId: character._id, status: "active" },
      { $inc: { participationScore: 1 }, $set: { updatedAt: now } }
    );
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "EVENT_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "You already joined this event or it changed.",
      };
    }
    throw error;
  });
  if (!joined.ok) return fail(joined.status, joined.error);
  return {
    ok: true,
    status: 200,
    eventId,
    participants: event.actualParticipants + 1,
    turn,
  };
}

export function serializeEvent(event: CivilSocietyCivicEvent) {
  return {
    id: event._id.toHexString(),
    orgId: event.orgId.toHexString(),
    orgName: event.orgName,
    kind: event.kind,
    title: event.title,
    description: event.description,
    issueId: event.issueId,
    regionIds: event.regionIds,
    status: event.status,
    startTurn: event.startTurn,
    durationTurns: event.durationTurns,
    endTurn: event.endTurn,
    plannedParticipants: event.plannedParticipants,
    actualParticipants: event.actualParticipants,
    capacityCost: event.capacityCost,
    moneyCost: event.moneyCost,
    permitStatus: event.permitStatus,
    permitNote: event.permitNote,
    outcomeSummary: event.outcomeSummary,
    effects: event.effects,
    createdByName: event.createdByName,
    createdTurn: event.createdTurn,
  };
}
