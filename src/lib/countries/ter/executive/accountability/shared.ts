import { ObjectId, type Db, type Document } from "mongodb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { nppsCollection } from "@/lib/db/repositories/npps";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { terenaCensurePositionName } from "../censure/shared";
import { terenaSpeakerRowActive } from "../../legislature/speakerOffice";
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
  row: Pick<ElectedOfficial, "nppId" | "characterId">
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

function presidentTargetOf(row: ElectedOfficial | null): TerenaImpeachmentTarget | null {
  const identity = row ? holderIdentityOf(row) : null;
  if (!row || !identity) return null;
  return {
    office: "president",
    officeId: row._id.toHexString(),
    identity,
    name: row.characterName ?? "President",
    ...(row.party ? { party: row.party } : {}),
    officeLabel: "President",
  };
}

function speakerTargetOf(row: ElectedOfficial | undefined): TerenaImpeachmentTarget | null {
  const identity = row ? holderIdentityOf(row) : null;
  if (!row || !identity) return null;
  return {
    office: "speaker",
    officeId: row._id.toHexString(),
    identity,
    name: row.characterName ?? "Speaker",
    ...(row.party ? { party: row.party } : {}),
    officeLabel: "Speaker of the National Assembly",
  };
}

function ministerTargetOf(row: CabinetMember | null): TerenaImpeachmentTarget | null {
  const identity = row ? holderIdentityOf(row) : null;
  if (!row || !identity) return null;
  return {
    office: "minister",
    officeId: row._id.toHexString(),
    identity,
    name: row.characterName ?? "Minister",
    ...(row.party ? { party: row.party } : {}),
    officeLabel: terenaCensurePositionName(row.positionId),
  };
}

async function actingPresidentIdentityOf(db: Db): Promise<string | null> {
  const president = await loadPresidentOffice(db);
  return president?.isActing ? holderIdentityOf(president) : null;
}

/** Seated constitutional officers the Assembly may impeach under Article V. */
export async function loadTerenaImpeachmentTargets(db: Db): Promise<TerenaImpeachmentTarget[]> {
  const [president, speakerRows, cabinetRows] = await Promise.all([
    loadPresidentOffice(db),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", officeType: "speaker" },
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
  const actingPresidentIdentity = president?.isActing ? holderIdentityOf(president) : null;
  const targets: TerenaImpeachmentTarget[] = [];
  const presidentTarget = presidentTargetOf(president);
  if (presidentTarget) targets.push(presidentTarget);
  const speakerTarget = speakerTargetOf(
    speakerRows.find((row) => terenaSpeakerRowActive(row) && holderIdentityOf(row) !== null)
  );
  if (speakerTarget && speakerTarget.identity !== actingPresidentIdentity) {
    targets.push(speakerTarget);
  }
  for (const row of cabinetRows) {
    const target = ministerTargetOf(row);
    if (!target || target.identity === actingPresidentIdentity) continue;
    targets.push(target);
  }
  return targets;
}

/** Resolve one current officeholder for impeachment or null when the seat changed. */
export async function loadTerenaImpeachmentTarget(
  db: Db,
  office: TerenaImpeachableOffice,
  officeId: string
): Promise<TerenaImpeachmentTarget | null> {
  if (!ObjectId.isValid(officeId)) return null;
  const oid = new ObjectId(officeId);
  if (office === "president") {
    const row = await loadPresidentOffice(db);
    return row && row._id.equals(oid) ? presidentTargetOf(row) : null;
  }
  const actingIdentity = await actingPresidentIdentityOf(db);
  if (office === "speaker") {
    const row = await electedOfficialsCollection(db).findOne({
      _id: oid,
      countryId: "TER",
      officeType: "speaker",
    });
    if (!row || !terenaSpeakerRowActive(row)) return null;
    const target = speakerTargetOf(row);
    return target && target.identity !== actingIdentity ? target : null;
  }
  const row = await cabinetMembersCollection(db).findOne({
    _id: oid,
    countryId: "TER",
    acting: { $ne: true },
  });
  const target = ministerTargetOf(row);
  return target && target.identity !== actingIdentity ? target : null;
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
