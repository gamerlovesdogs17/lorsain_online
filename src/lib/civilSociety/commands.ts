import { ObjectId, type Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyCategory,
  CivilSocietyCivicEvent,
  CivilSocietyMembership,
  CivilSocietyOrganization,
  CivilSocietyPriority,
} from "@/lib/db/types/civilSociety";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyCivicEventsCollection,
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { billsCollection } from "@/lib/db/repositories/bills";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { newsPostsCollection } from "@/lib/db/repositories/newsPosts";
import { createSystemNewsPost } from "@/lib/news";
import { withSessionDb } from "@/lib/db/sessionDb";
import { getGameStatePresetOrDefault } from "@/lib/db/collections/gameState";
import {
  buildPersonalBalanceInc,
  getHomeCurrency,
  getPersonalBalance,
} from "@/lib/currency/characterFunds";
import { loadCivilSocietyConstitution, organizationAlignmentWithGovernment } from "./constitution";
import {
  CIVIL_SOCIETY_EVENT_CAPACITY_COST,
  CIVIL_SOCIETY_EVENT_MAX_DURATION,
  CIVIL_SOCIETY_EVENT_MIN_DURATION,
  clamp,
  evaluateOrgBillStance,
  round1,
} from "./rules";
import {
  canonicalOrganizationSeeds,
  civilSocietySlug,
  buildCanonicalPriorities,
} from "./canonical";
import { refreshCivilSocietyConstituents } from "./seed";

export const FOUNDING_FEE_TRN = 25_000;
export const MEDIA_FOUNDING_FEE_TRN = 50_000;
export const MAX_CIVIC_EVENT_DURATION = 8;
export const MAX_EDITORIAL_LENGTH = 1400;

export const MEMBERSHIP_DUES_TRN: Record<CivilSocietyCategory, number> = {
  union: 0,
  employer_association: 2_000,
  professional_association: 300,
  environmental: 100,
  civil_liberties: 100,
  agricultural: 150,
  regional_advocacy: 150,
  community: 50,
  civic_institution: 150,
  media: 0,
};

export type CivilSocietyCommandResult =
  | ({ ok: true; status: number } & Record<string, unknown>)
  | { ok: false; status: number; error: string };

function fail(status: number, error: string): CivilSocietyCommandResult {
  return { ok: false, status, error };
}

function cleanTitle(value: string, max = 120): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function hasBlockedWords(value: string): boolean {
  return /\b(fuck|shit|bitch|nigger|faggot|cunt)\b/i.test(value);
}

export async function resolveOrganizationBySlug(
  db: Db,
  slug: string
): Promise<CivilSocietyOrganization | null> {
  return civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db).findOne({
    countryId: "TER",
    slug,
  });
}

export async function getActiveMembership(
  db: Db,
  orgId: ObjectId,
  characterId: ObjectId
): Promise<CivilSocietyMembership | null> {
  return civilSocietyMembershipsCollection<CivilSocietyMembership>(db).findOne({
    orgId,
    memberKind: "character",
    memberId: characterId,
    status: "active",
  });
}

function isLeader(org: CivilSocietyOrganization, characterId: ObjectId): boolean {
  return (
    org.leadership.kind === "character" && org.leadership.characterId?.equals(characterId) === true
  );
}

function upsertRelationship(
  org: CivilSocietyOrganization,
  input: {
    subjectKind: "character" | "npp" | "party";
    subjectId: string;
    subjectName?: string;
    delta: number;
    turn: number;
  }
): CivilSocietyOrganization["relationships"] {
  const next = [...(org.relationships ?? [])];
  const index = next.findIndex(
    (row) => row.subjectKind === input.subjectKind && row.subjectId === input.subjectId
  );
  if (index >= 0) {
    next[index] = {
      ...next[index]!,
      score: clamp(next[index]!.score + input.delta, -100, 100),
      lastTurn: input.turn,
    };
  } else {
    next.push({
      subjectKind: input.subjectKind,
      subjectId: input.subjectId,
      ...(input.subjectName ? { subjectName: input.subjectName } : {}),
      score: clamp(input.delta, -100, 100),
      lastTurn: input.turn,
    });
  }
  return next.slice(-24);
}

async function chargeCharacterAction(character: Character, cost: number): Promise<boolean> {
  return (character.actions ?? 0) >= cost;
}

