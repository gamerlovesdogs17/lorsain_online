import { ObjectId, type Db, type Document } from "mongodb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import type { ElectedOfficial } from "@/lib/db/types/officials";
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

export function validAccountabilityTime(now: Date, currentTurn: number): boolean {
  return Number.isFinite(now.getTime()) && Number.isSafeInteger(currentTurn) && currentTurn >= 1;
}
