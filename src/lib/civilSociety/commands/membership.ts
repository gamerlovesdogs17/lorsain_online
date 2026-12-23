import { ObjectId, type Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyCategory,
  CivilSocietyMembership,
  CivilSocietyOrganization,
  CivilSocietyPriority,
} from "@/lib/db/types/civilSociety";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { withSessionDb } from "@/lib/db/sessionDb";
import { clamp, round1 } from "../rules";
import {
  buildCanonicalPriorities,
  canonicalOrganizationSeeds,
  civilSocietySlug,
} from "../canonical";
import { refreshCivilSocietyConstituents } from "../seed";
import {
  chargeCharacterAction,
  cleanTitle,
  fail,
  FOUNDING_FEE_TRN,
  getActiveMembership,
  hasBlockedWords,
  isLeader,
  MEDIA_FOUNDING_FEE_TRN,
  MEMBERSHIP_DUES_TRN,
  resolveOrganizationBySlug,
  runCharacterPayment,
  upsertRelationship,
  type CivilSocietyCommandResult,
} from "./common";

export async function foundCivilSocietyOrganization(
  db: Db,
  character: Character,
  input: {
    name: string;
    category: CivilSocietyCategory;
    description: string;
    constituencyLabel?: string;
    issueIds: string[];
    directions?: Record<string, number>;
    regionIds?: string[];
  }
): Promise<CivilSocietyCommandResult> {
  if (!isTerenaCountry(character.countryId))
    return fail(403, "Only Terena characters can found a Terena organization.");
  const name = cleanTitle(input.name, 80);
  if (name.length < 4) return fail(400, "Organization name must be at least 4 characters.");
  if (hasBlockedWords(name)) return fail(400, "Organization name contains prohibited language.");
  if (input.category === "union") {
    return fail(400, "Industry unions are founded through the native union pages.");
  }
  if (!Array.isArray(input.issueIds) || input.issueIds.length === 0 || input.issueIds.length > 4) {
    return fail(400, "Select one to four priority issues.");
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1, forexEnabled: 1, preset: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const slugBase = civilSocietySlug(name);
  if (!slugBase) return fail(400, "Organization name must contain letters or numbers.");
  const existingRows = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db)
    .find({ countryId: "TER" }, { projection: { name: 1 } })
    .toArray();
  if (existingRows.some((row) => row.name.toLowerCase() === name.toLowerCase())) {
    return fail(409, "An organization with this name already exists.");
  }
  const canonicalSeeds = canonicalOrganizationSeeds();
  if (canonicalSeeds.some((row) => row.name.toLowerCase() === name.toLowerCase())) {
    return fail(409, "That name belongs to an existing canonical organization.");
  }
  const allSlugs = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db)
    .find({ countryId: "TER" }, { projection: { slug: 1 } })
    .toArray();
  let slug = slugBase;
  let suffix = 2;
  while (allSlugs.some((row) => row.slug === slug)) {
    slug = `${slugBase}-${suffix}`;
    suffix += 1;
  }
  const fee = input.category === "media" ? MEDIA_FOUNDING_FEE_TRN : FOUNDING_FEE_TRN;
  const actionCost = 5;
  if (!(await chargeCharacterAction(character, actionCost))) {
    return fail(400, "Founding an organization requires 5 actions.");
  }
  const now = new Date();
  const orgId = new ObjectId();
  const priorities: CivilSocietyPriority[] = buildCanonicalPriorities(input.issueIds, []).map(
    (row) => ({
      ...row,
      direction: clamp(Number(input.directions?.[row.issueId] ?? 0), -1, 1),
      salience: round1(100 / input.issueIds.length),
    })
  );
  const regionIds = [...new Set(input.regionIds ?? ["FDV"])].slice(0, 8);
  const org: CivilSocietyOrganization = {
    _id: orgId,
    canonicalId: `PLAYER_${slug.toUpperCase().replace(/-/g, "_")}`,
    slug,
    countryId: "TER",
    name,
    shortName: name.length > 28 ? `${name.slice(0, 26)}...` : name,
    category: input.category,
    description:
      cleanTitle(input.description, 420) || `${name} is a member-led Terena civic organization.`,
    constituencyLabel: cleanTitle(input.constituencyLabel ?? "Members and supporters", 120),
    regionIds,
    issueIds: [...new Set(input.issueIds)],
    leanPartyIds: [],
    priorities,
    status: "active",
    leadership: {
      kind: "character",
      characterId: character._id,
      name: character.name,
      title: "Founding Chair",
      sinceTurn: turn,
    },
    treasury: fee,
    capacity: 30,
    baseConstituents: 0,
    explicitMemberCount: 1,
    linkedUnionSectorTypes: [],
    linkedNativeUnionIds: [],
    linkedSectorTypes: [],
    ...(input.category === "media"
      ? {
          mediaProfile: {
            ownership: "Member-owned outlet",
            editorialStance: 0,
            audienceSize: 15000,
            reachRegionIds: regionIds,
            credibility: 42,
            reportingPriorities: [...new Set(input.issueIds)],
            reportsPerTurn: 1,
            editorialsPerTurn: 1,
            licenseStatus: "licensed",
            editorialCapacity: 60,
          },
        }
      : {}),
    founderCharacterId: character._id,
    relationships: [
      {
        subjectKind: "character",
        subjectId: character._id.toHexString(),
        subjectName: character.name,
        score: 10,
        lastTurn: turn,
      },
    ],
    createdTurn: turn,
    createdAt: now,
    updatedAt: now,
  };
  const paid = await runCharacterPayment(db, character, fee, actionCost, async (tx) => {
    await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(tx).insertOne(org);
    await civilSocietyMembershipsCollection<CivilSocietyMembership>(tx).insertOne({
      _id: new ObjectId(),
      orgId,
      countryId: "TER",
      memberKind: "character",
      memberId: character._id,
      memberName: character.name,
      role: "leader",
      joinedTurn: turn,
      status: "active",
      duesPaidTotal: 0,
      contributionTotal: fee,
      participationScore: 5,
      chapterRegionId: regionIds[0],
      createdAt: now,
      updatedAt: now,
    });
  });
  if (!paid.ok) return paid;
  return {
    ok: true,
    status: 201,
    slug,
    organizationId: orgId.toHexString(),
    name,
    treasury: fee,
  };
}

