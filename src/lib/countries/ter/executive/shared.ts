import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { withSessionDb } from "@/lib/db/sessionDb";
import { TER_CABINET_POSITIONS } from "../cabinet/positions";
import type { TerenaPolicyStance } from "./state";
import { usableStance } from "./rules";

export type TerenaExecutiveActorKind = "character" | "npp";

export interface SeatedTerenaPresident {
  _id: ObjectId;
  nppId?: ObjectId | null;
  characterId?: ObjectId | null;
  characterName?: string;
  party?: string;
  isNPP?: boolean;
}

export function terenaExecutivePosition(positionId: string) {
  return TER_CABINET_POSITIONS.find((position) => position.id === positionId) ?? null;
}

export function terenaExecutivePositionName(positionId: string): string {
  return terenaExecutivePosition(positionId)?.name ?? positionId;
}

export function terenaExecutivePositionExists(positionId: string): boolean {
  return terenaExecutivePosition(positionId) !== null;
}

export function isTerenaExecutiveScope(scope: string): boolean {
  return scope === "president" || terenaExecutivePositionExists(scope);
}

export async function withTerenaExecutiveTransaction<T>(
  db: Db,
  work: (tx: Db) => Promise<T>
): Promise<T> {
  if (!db.client) return work(db);
  return withSessionDb(db, work);
}

export async function findSeatedTerenaPresident(
  db: Db,
  actor?: { id: ObjectId; kind: TerenaExecutiveActorKind }
): Promise<SeatedTerenaPresident | null> {
  const filter: Record<string, unknown> = {
    countryId: "TER",
    officeType: "president",
    seatsHeld: { $gt: 0 },
  };
  if (actor) {
    if (actor.kind === "npp") {
      filter.isNPP = true;
      filter.nppId = actor.id;
    } else {
      filter.isNPP = { $ne: true };
      filter.characterId = actor.id;
    }
  }
  return electedOfficialsCollection<ElectedOfficial & SeatedTerenaPresident>(db).findOne(filter, {
    projection: {
      _id: 1,
      nppId: 1,
      characterId: 1,
      characterName: 1,
      party: 1,
      isNPP: 1,
    },
  });
}

export function holderKindOf(member: Pick<CabinetMember, "isNPP" | "nppId" | "characterId">): {
  kind: TerenaExecutiveActorKind;
  id: ObjectId | null;
} {
  if (member.isNPP === true && member.nppId) return { kind: "npp", id: member.nppId };
  if (member.characterId) return { kind: "character", id: member.characterId };
  return { kind: "character", id: null };
}

export async function setTerenaCabinetOfficeForHolder(
  db: Db,
  holder: { kind: TerenaExecutiveActorKind; id: ObjectId },
  positionId: string,
  now: Date
): Promise<void> {
  const office = { type: "parliamentaryCabinet", positionId };
  if (holder.kind === "npp") {
    await nppsCollection(db).updateOne(
      { _id: holder.id, countryId: "TER" },
      { $set: { currentOffice: office, updatedAt: now } }
    );
    return;
  }
  await charactersCollection(db).updateOne(
    { _id: holder.id, countryId: "TER" },
    { $set: { currentOffice: office, updatedAt: now } }
  );
}

/**
 * Returns removed Terena cabinet holders to their Assembly mandate, or clears
 * the office when they no longer hold a seat. Batched so vacancies are restored
 * without one query per holder.
 */
