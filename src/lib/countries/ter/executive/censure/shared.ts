import { ObjectId, type Db } from "mongodb";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { hasSuspendedTerenaDuties } from "../../actingDuties";
import { TER_CABINET_POSITIONS } from "../../cabinet/positions";
import type { TerenaCensureTargetSnapshot } from "@/lib/db/types/terenaCensure";

export interface TerenaAssemblyBloc {
  identity: string;
  kind: "human" | "npp";
  id: ObjectId;
  name: string;
  party: string;
  seats: number;
  eligibleSeats: number;
}

export interface TerenaAssemblyRoster {
  entries: TerenaAssemblyBloc[];
  byIdentity: Map<string, TerenaAssemblyBloc>;
  voterSeats: Array<{ identity: string; seats: number }>;
  totalSeats: number;
}

function identityOfOfficial(row: ElectedOfficial): {
  identity: string;
  kind: "human" | "npp";
  id: ObjectId;
} | null {
  if (row.isNPP === true || row.nppId) {
    const id = row.nppId ?? row.characterId;
    if (!id) return null;
    return { identity: `npp:${id.toHexString()}`, kind: "npp", id };
  }
  if (!row.characterId) return null;
  return {
    identity: `player:${row.characterId.toHexString()}`,
    kind: "human",
    id: row.characterId,
  };
}

/**
 * Live Assembly roster grouped by voter identity. Every seated identity keeps
 * its full seat weight for the threshold denominator; suspended duties cannot
 * cast a vote.
 */
export async function loadTerenaAssemblyRoster(db: Db): Promise<TerenaAssemblyRoster> {
  const officials = await electedOfficialsCollection(db)
    .find(
      { countryId: "TER", officeType: "terAssembly", seatsHeld: { $gt: 0 } },
      {
        projection: {
          officeType: 1,
          nppId: 1,
          characterId: 1,
          characterName: 1,
          party: 1,
          isNPP: 1,
          seatsHeld: 1,
          terenaDutySuspension: 1,
        },
      }
    )
    .toArray();
  const byIdentity = new Map<string, TerenaAssemblyBloc>();
  for (const row of officials) {
    const identity = identityOfOfficial(row);
    if (!identity) continue;
    const rawSeats = row.seatsHeld;
    const seats =
      typeof rawSeats === "number" && Number.isSafeInteger(rawSeats) && rawSeats > 0 ? rawSeats : 1;
    const suspended = hasSuspendedTerenaDuties(row);
    const existing = byIdentity.get(identity.identity);
    if (existing) {
      existing.seats += seats;
      if (!suspended) existing.eligibleSeats += seats;
      continue;
    }
    byIdentity.set(identity.identity, {
      identity: identity.identity,
      kind: identity.kind,
      id: identity.id,
      name: row.characterName ?? "Assembly member",
      party: row.party ?? "independent",
      seats,
      eligibleSeats: suspended ? 0 : seats,
    });
  }
  const entries = [...byIdentity.values()].sort((a, b) => a.identity.localeCompare(b.identity));
  return {
    entries,
    byIdentity,
    voterSeats: entries.map((entry) => ({ identity: entry.identity, seats: entry.seats })),
    totalSeats: entries.reduce((sum, entry) => sum + entry.seats, 0),
  };
}

export function terenaCensurePositionName(positionId: string): string {
  return TER_CABINET_POSITIONS.find((position) => position.id === positionId)?.name ?? positionId;
}

export function terenaCensurePositionExists(positionId: string): boolean {
  return TER_CABINET_POSITIONS.some((position) => position.id === positionId);
}

export function cabinetHolderKind(
  member: Pick<CabinetMember, "isNPP" | "nppId" | "characterId">
): "character" | "npp" {
  return member.isNPP === true && member.nppId ? "npp" : "character";
}

export function targetSnapshotOf(member: CabinetMember): TerenaCensureTargetSnapshot {
  const holderKind = cabinetHolderKind(member);
  return {
    cabinetMemberId: member._id,
    positionId: member.positionId,
    positionName: terenaCensurePositionName(member.positionId),
    holderKind,
    ...(holderKind === "npp" && member.nppId ? { nppId: member.nppId } : {}),
    ...(holderKind === "character" && member.characterId
      ? { characterId: member.characterId }
      : {}),
    holderName: member.characterName,
    ...(member.party ? { party: member.party } : {}),
    ...(member.appointedAt ? { appointedAt: member.appointedAt } : {}),
  };
}

export function cabinetHolderMatchesSnapshot(
  member: CabinetMember,
  target: TerenaCensureTargetSnapshot
): boolean {
  if (!member._id.equals(target.cabinetMemberId)) return false;
  if (member.positionId !== target.positionId) return false;
  const holderKind = cabinetHolderKind(member);
  if (holderKind !== target.holderKind) return false;
  if (holderKind === "npp")
    return !!member.nppId && !!target.nppId && member.nppId.equals(target.nppId);
  return (
    !!member.characterId && !!target.characterId && member.characterId.equals(target.characterId)
  );
}
