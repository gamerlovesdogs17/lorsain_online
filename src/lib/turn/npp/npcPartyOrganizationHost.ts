import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { caucusChairElectionsCollection } from "@/lib/db/repositories/caucusChairElections";
import { caucusMembershipsCollection } from "@/lib/db/repositories/caucusMemberships";
import { nationalPartyElectionsCollection } from "@/lib/db/repositories/nationalPartyElections";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { STATE_PS_CAP_DEFAULT } from "@/lib/politicalStrength/strengthConstants";
import { isTerenaCountryId } from "@/lib/countries/ter/countryScope";
import { planNpcPartyInvestment, selectNpcCaucusChair, selectNpcPartyChair } from "./npcPartyRules";
import { finite, toObjectId } from "./npcHostUtils";

export interface NpcPartyOrganizationInput {
  now: Date;
  currentTurn: number;
  maxPartyChairs?: number;
  maxCaucusChairs?: number;
  maxStateBudgets?: number;
}

export interface NpcPartyOrganizationResult {
  partyChairsFilled: number;
  caucusChairsFilled: number;
  stateBudgetsUpdated: number;
  skipped: number;
}

function clampLimit(value: number | undefined, fallback: number, max: number): number {
  return Math.max(1, Math.min(Math.floor(finite(value, fallback)), max));
}

function officeIsAssembly(value: unknown): boolean {
  if (typeof value === "string") return value === "terAssembly";
  if (!value || typeof value !== "object") return false;
  return (value as { type?: unknown }).type === "terAssembly";
}

function candidateFacts(npp: Document) {
  const personality = (npp.personality ?? {}) as { ambition?: number };
  return {
    id: (npp._id as ObjectId).toHexString(),
    isAssemblyMember: officeIsAssembly(npp.currentOffice),
    politicalInfluence: finite(npp.politicalInfluence),
    favorability: finite(npp.favorability, 50),
    ambition: finite(personality.ambition, 50),
  };
}

async function fillPartyChairVacancies(
  db: Db,
  input: NpcPartyOrganizationInput,
  parties: readonly Document[],
  nppsById: ReadonlyMap<string, Document>,
  nppsByParty: ReadonlyMap<string, Document[]>
): Promise<number> {
  if (parties.length === 0) return 0;
  const elections = new Set(
    (
      await nationalPartyElectionsCollection<Document>(db)
        .find(
          { countryId: "TER", position: "chair", status: "voting" },
          { projection: { partyId: 1 } }
        )
        .toArray()
    ).map((row) => String(row.partyId))
  );
  const ops: AnyBulkWriteOperation<Document>[] = [];
  for (const party of parties) {
    if (ops.length >= clampLimit(input.maxPartyChairs, 100, 500)) break;
    const partyId = String(party.sequentialId);
    if (elections.has(partyId) || party.viceChairId != null) continue;
    const currentId = toObjectId(party.chairNppId);
    const current = currentId ? nppsById.get(currentId.toHexString()) : undefined;
    const currentValid =
      !!current &&
      current.retiredAt == null &&
      String(current.party) === partyId &&
      isTerenaCountryId(current.countryId);
    if (currentValid) continue;
    const pool = nppsByParty.get(partyId) ?? [];
    const chosen = selectNpcPartyChair(pool.map(candidateFacts));
    const next = chosen ? nppsById.get(chosen.id) : undefined;
    if (!next) continue;
    ops.push({
      updateOne: {
        filter: {
          _id: party._id as ObjectId,
          countryId: "TER",
          chairId: null,
          viceChairId: null,
          $or: [
            { chairNppId: null },
            { chairNppId: { $exists: false } },
            ...(currentId ? [{ chairNppId: currentId }] : []),
          ],
        },
        update: { $set: { chairNppId: next._id as ObjectId, updatedAt: input.now } },
      },
    });
  }
  if (ops.length === 0) return 0;
  const result = await politicalPartiesCollection<Document>(db).bulkWrite(ops, {
    ordered: false,
  });
  return result.modifiedCount;
}