export async function restoreTerenaCabinetOffices(
  db: Db,
  members: readonly CabinetMember[],
  now: Date
): Promise<void> {
  if (members.length === 0) return;
  const nppIds = new Map<string, ObjectId>();
  const characterIds = new Map<string, ObjectId>();
  for (const member of members) {
    const holder = holderKindOf(member);
    if (!holder.id) continue;
    if (holder.kind === "npp") nppIds.set(holder.id.toHexString(), holder.id);
    else characterIds.set(holder.id.toHexString(), holder.id);
  }
  if (nppIds.size === 0 && characterIds.size === 0) return;
  const seatClauses: Record<string, unknown>[] = [];
  if (nppIds.size > 0) seatClauses.push({ nppId: { $in: [...nppIds.values()] } });
  if (characterIds.size > 0) seatClauses.push({ characterId: { $in: [...characterIds.values()] } });
  const seats = await electedOfficialsCollection(db)
    .find(
      {
        countryId: "TER",
        officeType: "terAssembly",
        seatsHeld: { $gt: 0 },
        $or: seatClauses,
      },
      { projection: { nppId: 1, characterId: 1, state: 1, constituencyId: 1 } }
    )
    .toArray();
  const seatByNpp = new Map<string, (typeof seats)[number]>();
  const seatByCharacter = new Map<string, (typeof seats)[number]>();
  for (const seat of seats) {
    if (seat.nppId) seatByNpp.set(seat.nppId.toHexString(), seat);
    if (seat.characterId) seatByCharacter.set(seat.characterId.toHexString(), seat);
  }
  const nppOps: AnyBulkWriteOperation<Record<string, unknown>>[] = [];
  for (const [key, id] of nppIds) {
    const seat = seatByNpp.get(key);
    if (seat) {
      nppOps.push({
        updateOne: {
          filter: { _id: id, countryId: "TER" },
          update: {
            $set: {
              currentOffice: {
                type: "terAssembly",
                ...(seat.state ? { state: seat.state } : {}),
                ...(seat.constituencyId ? { constituencyId: seat.constituencyId } : {}),
                seatsHeld: 1,
              },
              updatedAt: now,
            },
          },
        },
      });
    } else {
      nppOps.push({
        updateOne: {
          filter: { _id: id, countryId: "TER" },
          update: { $unset: { currentOffice: "" }, $set: { updatedAt: now } },
        },
      });
    }
  }
  const characterOps: AnyBulkWriteOperation<Record<string, unknown>>[] = [];
  for (const [key, id] of characterIds) {
    const seat = seatByCharacter.get(key);
    if (seat) {
      characterOps.push({
        updateOne: {
          filter: { _id: id, countryId: "TER" },
          update: {
            $set: {
              currentOffice: {
                type: "terAssembly",
                ...(seat.state ? { state: seat.state } : {}),
                ...(seat.constituencyId ? { constituencyId: seat.constituencyId } : {}),
                seatsHeld: 1,
              },
              updatedAt: now,
            },
          },
        },
      });
    } else {
      characterOps.push({
        updateOne: {
          filter: { _id: id, countryId: "TER" },
          update: { $unset: { currentOffice: "" }, $set: { updatedAt: now } },
        },
      });
    }
  }
  if (nppOps.length > 0) await nppsCollection<Record<string, unknown>>(db).bulkWrite(nppOps);
  if (characterOps.length > 0) {
    await charactersCollection<Record<string, unknown>>(db).bulkWrite(characterOps);
  }
}

export async function loadTerenaPolicyStance(
  db: Db,
  holder: { kind: TerenaExecutiveActorKind; id: ObjectId }
): Promise<{ party: string | null; stance: TerenaPolicyStance | null }> {
  if (holder.kind === "npp") {
    const npp = await nppsCollection(db).findOne(
      { _id: holder.id, countryId: "TER" },
      { projection: { party: 1, "policies.economic": 1, "policies.social": 1 } }
    );
    const policies = npp?.policies as { economic?: number; social?: number } | undefined;
    return {
      party: typeof npp?.party === "string" ? npp.party : null,
      stance: usableStance(
        policies && typeof policies.economic === "number" && typeof policies.social === "number"
          ? { economic: policies.economic, social: policies.social }
          : null
      ),
    };
  }
  const character = await charactersCollection(db).findOne(
    { _id: holder.id, countryId: "TER" },
    { projection: { party: 1, "policies.economic": 1, "policies.social": 1 } }
  );
  const policies = character?.policies as { economic?: number; social?: number } | undefined;
  return {
    party: typeof character?.party === "string" ? character.party : null,
    stance: usableStance(
      policies && typeof policies.economic === "number" && typeof policies.social === "number"
        ? { economic: policies.economic, social: policies.social }
        : null
    ),
  };
}

export async function loadNppStances(
  db: Db,
  nppIds: readonly ObjectId[]
): Promise<Map<string, { party: string; stance: TerenaPolicyStance | null }>> {
  const out = new Map<string, { party: string; stance: TerenaPolicyStance | null }>();
  if (nppIds.length === 0) return out;
  const unique = [...new Map(nppIds.map((id) => [id.toHexString(), id])).values()];
  const rows = await nppsCollection(db)
    .find(
      { _id: { $in: unique }, countryId: "TER" },
      { projection: { party: 1, "policies.economic": 1, "policies.social": 1 } }
    )
    .toArray();
  for (const row of rows) {
    const policies = row.policies as { economic?: number; social?: number } | undefined;
    out.set(row._id.toHexString(), {
      party: typeof row.party === "string" ? row.party : "independent",
      stance: usableStance(
        policies && typeof policies.economic === "number" && typeof policies.social === "number"
          ? { economic: policies.economic, social: policies.social }
          : null
      ),
    });
  }
  return out;
}

export async function holdTerenaCabinetSeat(
  db: Db,
  holder: { kind: TerenaExecutiveActorKind; id: ObjectId },
  exceptPositionId?: string
): Promise<CabinetMember | null> {
  const filter: Record<string, unknown> = { countryId: "TER" };
  if (holder.kind === "npp") {
    filter.isNPP = true;
    filter.nppId = holder.id;
  } else {
    filter.characterId = holder.id;
    filter.isNPP = { $ne: true };
  }
  if (exceptPositionId) filter.positionId = { $ne: exceptPositionId };
  return cabinetMembersCollection(db).findOne(filter);
}