export async function joinCivilSocietyOrganization(
  db: Db,
  character: Character,
  slug: string
): Promise<CivilSocietyCommandResult> {
  if (!isTerenaCountry(character.countryId))
    return fail(403, "Only Terena characters can join Terena organizations.");
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (org.category === "union") {
    return fail(400, "Union membership and leadership run through the native union pages.");
  }
  if (org.category === "media") {
    return fail(
      400,
      "Media outlets accept reader support and contributions rather than party-style membership."
    );
  }
  const existing = await getActiveMembership(db, org._id, character._id);
  if (existing) return fail(409, "You are already an active member of this organization.");
  const dues = MEMBERSHIP_DUES_TRN[org.category];
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const paid = await runCharacterPayment(db, character, dues, 1, async (tx) => {
    await civilSocietyMembershipsCollection<CivilSocietyMembership>(tx).updateOne(
      { orgId: org._id, memberKind: "character", memberId: character._id },
      {
        $set: {
          memberName: character.name,
          role: "member",
          status: "active",
          joinedTurn: turn,
          updatedAt: now,
        },
        $setOnInsert: {
          _id: new ObjectId(),
          orgId: org._id,
          countryId: "TER",
          memberKind: "character",
          memberId: character._id,
          contributionTotal: 0,
          chapterRegionId: org.regionIds[0],
          createdAt: now,
        },
        $inc: { duesPaidTotal: dues, participationScore: 1 },
      },
      { upsert: true }
    );
    const relationships = upsertRelationship(org, {
      subjectKind: "character",
      subjectId: character._id.toHexString(),
      subjectName: character.name,
      delta: 3,
      turn,
    });
    await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(tx).updateOne(
      { _id: org._id },
      {
        $inc: { treasury: dues, explicitMemberCount: 1 },
        $set: { relationships, updatedAt: now },
      }
    );
  });
  if (!paid.ok) return paid;
  await refreshCivilSocietyConstituents(db);
  return { ok: true, status: 200, slug, duesPaid: dues, treasury: org.treasury + dues };
}

