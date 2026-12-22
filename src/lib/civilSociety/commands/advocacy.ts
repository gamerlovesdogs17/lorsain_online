import { ObjectId, type Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyMembership,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { billsCollection } from "@/lib/db/repositories/bills";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { evaluateOrgBillStance } from "../rules";
import {
  chargeCharacterAction,
  cleanTitle,
  fail,
  isLeader,
  resolveOrganizationBySlug,
  runCharacterPayment,
  upsertRelationship,
  type CivilSocietyCommandResult,
} from "./common";

export async function recordBillAdvocacy(
  db: Db,
  character: Character,
  slug: string,
  billId: string
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (!isLeader(org, character._id))
    return fail(403, "Only the organization's leader can issue a bill position.");
  if (!ObjectId.isValid(billId)) return fail(400, "Invalid bill.");
  const bill = await billsCollection(db).findOne({ _id: new ObjectId(billId), countryId: "TER" });
  if (!bill) return fail(404, "Bill not found.");
  if (!(await chargeCharacterAction(character, 1))) return fail(400, "Advocacy requires 1 action.");
  if (org.capacity < 8) return fail(400, "The organization needs at least 8 organizing capacity.");
  const evaluation = evaluateOrgBillStance(org, bill);
  if (evaluation.issueIds.length === 0) {
    return fail(400, "This bill does not touch one of the organization's priority issues.");
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const existing = await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(db).findOne({
    orgId: org._id,
    countryId: "TER",
    kind: { $in: ["bill_stance", "legislative_recommendation"] },
    targetKind: "bill",
    targetId: billId,
    turn,
  });
  if (existing)
    return fail(409, "This organization already took a position on this bill this turn.");
  const kind = evaluation.stance === "support" ? "legislative_recommendation" : "bill_stance";
  const note =
    evaluation.stance === "support"
      ? `${org.name} recommends support for "${bill.title ?? "the bill"}" based on its recorded priorities.`
      : evaluation.stance === "oppose"
        ? `${org.name} opposes "${bill.title ?? "the bill"}" based on its recorded priorities.`
        : `${org.name} takes a conditional position on "${bill.title ?? "the bill"}" pending detailed terms.`;
  const sponsorId = bill.sponsorId ? String(bill.sponsorId) : undefined;
  const relationships = sponsorId
    ? upsertRelationship(org, {
        subjectKind: "character",
        subjectId: sponsorId,
        subjectName: bill.sponsorName ?? "Bill sponsor",
        delta: evaluation.stance === "support" ? 2 : evaluation.stance === "oppose" ? -1 : 0,
        turn,
      })
    : org.relationships;
  const advocacyId = new ObjectId();
  const spent = await runCharacterPayment(db, character, 0, 1, async (tx) => {
    const orgUpdate = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(
      tx
    ).updateOne(
      { _id: org._id, capacity: { $gte: 8 } },
      {
        $inc: { capacity: -8 },
        $set: {
          lastActionTurn: turn,
          ...(relationships ? { relationships } : {}),
          updatedAt: now,
        },
      }
    );
    if (orgUpdate.modifiedCount === 0) throw new Error("ORG_RESOURCE_CHANGED");
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: advocacyId,
      orgId: org._id,
      countryId: "TER",
      kind,
      targetKind: "bill",
      targetId: billId,
      targetName: bill.title ?? "Legislation",
      stance: evaluation.stance,
      issueId: evaluation.issueIds[0],
      turn,
      active: true,
      expiresTurn: turn + 8,
      note,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      evidenceRefs: [`bill:${billId}`, `issue:${evaluation.issueIds[0]}`],
      createdAt: now,
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "ORG_RESOURCE_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "The organization changed. Reload and try again.",
      };
    }
    throw error;
  });
  if (!spent.ok) return fail(spent.status, spent.error);
  return {
    ok: true,
    status: 201,
    advocacyId: advocacyId.toHexString(),
    stance: evaluation.stance,
    note,
  };
}