async function runCharacterPayment(
  db: Db,
  character: Character,
  amount: number,
  actionCost: number,
  mutate: (tx: Db) => Promise<void>
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!Number.isFinite(amount) || amount < 0)
    return { ok: false, status: 400, error: "Invalid amount." };
  return withSessionDb(db, async (tx) => {
    const state = await gameStateCollection(tx).findOne(
      { _id: "current" },
      { projection: { forexEnabled: 1, preset: 1 } }
    );
    const forexEnabled = state?.forexEnabled === true;
    const preset = state?.preset ?? (await getGameStatePresetOrDefault(tx));
    const homeCurrency = getHomeCurrency(character, preset);
    const fresh = await charactersCollection<Character>(tx).findOne({ _id: character._id });
    if (!fresh) return { ok: false as const, status: 404, error: "Character not found." };
    if ((fresh.actions ?? 0) < actionCost) {
      return {
        ok: false as const,
        status: 400,
        error: "You do not have enough actions for this step.",
      };
    }
    const balance = getPersonalBalance(fresh, homeCurrency, forexEnabled);
    if (balance < amount) {
      return {
        ok: false as const,
        status: 400,
        error: "Your personal balance is too low for this payment.",
      };
    }
    const inc: Record<string, number> = {};
    if (amount > 0) {
      Object.assign(inc, buildPersonalBalanceInc(-amount, homeCurrency, forexEnabled));
    }
    if (actionCost > 0) inc.actions = -actionCost;
    if (Object.keys(inc).length > 0) {
      const result = await charactersCollection<Character>(tx).updateOne(
        { _id: fresh._id, ...(actionCost > 0 ? { actions: { $gte: actionCost } } : {}) },
        { $inc: inc }
      );
      if (result.modifiedCount === 0) {
        return {
          ok: false as const,
          status: 409,
          error: "Your character changed. Reload and try again.",
        };
      }
    }
    await mutate(tx);
    return { ok: true as const };
  });
}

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
  if (character.countryId !== "TER")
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
  if (character.countryId !== "TER")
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
  if (character.countryId !== "TER")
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
  if ((corp as unknown as { isDefunct?: boolean }).isDefunct) {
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
  if (character.countryId !== "TER")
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

export async function publishOrganizationEditorial(
  db: Db,
  character: Character,
  slug: string,
  input: { title: string; body: string; billId?: string }
): Promise<CivilSocietyCommandResult> {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return fail(404, "Organization not found.");
  if (org.category !== "media" || !org.mediaProfile) {
    return fail(400, "Only media organizations publish editorials.");
  }
  if (org.status !== "active") return fail(403, "This outlet is currently suspended.");
  if (!isLeader(org, character._id))
    return fail(403, "Only the outlet's editor can publish an editorial.");
  const title = cleanTitle(input.title, 140);
  const body = cleanTitle(input.body, MAX_EDITORIAL_LENGTH);
  if (title.length < 5 || body.length < 40) {
    return fail(400, "An editorial needs a title and at least 40 characters of argument.");
  }
  if (hasBlockedWords(`${title} ${body}`))
    return fail(400, "Editorial text contains prohibited language.");
  const constitution = await loadCivilSocietyConstitution(db);
  if (
    constitution.pressRule.licenseRequiredForEditorials &&
    org.mediaProfile.licenseStatus === "restricted"
  ) {
    return fail(
      403,
      "A communications licence restriction blocks this outlet from publishing editorials."
    );
  }
  if (org.mediaProfile.editorialCapacity < 25) {
    return fail(400, "The newsroom does not have enough editorial capacity for this turn.");
  }
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1 } }
  );
  const turn = state?.currentTurn ?? 1;
  const outletPostsThisTurn = await newsPostsCollection(db).countDocuments({
    organizationId: org._id,
    newsKind: "editorial",
    civilSocietyTurn: turn,
  });
  if (
    outletPostsThisTurn >=
    Math.min(org.mediaProfile.editorialsPerTurn, constitution.pressRule.editorialCapPerTurn)
  ) {
    return fail(429, "This outlet already published its editorial for this turn.");
  }
  if (!(await chargeCharacterAction(character, 2)))
    return fail(400, "Publishing an editorial requires 2 actions.");
  const now = new Date();
  let factualReference = "";
  let eventRef: string | undefined;
  if (input.billId && ObjectId.isValid(input.billId)) {
    const bill = await billsCollection(db).findOne({
      _id: new ObjectId(input.billId),
      countryId: "TER",
    });
    if (bill) {
      factualReference = ` The editorial responds to the recorded bill "${bill.title ?? "Legislation"}", whose National Assembly record shows status ${String(bill.status ?? "active")}.`;
      eventRef = `bill:${input.billId}`;
    }
  }
  const postId = new ObjectId();
  const content = `This is an editorial expressing the view of ${org.name}, not a factual news report.${factualReference} ${body}`;
  const spent = await runCharacterPayment(db, character, 0, 2, async (tx) => {
    const orgUpdate = await civilSocietyOrganizationsCollection<CivilSocietyOrganization>(
      tx
    ).updateOne(
      { _id: org._id, "mediaProfile.editorialCapacity": { $gte: 25 } },
      {
        $inc: { "mediaProfile.editorialCapacity": -25 },
        $set: { "mediaProfile.lastPublishedTurn": turn, lastActionTurn: turn, updatedAt: now },
      }
    );
    if (orgUpdate.modifiedCount === 0) throw new Error("ORG_RESOURCE_CHANGED");
    await createSystemNewsPost(content, "general", {
      db: tx,
      id: postId,
      title: title.startsWith("Editorial:") ? title : `Editorial: ${title}`,
      authorName: org.name,
      newsKind: "editorial",
      organizationId: org._id,
      organizationSlug: org.slug,
      sourceName: org.name,
      sourceOwnership: org.mediaProfile?.ownership,
      editorialStance: org.mediaProfile?.editorialStance,
      credibility: org.mediaProfile?.credibility,
      eventRefs: eventRef ? [eventRef] : [`org:${org.canonicalId}`],
      regionIds:
        (org.mediaProfile?.reachRegionIds ?? []).length > 0
          ? org.mediaProfile!.reachRegionIds
          : org.regionIds,
      civilSocietyTurn: turn,
    });
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(tx).insertOne({
      _id: new ObjectId(),
      orgId: org._id,
      countryId: "TER",
      kind: "media_contribution",
      targetKind: "government",
      targetName: org.name,
      issueId: org.issueIds[0],
      turn,
      active: true,
      expiresTurn: turn + 4,
      note: `Editorial published: ${title}`,
      actorKind: "character",
      actorId: character._id.toHexString(),
      actorName: character.name,
      evidenceRefs: eventRef
        ? [eventRef, `post:${postId.toHexString()}`]
        : [`post:${postId.toHexString()}`],
      createdAt: now,
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "ORG_RESOURCE_CHANGED") {
      return {
        ok: false as const,
        status: 409,
        error: "The newsroom capacity changed. Reload and try again.",
      };
    }
    throw error;
  });
  if (!spent.ok) return fail(spent.status, spent.error);
  return { ok: true, status: 201, postId: postId.toHexString(), title: `Editorial: ${title}` };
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