async function fillCaucusChairVacancies(
  db: Db,
  input: NpcPartyOrganizationInput,
  caucuses: readonly Document[],
  nppsById: ReadonlyMap<string, Document>,
  nppsByParty: ReadonlyMap<string, Document[]>
): Promise<number> {
  if (caucuses.length === 0) return 0;
  const [activeElections, membershipRows] = await Promise.all([
    caucusChairElectionsCollection<Document>(db)
      .find({ countryId: "TER", status: "voting" }, { projection: { caucusId: 1 } })
      .toArray()
      .then((rows) => new Set(rows.map((row) => String(row.caucusId)))),
    caucusMembershipsCollection<Document>(db)
      .find(
        { countryId: "TER", memberType: "npp", status: "active" },
        { projection: { caucusId: 1, memberId: 1 } }
      )
      .toArray(),
  ]);
  const membershipByNpp = new Map(
    membershipRows.map((row) => [String(row.memberId), row.caucusId ? String(row.caucusId) : null])
  );
  const caucusOps: AnyBulkWriteOperation<Document>[] = [];
  const membershipOps: AnyBulkWriteOperation<Document>[] = [];
  for (const caucus of caucuses) {
    if (caucusOps.length >= clampLimit(input.maxCaucusChairs, 100, 500)) break;
    if (caucus.viceChairId != null) continue;
    const caucusId = String(caucus._id);
    if (activeElections.has(caucusId)) continue;
    const partyId = String(caucus.partyId);
    const currentId = toObjectId(caucus.chairNppId);
    const current = currentId ? nppsById.get(currentId.toHexString()) : undefined;
    const currentValid =
      !!current &&
      current.retiredAt == null &&
      String(current.party) === partyId &&
      isTerenaCountryId(current.countryId);
    if (currentValid) continue;
    const pool = (nppsByParty.get(partyId) ?? []).filter((npp) => {
      const activeCaucus = membershipByNpp.get((npp._id as ObjectId).toHexString());
      if (activeCaucus && activeCaucus !== caucusId) return false;
      const factionId = toObjectId(npp.factionId);
      if (factionId && factionId.toHexString() !== caucusId) return false;
      return true;
    });
    const chosen = selectNpcCaucusChair(
      pool.map((npp) => ({
        ...candidateFacts(npp),
        isCaucusMember:
          membershipByNpp.get((npp._id as ObjectId).toHexString()) === caucusId ||
          toObjectId(npp.factionId)?.toHexString() === caucusId,
      }))
    );
    const next = chosen ? nppsById.get(chosen.id) : undefined;
    if (!next) continue;
    const nextId = next._id as ObjectId;
    caucusOps.push({
      updateOne: {
        filter: {
          _id: caucus._id as ObjectId,
          countryId: "TER",
          disbandedAt: null,
          chairId: null,
          $or: [
            { chairNppId: null },
            { chairNppId: { $exists: false } },
            ...(currentId ? [{ chairNppId: currentId }] : []),
          ],
        },
        update: { $set: { chairNppId: nextId, updatedAt: input.now } },
      },
    });
    membershipOps.push({
      updateMany: {
        filter: {
          caucusId: caucus._id as ObjectId,
          role: "chair",
          status: "active",
        },
        update: { $set: { role: "member", updatedAt: input.now } },
      },
    });
    membershipOps.push({
      updateOne: {
        filter: { caucusId: caucus._id as ObjectId, memberType: "npp", memberId: nextId },
        update: {
          $set: {
            countryId: "TER",
            partyId,
            role: "chair",
            status: "active",
            joinedAt: input.now,
            joinedAtTurn: input.currentTurn,
            leftAt: null,
            updatedAt: input.now,
          },
          $setOnInsert: {
            _id: new ObjectId(),
            caucusId: caucus._id as ObjectId,
            memberType: "npp",
            memberId: nextId,
            invitedAt: null,
            complianceScore: -1,
            createdAt: input.now,
          },
        },
        upsert: true,
      },
    });
  }
  if (caucusOps.length === 0) return 0;
  const [caucusResult] = await Promise.all([
    caucusesCollection<Document>(db).bulkWrite(caucusOps, { ordered: false }),
    membershipOps.length > 0
      ? caucusMembershipsCollection<Document>(db).bulkWrite(membershipOps, { ordered: false })
      : Promise.resolve(null),
  ]);
  return caucusResult.modifiedCount;
}