export async function leaveCivilSocietyOrganization(
  db: Db,
  character: Character,
  slug: string
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  const membership = await getActiveMembership(db, org._id, character._id);
  if (!membership) return fail(404, "You are not an active member of this organization.");
  const now = new Date();
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  await civilSocietyMembershipsCollection<CivilSocietyMembership>(db).updateOne(
    { _id: membership._id },
    { $set: { status: "left", role: "member", updatedAt: now } }
  );
  await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db).updateOne(
    { _id: org._id },
    {
      $inc: { explicitMemberCount: -1 },
      $set: {
        ...(isLeader(org, character._id)
          ? { leadership: { kind: "vacant", title: "Leader", sinceTurn: turn } }
          : {}),
        updatedAt: now,
      },
    }
  );
  await refreshCivilSocietyConstituents(db);
  return { ok: true, status: 200, slug };
}

export async function contributeToOrganization(
  db: Db,
  character: Character,
  slug: string,
  amount: number
): Promise<CivilSocietyCommandResult> {
  if (!isTerenaCountry(character.countryId))
    return fail(403, "Only Terena characters can contribute to Terena organizations.");
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (!Number.isFinite(amount) || amount < 100 || amount > 25_000_000) {
    return fail(400, "Contributions must be between 100 and 25,000,000 TRN.");
  }
  const value = Math.round(amount);
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const existingContribution = await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(
    db
  ).findOne({
    orgId: org._id,
    countryId: "TER",
    kind: "contribution",
    turn,
    actorId: character._id.toHexString(),
  });
  if (existingContribution) {
    return fail(429, "You already contributed to this organization this turn.");
  }
  const now = new Date();
  const paid = await runCharacterPayment(db, character, value, 0, async (tx) => {
    await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(tx).updateOne(
      { _id: org._id },
      { $inc: { treasury: value }, $set: { updatedAt: now } }
    );
    await civilSocietyMembershipsCollection<CivilSocietyMembership>(tx).updateOne(
      { orgId: org._id, memberKind: "character", memberId: character._id, status: "active" },
      { $inc: { contributionTotal: value, participationScore: 1 }, $set: { updatedAt: now } }
    );
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: new ObjectId(),
      orgId: org._id,
      countryId: "TER",
      kind: "contribution",
      targetKind: "government",
      targetName: org.name,
      turn,
      active: true,
      expiresTurn: turn + 2,
      note: `${character.name} contributed ${value.toLocaleString("en-US")} TRN to ${org.name} from personal funds.`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      amount: value,
      evidenceRefs: [`character:${character._id.toHexString()}`],
      createdAt: now,
    });
  });
  if (!paid.ok) return paid;
  return { ok: true, status: 200, slug, amount: value, treasury: org.treasury + value };
}

