import { ObjectId, type Db, type Document } from "mongodb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nppsCollection } from "@/lib/db/repositories/npps";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { terenaCensurePositionName } from "../censure/shared";
import {
  emptyTerenaConstitutionalState,
  terenaConstitutionalOrder,
} from "../../rules/constitutionalAmendments";
import { terenaEmergencyRule } from "../../rules/constitutionalLaw";
import { terenaCivilDateAtTurn } from "../../rules/presidentialElection";
import {
  emptyTerenaAccountabilityState,
  type TerenaAccountabilityState,
  type TerenaEmergencyRuleShape,
  type TerenaImpeachableOffice,
} from "./rules";

type AccountabilityCountryRow = Document & {
  _id: "TER";
  countryId?: string;
  terenaAccountability?: Partial<TerenaAccountabilityState> | null;
  terenaConstitutional?: import("../../rules/constitutionalAmendments").TerenaConstitutionalState;
};

export function accountabilityCollection(db: Db) {
  return countryGameStatesCollection<AccountabilityCountryRow>(db);
}

export async function readAccountabilityState(db: Db): Promise<TerenaAccountabilityState> {
  const row = await accountabilityCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaAccountability: 1 } }
  );
  const raw = row?.terenaAccountability;
  if (!raw) return emptyTerenaAccountabilityState();
  return {
    version: 1,
    recalls: Array.isArray(raw.recalls) ? raw.recalls : [],
    impeachments: Array.isArray(raw.impeachments) ? raw.impeachments : [],
    emergencies: Array.isArray(raw.emergencies) ? raw.emergencies : [],
    history: Array.isArray(raw.history) ? raw.history : [],
  };
}

export async function writeAccountabilityState(
  db: Db,
  state: TerenaAccountabilityState,
  now: Date
): Promise<void> {
  await accountabilityCollection(db).updateOne(
    { _id: "TER" },
    {
      $set: { terenaAccountability: state, updatedAt: now },
      $setOnInsert: { countryId: "TER", createdAt: now },
    },
    { upsert: true }
  );
}

export async function accountabilityCivilDate(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<string> {
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    {
      projection: {
        currentTurn: 1,
        startingYear: 1,
        preIteration: 1,
        preIterationTurns: 1,
      },
    }
  );
  if (!state) return now.toISOString().slice(0, 10);
  const date = terenaCivilDateAtTurn(state.currentTurn ?? currentTurn, state.startingYear ?? 2028, {
    preIterationActive: state.preIteration?.active,
    preIterationTurns: state.preIterationTurns,
  });
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  return now.toISOString().slice(0, 10);
}

export async function loadOperativeEmergencyRule(db: Db): Promise<TerenaEmergencyRuleShape> {
  const row = await accountabilityCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaConstitutional: 1 } }
  );
  const order = terenaConstitutionalOrder(
    row?.terenaConstitutional ?? emptyTerenaConstitutionalState()
  );
  const rule = terenaEmergencyRule(order);
  return {
    declaredBy: rule.declaredBy,
    confirmationRequired: rule.confirmationRequired,
    confirmationDeadlineDays: rule.confirmationDeadlineDays,
    initialDurationDays: rule.initialDurationDays,
    renewalPeriodDays: rule.renewalPeriodDays,
    assemblyMayTerminate: rule.assemblyMayTerminate,
    courtReviewRequired: rule.courtReviewRequired,
    ...(rule.assemblyMotionCanConfirm !== undefined
      ? { assemblyMotionCanConfirm: rule.assemblyMotionCanConfirm }
      : {}),
  };
}

export async function loadPresidentOffice(db: Db): Promise<ElectedOfficial | null> {
  return electedOfficialsCollection(db).findOne({ countryId: "TER", officeType: "president" });
}

export function holderIdentityOf(
  row: Pick<ElectedOfficial, "nppId" | "characterId" | "isNPP">
): string | null {
  if (row.nppId) return `npp:${row.nppId.toHexString()}`;
  if (row.characterId) return `player:${row.characterId.toHexString()}`;
  return null;
}

export function stanceOfPolicies(policies: unknown): { economic: number; social: number } | null {
  if (!policies || typeof policies !== "object") return null;
  const economic = (policies as { economic?: unknown }).economic;
  const social = (policies as { social?: unknown }).social;
  if (typeof economic !== "number" || !Number.isFinite(economic)) return null;
  if (typeof social !== "number" || !Number.isFinite(social)) return null;
  return { economic, social };
}

