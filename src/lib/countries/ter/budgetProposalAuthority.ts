import { ObjectId, type Db } from "mongodb";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { hasSuspendedTerenaDuties } from "./actingDuties";
import { TERENA_PRIMARY_APPROPRIATIONS, type TerenaSpendingPurpose } from "./rules/fiscalAuthority";
import {
  TERENA_SPENDING_PURPOSES,
  isTerenaSpendingPurpose,
  type TerenaBudgetLineChange,
} from "./rules/budgetGovernance";

export interface TerenaBudgetRoles {
  isPresident: boolean;
  isFinanceMinister: boolean;
  isAssemblyMember: boolean;
  cabinetPositions: string[];
  spendPurposes: TerenaSpendingPurpose[];
  coveredPurposes: TerenaSpendingPurpose[];
}

function asObjectId(value: ObjectId | string | null | undefined): ObjectId | null {
  if (!value) return null;
  if (value instanceof ObjectId) return value;
  return ObjectId.isValid(value) ? new ObjectId(value) : null;
}

export async function resolveTerenaBudgetRoles(
  db: Db,
  characterId: ObjectId | string | null | undefined
): Promise<TerenaBudgetRoles> {
  const empty: TerenaBudgetRoles = {
    isPresident: false,
    isFinanceMinister: false,
    isAssemblyMember: false,
    cabinetPositions: [],
    spendPurposes: [],
    coveredPurposes: [],
  };
  const holder = asObjectId(characterId);
  if (!holder) return empty;
  const [cabinet, officials] = await Promise.all([
    cabinetMembersCollection(db)
      .find(
        { countryId: "TER", characterId: holder },
        {
          projection: {
            countryId: 1,
            positionId: 1,
            nppId: 1,
            characterId: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", characterId: holder },
        {
          projection: {
            countryId: 1,
            officeType: 1,
            seatsHeld: 1,
            nppId: 1,
            characterId: 1,
            terenaDutySuspension: 1,
          },
        }
      )
      .toArray(),
  ]);
  const cabinetPositions = [
    ...new Set(
      cabinet
        .filter((row) => !hasSuspendedTerenaDuties(row) && typeof row.positionId === "string")
        .map((row) => row.positionId as string)
    ),
  ];
  const activeOfficials = officials.filter((row) => !hasSuspendedTerenaDuties(row));
  const isPresident = activeOfficials.some((row) => row.officeType === "president");
  const isAssemblyMember = activeOfficials.some(
    (row) => row.officeType === "terAssembly" && (row.seatsHeld ?? 0) > 0
  );
  const isFinanceMinister = cabinetPositions.includes("minister_of_finance");
  const spendPurposes = TERENA_SPENDING_PURPOSES.filter((purpose) =>
    TERENA_PRIMARY_APPROPRIATIONS[purpose].ministries.some((position) =>
      cabinetPositions.includes(position)
    )
  );
  const coveredPurposes =
    isPresident || isFinanceMinister || isAssemblyMember
      ? [...TERENA_SPENDING_PURPOSES]
      : spendPurposes;
  return {
    isPresident,
    isFinanceMinister,
    isAssemblyMember,
    cabinetPositions,
    spendPurposes,
    coveredPurposes,
  };
}

export function terenaBudgetProposerCheck(
  roles: TerenaBudgetRoles,
  lines: readonly TerenaBudgetLineChange[]
): { authorized: boolean; reason?: string } {
  if (roles.isPresident || roles.isFinanceMinister || roles.isAssemblyMember)
    return { authorized: true };
  if (!lines.length)
    return {
      authorized: false,
      reason:
        "Only the President, the finance minister, a responsible minister for the listed purposes, or a seated Assembly member can file this budget measure.",
    };
  const covers = lines.every(
    (line) =>
      isTerenaSpendingPurpose(line.purpose) &&
      TERENA_PRIMARY_APPROPRIATIONS[line.purpose].ministries.some((position) =>
        roles.cabinetPositions.includes(position)
      )
  );
  return covers
    ? { authorized: true }
    : {
        authorized: false,
        reason: "A minister can file a budget measure only for purposes assigned to that ministry.",
      };
}

export async function resolveTerenaBudgetProposer(
  db: Db,
  characterId: ObjectId | string | null | undefined,
  lines: readonly TerenaBudgetLineChange[]
) {
  const roles = await resolveTerenaBudgetRoles(db, characterId);
  return terenaBudgetProposerCheck(roles, lines);
}

export function canSpendTerenaPurpose(
  roles: TerenaBudgetRoles,
  purpose: TerenaSpendingPurpose
): boolean {
  return roles.spendPurposes.includes(purpose);
}