export async function corporateContributeToOrganization(
  db: Db,
  character: Character,
  slug: string,
  corporationId: string,
  amount: number
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  if (!ObjectId.isValid(corporationId)) return fail(400, "Invalid corporation.");
  if (!Number.isFinite(amount) || amount < 1_000 || amount > 10_000_000) {
    return fail(400, "Corporate contributions must be between 1,000 and 10,000,000 TRN.");
  }
  const value = Math.round(amount);
  const corp = await corporationsCollection(db).findOne({
    _id: new ObjectId(corporationId),
    countryId: "TER",
  });
  if (!corp) return fail(404, "Corporation not found.");
  if (corp.ceoType !== "character" || !corp.ceoId?.equals(character._id)) {
    return fail(
      403,
      "Only the corporation's chief executive can authorize a corporate contribution."
    );
  }
  if ("isDefunct" in corp && corp.isDefunct === true) {
    return fail(400, "A defunct corporation cannot contribute.");
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const existing = await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(db).findOne({
    orgId: org._id,
    countryId: "TER",
    kind: "contribution",
    turn,
    actorName: corp.name,
  });
  if (existing)
    return fail(429, "This corporation already contributed to this organization this turn.");
  const now = new Date();
  const result = await withSessionDb(db, async (tx) => {
    const debit = await corporationsCollection(tx).updateOne(
      { _id: corp._id, liquidCapital: { $gte: value } },
      { $inc: { liquidCapital: -value }, $set: { updatedAt: now } }
    );
    if (debit.modifiedCount === 0) {
      return {
        ok: false as const,
        status: 400,
        error: "The corporation does not have enough liquid capital for this contribution.",
      };
    }
    await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(tx).updateOne(
      { _id: org._id },
      { $inc: { treasury: value }, $set: { updatedAt: now } }
    );
    if (
      org.category === "employer_association" ||
      org.category === "agricultural" ||
      org.category === "media"
    ) {
      await civilSocietyMembershipsCollection<CivilSocietyMembership>(tx).updateOne(
        { orgId: org._id, memberKind: "corporation", memberId: corp._id },
        {
          $set: {
            memberName: corp.name,
            role: "member",
            status: "active",
            updatedAt: now,
          },
          $setOnInsert: {
            _id: new ObjectId(),
            orgId: org._id,
            countryId: "TER",
            memberKind: "corporation",
            memberId: corp._id,
            joinedTurn: turn,
            duesPaidTotal: 0,
            createdAt: now,
          },
          $inc: { contributionTotal: value, participationScore: 1 },
        },
        { upsert: true }
      );
    }
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: new ObjectId(),
      orgId: org._id,
      countryId: "TER",
      kind: "contribution",
      targetKind: "government",
      targetName: org.name,
      turn,
      active: true,
      expiresTurn: turn + 2,
      note: `${corp.name} contributed ${value.toLocaleString("en-US")} TRN from corporate funds to ${org.name}.`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: corp.name,
      amount: value,
      evidenceRefs: [`corporation:${corp._id.toHexString()}`],
      createdAt: now,
    });
    return { ok: true as const };
  });
  if (!result.ok) return fail(result.status, result.error);
  await refreshCivilSocietyConstituents(db);
  return { ok: true, status: 200, slug, amount: value, treasury: org.treasury + value };
}

export async function assumeOrganizationLeadership(
  db: Db,
  character: Character,
  slug: string
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.status !== "active") return fail(403, "This organization is currently suspended.");
  const membership = await getActiveMembership(db, org._id, character._id);
  if (!membership) return fail(403, "Join the organization before standing for its leadership.");
  if (isLeader(org, character._id)) return fail(409, "You already lead this organization.");
  if (org.leadership.kind === "character") {
    return fail(
      409,
      "This organization already has a player leader. Leadership changes require the existing leader to step down."
    );
  }
  if ((membership.participationScore ?? 0) < 4) {
    return fail(
      400,
      "Leadership requires at least 4 participation points from dues, contributions or civic activity."
    );
  }
  if (!(await chargeCharacterAction(character, 2)))
    return fail(400, "Standing for leadership requires 2 actions.");
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const now = new Date();
  const acted = await runCharacterPayment(db, character, 0, 2, async (tx) => {
    await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(tx).updateOne(
      { _id: org._id },
      {
        $set: {
          leadership: {
            kind: "character",
            characterId: character._id,
            name: character.name,
            title: org.leadership.title || "Leader",
            sinceTurn: turn,
          },
          updatedAt: now,
        },
      }
    );
    await civilSocietyMembershipsCollection<CivilSocietyMembership>(tx).updateOne(
      { _id: membership._id },
      { $set: { role: "leader", updatedAt: now } }
    );
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: new ObjectId(),
      orgId: org._id,
      countryId: "TER",
      kind: "public_statement",
      targetKind: "government",
      targetName: org.name,
      issueId: org.issueIds[0],
      turn,
      active: true,
      expiresTurn: turn + 4,
      note: `${character.name} assumed the leadership of ${org.name}.`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      evidenceRefs: [`membership:${membership._id.toHexString()}`],
      createdAt: now,
    });
  });
  if (!acted.ok) return acted;
  return { ok: true, status: 200, slug, leaderName: character.name };
}

export async function claimLeaderTitle(
  db: Db,
  character: Character,
  slug: string,
  title: string
): Promise<CivilSocietyCommandResult> {
  // Intentionally small: leadership title changes do not create new powers.
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (!isLeader(org, character._id))
    return fail(403, "Only the organization's leader can set the leader title.");
  const cleaned = cleanTitle(title, 60);
  if (cleaned.length < 3) return fail(400, "Leader title is too short.");
  await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db).updateOne(
    { _id: org._id },
    { $set: { "leadership.title": cleaned, updatedAt: new Date() } }
  );
  return { ok: true, status: 200, title: cleaned };
}