async function updateStatePartyBudgets(
  db: Db,
  input: NpcPartyOrganizationInput,
  rows: readonly Document[],
  nppsById: ReadonlyMap<string, Document>
): Promise<number> {
  const limit = clampLimit(input.maxStateBudgets, 300, 1000);
  const ops: AnyBulkWriteOperation<Document>[] = [];
  for (const row of rows) {
    if (ops.length >= limit) break;
    const chair = toObjectId(row.chairId);
    const viceChair = toObjectId(row.viceChairId);
    const officer = chair
      ? nppsById.get(chair.toHexString())
      : viceChair
        ? nppsById.get(viceChair.toHexString())
        : undefined;
    if (
      !officer ||
      officer.retiredAt != null ||
      !isTerenaCountryId(officer.countryId) ||
      String(officer.party) !== String(row.partyId) ||
      officer.homeState !== row.stateId
    )
      continue;
    const personality = (officer.personality ?? {}) as { ambition?: number };
    const plan = planNpcPartyInvestment({
      treasury: finite(row.treasury),
      politicalStrength: finite(row.politicalStrength),
      politicalStrengthCap: STATE_PS_CAP_DEFAULT,
      currentBudget: finite(row.psInvestmentBudget),
      leaderAmbition: finite(personality.ambition, 50),
      electionSoon: false,
    });
    if (!plan.changed) continue;
    ops.push({
      updateOne: {
        filter: {
          _id: row._id,
          countryId: "TER",
          partyId: String(row.partyId),
          chairId: row.chairId ?? null,
          viceChairId: row.viceChairId ?? null,
        },
        update: { $set: { psInvestmentBudget: plan.budget, updatedAt: input.now } },
      },
    });
  }
  if (ops.length === 0) return 0;
  const result = await statePartyOrgCollection<Document>(db).bulkWrite(ops, { ordered: false });
  return result.modifiedCount;
}

/** Fill vacant NPC leadership posts and set lawful state-party investment budgets. */
export async function processNpcPartyOrganization(
  db: Db,
  input: NpcPartyOrganizationInput
): Promise<NpcPartyOrganizationResult> {
  const result: NpcPartyOrganizationResult = {
    partyChairsFilled: 0,
    caucusChairsFilled: 0,
    stateBudgetsUpdated: 0,
    skipped: 0,
  };
  if (
    !Number.isFinite(input.now.getTime()) ||
    !Number.isSafeInteger(input.currentTurn) ||
    input.currentTurn < 1
  )
    return result;
  const [parties, caucuses, stateRows, npps] = await Promise.all([
    politicalPartiesCollection<Document>(db)
      .find(
        { countryId: "TER", isDefunct: { $ne: true }, chairId: null },
        { projection: { _id: 1, sequentialId: 1, chairId: 1, chairNppId: 1, viceChairId: 1 } }
      )
      .limit(500)
      .toArray(),
    caucusesCollection<Document>(db)
      .find(
        { countryId: "TER", disbandedAt: null, chairId: null },
        { projection: { _id: 1, partyId: 1, chairId: 1, chairNppId: 1, viceChairId: 1 } }
      )
      .limit(500)
      .toArray(),
    statePartyOrgCollection<Document>(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            _id: 1,
            stateId: 1,
            partyId: 1,
            chairId: 1,
            viceChairId: 1,
            treasury: 1,
            politicalStrength: 1,
            psInvestmentBudget: 1,
          },
        }
      )
      .limit(1000)
      .toArray(),
    nppsCollection<Document>(db)
      .find(
        { countryId: "TER", retiredAt: null },
        {
          projection: {
            _id: 1,
            name: 1,
            party: 1,
            countryId: 1,
            homeState: 1,
            retiredAt: 1,
            factionId: 1,
            currentOffice: 1,
            politicalInfluence: 1,
            favorability: 1,
            personality: 1,
          },
        }
      )
      .limit(3000)
      .toArray(),
  ]);
  const nppsById = new Map(npps.map((npp) => [(npp._id as ObjectId).toHexString(), npp]));
  const nppsByParty = new Map<string, Document[]>();
  for (const npp of npps) {
    const partyId = String(npp.party ?? "");
    if (!partyId) continue;
    const rows = nppsByParty.get(partyId) ?? [];
    rows.push(npp);
    nppsByParty.set(partyId, rows);
  }
  const [partyChairsFilled, caucusChairsFilled, stateBudgetsUpdated] = await Promise.all([
    fillPartyChairVacancies(db, input, parties, nppsById, nppsByParty),
    fillCaucusChairVacancies(db, input, caucuses, nppsById, nppsByParty),
    updateStatePartyBudgets(db, input, stateRows, nppsById),
  ]);
  result.partyChairsFilled = partyChairsFilled;
  result.caucusChairsFilled = caucusChairsFilled;
  result.stateBudgetsUpdated = stateBudgetsUpdated;
  return result;
}
