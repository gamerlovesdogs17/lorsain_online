/**
 * Terena cabinet appointment and removal commands. The seated President may
 * appoint or replace ministers under the operative cabinet formation rule.
 * Each change is transactional, restores the previous holder's Assembly office
 * and records a bounded history entry.
 */
import { ObjectId, type Db } from "mongodb";
import type { CabinetMember } from "@/lib/db/types/cabinet";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { initialMinisterialActionFields } from "@/lib/cabinet/ministerialActionPool";
import { readTerenaConstitutionalOrder } from "../constitutionalAmendments";
import {
  findSeatedTerenaPresident,
  holdTerenaCabinetSeat,
  holderKindOf,
  restoreTerenaCabinetOffices,
  setTerenaCabinetOfficeForHolder,
  terenaExecutivePosition,
  terenaExecutivePositionName,
  terenaExecutivePositionExists,
  type TerenaExecutiveActorKind,
} from "./shared";
import {
  readTerenaExecutiveState,
  writeTerenaExecutiveState,
  type TerenaCabinetHistoryEntry,
  type TerenaCabinetEventType,
  type TerenaExecutiveState,
} from "./state";
import {
  TERENA_CABINET_HISTORY_LIMIT,
  terenaCabinetFormationAllowsAppointment,
  terenaCabinetRemovalNeedsConfirmation,
} from "./rules";

export interface TerenaExecutiveCommandResult {
  status: number;
  body: Record<string, unknown>;
}

function validTime(now: Date, currentTurn: number): boolean {
  return Number.isFinite(now.getTime()) && Number.isSafeInteger(currentTurn) && currentTurn >= 1;
}

export function buildTerenaCabinetMember(input: {
  positionId: string;
  holderKind: TerenaExecutiveActorKind;
  holderId: ObjectId;
  holderName: string;
  party?: string | null;
  actorId: ObjectId;
  now: Date;
}): CabinetMember {
  const member: CabinetMember = {
    _id: new ObjectId(),
    countryId: "TER" as const,
    positionId: input.positionId,
    characterId: input.holderKind === "character" ? input.holderId : null,
    characterName: input.holderName,
    ...(input.party ? { party: input.party } : {}),
    ...(input.holderKind === "npp" ? { isNPP: true, nppId: input.holderId } : {}),
    appointedByPresidentId: input.actorId,
    appointedByCharacterId: input.actorId,
    appointedAt: input.now,
    confirmedAt: input.now,
    createdAt: input.now,
    updatedAt: input.now,
    ...initialMinisterialActionFields(input.now),
  };
  return member;
}

export function pushTerenaCabinetHistory(
  state: TerenaExecutiveState,
  entry: Omit<TerenaCabinetHistoryEntry, "id">
): void {
  state.cabinetHistory.push({ id: new ObjectId(), ...entry });
  if (state.cabinetHistory.length > TERENA_CABINET_HISTORY_LIMIT) {
    state.cabinetHistory.splice(0, state.cabinetHistory.length - TERENA_CABINET_HISTORY_LIMIT);
  }
}

function historyEntry(
  type: TerenaCabinetEventType,
  input: {
    positionId: string;
    member: CabinetMember;
    actorKind: "character" | "npp" | "system";
    actorId: ObjectId | null;
    actorName: string;
    previous?: CabinetMember | null;
    reason?: string;
    turn: number;
    at: Date;
  }
): Omit<TerenaCabinetHistoryEntry, "id"> {
  const holder = holderKindOf(input.member);
  const previous = input.previous ? holderKindOf(input.previous) : null;
  return {
    type,
    positionId: input.positionId,
    holderKind: holder.id ? holder.kind : null,
    holderId: holder.id,
    holderName: input.member.characterName,
    ...(input.previous
      ? {
          previousHolderKind: previous?.id ? previous.kind : null,
          previousHolderId: previous?.id ?? null,
          previousHolderName: input.previous.characterName,
        }
      : {}),
    actorKind: input.actorKind,
    actorId: input.actorId,
    actorName: input.actorName,
    ...(input.reason ? { reason: input.reason } : {}),
    turn: input.turn,
    at: input.at,
  };
}