export async function recordMeeting(
  db: Db,
  character: Character,
  slug: string,
  input: { targetKind: "character" | "npp"; targetId: string; note?: string; issueId?: string }
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (!isLeader(org, character._id))
    return fail(403, "Only the organization's leader can meet with officials.");
  if (!ObjectId.isValid(input.targetId)) return fail(400, "Invalid official.");
  const targetObjectId = new ObjectId(input.targetId);
  const target =
    input.targetKind === "npp"
      ? await nppsCollection(db).findOne(
          { _id: targetObjectId },
          { projection: { name: 1, countryId: 1 } }
        )
      : await charactersCollection(db).findOne(
          { _id: targetObjectId },
          { projection: { name: 1, countryId: 1 } }
        );
  if (!target) return fail(404, "Official not found.");
  if (!(await chargeCharacterAction(character, 1)))
    return fail(400, "A meeting requires 1 action.");
  if (org.capacity < 6) return fail(400, "The organization needs at least 6 organizing capacity.");
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const recent = await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(db).findOne({
    orgId: org._id,
    countryId: "TER",
    kind: "meeting",
    targetId: input.targetId,
    turn,
  });
  if (recent) return fail(409, "This organization already met this official this turn.");
  const relationships = upsertRelationship(org, {
    subjectKind: input.targetKind,
    subjectId: input.targetId,
    subjectName: target.name,
    delta: 2,
    turn,
  });
  const issueId =
    input.issueId && org.issueIds.includes(input.issueId) ? input.issueId : org.issueIds[0];
  const advocacyId = new ObjectId();
  const spent = await runCharacterPayment(db, character, 0, 1, async (tx) => {
    const orgUpdate = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(
      tx
    ).updateOne(
      { _id: org._id, capacity: { $gte: 6 } },
      { $inc: { capacity: -6 }, $set: { lastActionTurn: turn, relationships, updatedAt: now } }
    );
    if (orgUpdate.modifiedCount === 0) throw new Error("ORG_RESOURCE_CHANGED");
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: advocacyId,
      orgId: org._id,
      countryId: "TER",
      kind: "meeting",
      targetKind: input.targetKind,
      targetId: input.targetId,
      targetName: target.name,
      issueId,
      turn,
      active: true,
      expiresTurn: turn + 8,
      note:
        cleanTitle(input.note ?? "", 400) ||
        `${org.name} met with ${target.name} to discuss ${issueId ? issueId.replace("ISS_", "").toLowerCase() : "public affairs"}.`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      evidenceRefs: [`target:${input.targetKind}:${input.targetId}`],
      createdAt: now,
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "ORG_RESOURCE_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "The organization changed. Reload and try again.",
      };
    }
    throw error;
  });
  if (!spent.ok) return fail(spent.status, spent.error);
  return {
    ok: true,
    status: 201,
    advocacyId: advocacyId.toHexString(),
    relationship: relationships,
  };
}

