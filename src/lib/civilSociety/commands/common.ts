import { ObjectId, type Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type {
  CivilSocietyCategory,
  CivilSocietyMembership,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";
import {
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { withSessionDb } from "@/lib/db/sessionDb";
import { getGameStatePresetOrDefault } from "@/lib/db/collections/gameState";
import {
  buildPersonalBalanceInc,
  getHomeCurrency,
  getPersonalBalance,
} from "@/lib/currency/characterFunds";
import { clamp } from "../rules";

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

export function fail(status: number, error: string): CivilSocietyCommandResult {
  return { ok: false, status, error };
}

export function cleanTitle(value: string, max = 120): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

export function hasBlockedWords(value: string): boolean {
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

export function isLeader(org: CivilSocietyOrganization, characterId: ObjectId): boolean {
  return (
    org.leadership.kind === "character" && org.leadership.characterId?.equals(characterId) === true
  );
}

export function upsertRelationship(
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

export async function chargeCharacterAction(character: Character, cost: number): Promise<boolean> {
  return (character.actions ?? 0) >= cost;
}

export async function runCharacterPayment(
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