export interface TerenaCabinetAppointmentInput {
  actorId: ObjectId;
  actorKind: TerenaExecutiveActorKind;
  positionId: string;
  appointeeKind: TerenaExecutiveActorKind;
  appointeeId: ObjectId;
  now: Date;
  currentTurn: number;
}

export interface TerenaCabinetAppointmentOutcome {
  result: TerenaExecutiveCommandResult;
  state: TerenaExecutiveState | null;
  member: CabinetMember | null;
  previous: CabinetMember | null;
}

/**
 * Shared appointment core for the human route and bounded NPC lifecycle. The
 * caller owns the transaction; pass an in-memory state when batching a
 * lifecycle write, and let the command path persist it directly.
 */
export async function applyTerenaCabinetAppointment(
  tx: Db,
  input: TerenaCabinetAppointmentInput,
  options: {
    state?: TerenaExecutiveState;
    persistState?: boolean;
    historyType?: TerenaCabinetEventType;
    historyReason?: string;
  } = {}
): Promise<TerenaCabinetAppointmentOutcome> {
  const refused = (result: TerenaExecutiveCommandResult): TerenaCabinetAppointmentOutcome => ({
    result,
    state: options.state ?? null,
    member: null,
    previous: null,
  });
  if (!validTime(input.now, input.currentTurn)) {
    return refused({ status: 400, body: { error: "Invalid appointment time." } });
  }
  if (!terenaExecutivePositionExists(input.positionId)) {
    return refused({ status: 400, body: { error: "Unknown ministerial office." } });
  }
  const order = await readTerenaConstitutionalOrder(tx);
  const formation = terenaCabinetFormationAllowsAppointment(order);
  if (!formation.allowed) {
    return refused({
      status: 409,
      body: { error: formation.reason ?? "Appointment is not allowed." },
    });
  }
  const president = await findSeatedTerenaPresident(tx, {
    id: input.actorId,
    kind: input.actorKind,
  });
  if (!president) {
    return refused({
      status: 403,
      body: { error: "Only the seated President may appoint ministers." },
    });
  }
  let holderName: string;
  let party: string | null = null;
  if (input.appointeeKind === "npp") {
    const npp = await nppsCollection(tx).findOne(
      { _id: input.appointeeId, countryId: "TER" },
      { projection: { name: 1, party: 1, retiredAt: 1 } }
    );
    if (!npp) return refused({ status: 404, body: { error: "Nominee not found." } });
    if (npp.retiredAt) {
      return refused({
        status: 409,
        body: { error: "A retired NPC cannot enter the cabinet." },
      });
    }
    holderName = npp.name;
    party = npp.party ?? null;
  } else {
    const character = await charactersCollection(tx).findOne(
      { _id: input.appointeeId, countryId: "TER" },
      { projection: { name: 1, party: 1 } }
    );
    if (!character) return refused({ status: 404, body: { error: "Nominee not found." } });
    holderName = character.name;
    party = character.party ?? null;
  }
  const holder = { kind: input.appointeeKind, id: input.appointeeId };
  const otherSeat = await holdTerenaCabinetSeat(tx, holder, input.positionId);
  if (otherSeat) {
    return refused({
      status: 409,
      body: { error: "This nominee already holds another cabinet office." },
    });
  }
  const state = options.state ?? (await readTerenaExecutiveState(tx));
  const existing = await cabinetMembersCollection(tx).findOne({
    countryId: "TER",
    positionId: input.positionId,
  });
  if (existing) {
    const removed = await cabinetMembersCollection(tx).deleteOne({
      _id: existing._id,
      countryId: "TER",
      positionId: input.positionId,
    });
    if (removed.deletedCount !== 1) {
      return refused({ status: 409, body: { error: "The cabinet changed. Please refresh." } });
    }
    await restoreTerenaCabinetOffices(tx, [existing], input.now);
  }
  const member = buildTerenaCabinetMember({
    positionId: input.positionId,
    holderKind: input.appointeeKind,
    holderId: input.appointeeId,
    holderName,
    party,
    actorId: input.actorKind === "npp" && president.nppId ? president.nppId : input.actorId,
    now: input.now,
  });
  await cabinetMembersCollection(tx).insertOne(member);
  await setTerenaCabinetOfficeForHolder(tx, holder, input.positionId, input.now);
  pushTerenaCabinetHistory(
    state,
    historyEntry(options.historyType ?? (existing ? "replaced" : "appointed"), {
      positionId: input.positionId,
      member,
      actorKind: input.actorKind,
      actorId: input.actorId,
      actorName: president.characterName ?? "President",
      previous: existing,
      ...(options.historyReason ? { reason: options.historyReason } : {}),
      turn: input.currentTurn,
      at: input.now,
    })
  );
  delete state.vacancySince[input.positionId];
  state.revision += 1;
  if (options.persistState !== false) await writeTerenaExecutiveState(tx, state, input.now);
  const positionName = terenaExecutivePositionName(input.positionId);
  return {
    result: {
      status: existing ? 200 : 201,
      body: {
        message: `${holderName} appointed as ${positionName}.`,
        memberId: member._id.toHexString(),
        positionId: input.positionId,
        positionName,
        replaced: existing ? existing.characterName : null,
      },
    },
    state,
    member,
    previous: existing,
  };
}