export function accountabilityId(): string {
  return new ObjectId().toHexString();
}

export interface TerenaImpeachmentTarget {
  office: TerenaImpeachableOffice;
  officeId: string;
  identity: string;
  name: string;
  party?: string;
  officeLabel: string;
}

function holderIdentity(
  row: { nppId?: ObjectId | null; characterId?: ObjectId | null } | null | undefined
): string | null {
  if (!row) return null;
  if (row.nppId) return `npp:${row.nppId.toHexString()}`;
  if (row.characterId) return `player:${row.characterId.toHexString()}`;
  return null;
}

function speakerRowIsActive(row: {
  vacatedAt?: Date | null;
  terenaSpeakerTerm?: { status?: string } | null;
}): boolean {
  return !row.vacatedAt && row.terenaSpeakerTerm?.status !== "ended";
}

/** Seated constitutional officers the Assembly may impeach under Article V. */
export async function loadTerenaImpeachmentTargets(db: Db): Promise<TerenaImpeachmentTarget[]> {
  const [president, speakerRows, cabinetRows] = await Promise.all([
    loadPresidentOffice(db),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", officeType: "speaker", seatsHeld: { $gt: 0 } },
        {
          projection: {
            nppId: 1,
            characterId: 1,
            characterName: 1,
            party: 1,
            vacatedAt: 1,
            terenaSpeakerTerm: 1,
          },
        }
      )
      .toArray(),
    cabinetMembersCollection(db)
      .find(
        { countryId: "TER", acting: { $ne: true } },
        { projection: { positionId: 1, nppId: 1, characterId: 1, characterName: 1, party: 1 } }
      )
      .toArray(),
  ]);
  const targets: TerenaImpeachmentTarget[] = [];
  const presidentIdentity = holderIdentity(president);
  if (president && presidentIdentity) {
    targets.push({
      office: "president",
      officeId: president._id.toHexString(),
      identity: presidentIdentity,
      name: president.characterName ?? "President",
      ...(president.party ? { party: president.party } : {}),
      officeLabel: "President",
    });
  }
  const speaker = speakerRows.find((row) => speakerRowIsActive(row) && holderIdentity(row));
  const speakerIdentity = holderIdentity(speaker);
  if (speaker && speakerIdentity) {
    targets.push({
      office: "speaker",
      officeId: speaker._id.toHexString(),
      identity: speakerIdentity,
      name: speaker.characterName ?? "Speaker",
      ...(speaker.party ? { party: speaker.party } : {}),
      officeLabel: "Speaker of the National Assembly",
    });
  }
  for (const row of cabinetRows) {
    const identity = holderIdentity(row);
    if (!identity) continue;
    targets.push({
      office: "minister",
      officeId: row._id.toHexString(),
      identity,
      name: row.characterName ?? "Minister",
      ...(row.party ? { party: row.party } : {}),
      officeLabel: terenaCensurePositionName(row.positionId),
    });
  }
  return targets;
}

/** Resolve one current officeholder for impeachment or null when the seat changed. */
export async function loadTerenaImpeachmentTarget(
  db: Db,
  office: TerenaImpeachableOffice,
  officeId: string
): Promise<TerenaImpeachmentTarget | null> {
  const targets = await loadTerenaImpeachmentTargets(db);
  return targets.find((row) => row.office === office && row.officeId === officeId) ?? null;
}

/** Current policy stance of an officeholder identity (`npp:<id>` or `player:<id>`). */
export async function loadStanceForIdentity(
  db: Db,
  identity: string
): Promise<{ economic: number; social: number } | null> {
  const [kind, id] = identity.split(":");
  if (!id || !ObjectId.isValid(id)) return null;
  const oid = new ObjectId(id);
  if (kind === "npp") {
    const row = await nppsCollection(db).findOne(
      { _id: oid, countryId: "TER" },
      { projection: { policies: 1 } }
    );
    return stanceOfPolicies(row?.policies);
  }
  if (kind === "player") {
    const row = await charactersCollection(db).findOne(
      { _id: oid, countryId: "TER" },
      { projection: { policies: 1 } }
    );
    return stanceOfPolicies(row?.policies);
  }
  return null;
}

export function validAccountabilityTime(now: Date, currentTurn: number): boolean {
  return Number.isFinite(now.getTime()) && Number.isSafeInteger(currentTurn) && currentTurn >= 1;
}