export async function recordCandidateEndorsement(
  db: Db,
  character: Character,
  slug: string,
  input: {
    targetKind: "character" | "npp";
    targetId: string;
    stance: "support" | "oppose";
    note?: string;
  }
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (!isLeader(org, character._id))
    return fail(403, "Only the organization's leader can issue an endorsement.");
  if (!ObjectId.isValid(input.targetId)) return fail(400, "Invalid candidate.");
  const targetObjectId = new ObjectId(input.targetId);
  const target =
    input.targetKind === "npp"
      ? await nppsCollection(db).findOne(
          { _id: targetObjectId },
          { projection: { name: 1, countryId: 1 } }
        )
      : await charactersCollection(db).findOne(
          { _id: targetObjectId },
          { projection: { name: 1, countryId: 1 } }
        );
  if (!target) return fail(404, "Candidate not found.");
  if (!(await chargeCharacterAction(character, 1)))
    return fail(400, "An endorsement requires 1 action.");
  if (org.capacity < 10)
    return fail(400, "The organization needs at least 10 organizing capacity.");
  const relationship = org.relationships?.find(
    (row) => row.subjectKind === input.targetKind && row.subjectId === input.targetId
  );
  const isMember =
    input.targetKind === "character" &&
    Boolean(
      await civilSocietyMembershipsCollection<CivilSocietyMembership>(db).findOne({
        orgId: org._id,
        memberKind: "character",
        memberId: targetObjectId,
        status: "active",
      })
    );
  if (!isMember && (relationship?.score ?? 0) < 5) {
    return fail(
      400,
      "An endorsement must be earned: the candidate needs an active membership or an established relationship score of at least 5."
    );
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const recent = await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(db).findOne({
    orgId: org._id,
    countryId: "TER",
    kind: "candidate_endorsement",
    targetId: input.targetId,
    turn,
  });
  if (recent) return fail(409, "This organization already acted on this candidate this turn.");
  const relationships = upsertRelationship(org, {
    subjectKind: input.targetKind,
    subjectId: input.targetId,
    subjectName: target.name,
    delta: input.stance === "support" ? 3 : -3,
    turn,
  });
  const advocacyId = new ObjectId();
  const spent = await runCharacterPayment(db, character, 0, 1, async (tx) => {
    const orgUpdate = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(
      tx
    ).updateOne(
      { _id: org._id, capacity: { $gte: 10 } },
      { $inc: { capacity: -10 }, $set: { lastActionTurn: turn, relationships, updatedAt: now } }
    );
    if (orgUpdate.modifiedCount === 0) throw new Error("ORG_RESOURCE_CHANGED");
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: advocacyId,
      orgId: org._id,
      countryId: "TER",
      kind: "candidate_endorsement",
      targetKind: input.targetKind,
      targetId: input.targetId,
      targetName: target.name,
      stance: input.stance,
      issueId: org.issueIds[0],
      turn,
      active: true,
      expiresTurn: turn + 24,
      note:
        cleanTitle(input.note ?? "", 400) ||
        `${org.name} ${input.stance === "support" ? "endorses" : "opposes"} ${target.name} based on its priorities and working relationship.`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      evidenceRefs: [`target:${input.targetKind}:${input.targetId}`],
      conditions: isMember ? ["active member"] : [`relationship score ${relationship?.score ?? 0}`],
      createdAt: now,
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "ORG_RESOURCE_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "The organization changed. Reload and try again.",
      };
    }
    throw error;
  });
  if (!spent.ok) return fail(spent.status, spent.error);
  return { ok: true, status: 201, advocacyId: advocacyId.toHexString(), targetName: target.name };
}

export async function recordPolicyCommitment(
  db: Db,
  character: Character,
  slug: string,
  input: { targetId?: string; targetName: string; issueId?: string; conditions: string }
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (!isLeader(org, character._id))
    return fail(403, "Only the organization's leader can record a policy commitment.");
  const conditions = cleanTitle(input.conditions, 500);
  if (conditions.length < 10) return fail(400, "Describe the conditions of the commitment.");
  if (!(await chargeCharacterAction(character, 1)))
    return fail(400, "A policy commitment requires 1 action.");
  if (org.capacity < 8) return fail(400, "The organization needs at least 8 organizing capacity.");
  const relationship = input.targetId
    ? org.relationships?.find((row) => row.subjectId === input.targetId)
    : undefined;
  if (input.targetId && (relationship?.score ?? 0) < 0) {
    return fail(
      400,
      "The organization does not have a constructive relationship with this official."
    );
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const issueId =
    input.issueId && org.issueIds.includes(input.issueId) ? input.issueId : org.issueIds[0];
  const advocacyId = new ObjectId();
  const spent = await runCharacterPayment(db, character, 0, 1, async (tx) => {
    const orgUpdate = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(
      tx
    ).updateOne(
      { _id: org._id, capacity: { $gte: 8 } },
      { $inc: { capacity: -8 }, $set: { lastActionTurn: turn, updatedAt: now } }
    );
    if (orgUpdate.modifiedCount === 0) throw new Error("ORG_RESOURCE_CHANGED");
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: advocacyId,
      orgId: org._id,
      countryId: "TER",
      kind: "policy_commitment",
      targetKind: input.targetId ? "character" : "government",
      ...(input.targetId ? { targetId: input.targetId } : {}),
      targetName: cleanTitle(input.targetName, 120),
      stance: "conditional",
      issueId,
      turn,
      active: true,
      expiresTurn: turn + 24,
      note: `${org.name} recorded a conditional commitment with ${cleanTitle(input.targetName, 120)}: ${conditions}`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      conditions: [conditions],
      evidenceRefs: [`org:${org.canonicalId}`],
      createdAt: now,
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "ORG_RESOURCE_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "The organization changed. Reload and try again.",
      };
    }
    throw error;
  });
  if (!spent.ok) return fail(spent.status, spent.error);
  return { ok: true, status: 201, advocacyId: advocacyId.toHexString(), conditions };
}