export async function appointTerenaMinister(
  db: Db,
  input: TerenaCabinetAppointmentInput
): Promise<TerenaExecutiveCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid appointment time." } };
  }
  if (!terenaExecutivePositionExists(input.positionId)) {
    return { status: 400, body: { error: "Unknown ministerial office." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const outcome = await applyTerenaCabinetAppointment(tx, input);
    return outcome.result;
  });
}

export async function removeTerenaMinister(
  db: Db,
  input: {
    actorId: ObjectId;
    actorKind: TerenaExecutiveActorKind;
    positionId: string;
    reason?: string;
    now: Date;
    currentTurn: number;
  }
): Promise<TerenaExecutiveCommandResult> {
  if (!validTime(input.now, input.currentTurn)) {
    return { status: 400, body: { error: "Invalid removal time." } };
  }
  if (!terenaExecutivePositionExists(input.positionId)) {
    return { status: 400, body: { error: "Unknown ministerial office." } };
  }
  return withAtomicStatusResult(db, async (tx) => {
    const president = await findSeatedTerenaPresident(tx, {
      id: input.actorId,
      kind: input.actorKind,
    });
    if (!president) {
      return { status: 403, body: { error: "Only the seated President may remove ministers." } };
    }
    const order = await readTerenaConstitutionalOrder(tx);
    if (terenaCabinetRemovalNeedsConfirmation(order)) {
      return {
        status: 409,
        body: {
          error:
            "The constitutional order requires Assembly confirmation before a minister is dismissed.",
        },
      };
    }
    const member = await cabinetMembersCollection(tx).findOne({
      countryId: "TER",
      positionId: input.positionId,
    });
    if (!member) return { status: 404, body: { error: "That ministerial office is vacant." } };
    const removed = await cabinetMembersCollection(tx).deleteOne({
      _id: member._id,
      countryId: "TER",
      positionId: input.positionId,
    });
    if (removed.deletedCount !== 1) {
      return { status: 409, body: { error: "The cabinet changed. Please refresh." } };
    }
    await restoreTerenaCabinetOffices(tx, [member], input.now);
    const state = await readTerenaExecutiveState(tx);
    const reason = input.reason?.trim().slice(0, 240) || undefined;
    pushTerenaCabinetHistory(
      state,
      historyEntry("removed", {
        positionId: input.positionId,
        member,
        actorKind: input.actorKind,
        actorId: input.actorId,
        actorName: president.characterName ?? "President",
        reason,
        turn: input.currentTurn,
        at: input.now,
      })
    );
    if (!state.vacancySince[input.positionId]) {
      state.vacancySince[input.positionId] = { turn: input.currentTurn, at: input.now };
    }
    state.revision += 1;
    await writeTerenaExecutiveState(tx, state, input.now);
    const position = terenaExecutivePosition(input.positionId);
    return {
      status: 200,
      body: {
        message: `${member.characterName} removed as ${position?.name ?? input.positionId}.`,
        positionId: input.positionId,
        positionName: position?.name ?? input.positionId,
        memberId: member._id.toHexString(),
      },
    };
  });
}
