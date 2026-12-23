/**
 * Durable Terena executive state stored on the country game state.
 * The state keeps bounded cabinet history, regulation review records, treaty
 * ratification records and autonomous NPC decision cooldowns.
 */
import { ObjectId, type Db } from "mongodb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";

export type TerenaCabinetEventType =
  "appointed" | "replaced" | "removed" | "vacancy-filled" | "office-vacated";

export type TerenaExecutiveRegulationKind = "major_regulation" | "minor_regulation" | "directive";
export type TerenaExecutiveRegulationStatus = "under_review" | "effective" | "annulled" | "revoked";
export type TerenaRegulationVoteChoice = "annul" | "uphold" | "abstain";

export type TerenaTreatyCategory = "trade" | "defence" | "cooperation" | "other";
export type TerenaTreatyStatus = "voting" | "ratified" | "rejected" | "withdrawn";
export type TerenaTreatyVoteChoice = "ratify" | "reject" | "abstain";

export interface TerenaPolicyStance {
  economic: number;
  social: number;
}

export interface TerenaCabinetHistoryEntry {
  id: ObjectId;
  type: TerenaCabinetEventType;
  positionId: string;
  holderKind: "character" | "npp" | null;
  holderId: ObjectId | null;
  holderName: string | null;
  previousHolderKind?: "character" | "npp" | null;
  previousHolderId?: ObjectId | null;
  previousHolderName?: string | null;
  actorKind: "character" | "npp" | "system";
  actorId: ObjectId | null;
  actorName: string;
  reason?: string;
  turn: number;
  at: Date;
}

export interface TerenaRegulationVote {
  choice: TerenaRegulationVoteChoice;
  voterKind: "human" | "npp";
  voterName: string;
  party?: string;
  seats: number;
  castTurn: number;
  castAt: Date;
}

export interface TerenaTreatyVote {
  choice: TerenaTreatyVoteChoice;
  voterKind: "human" | "npp";
  voterName: string;
  party?: string;
  seats: number;
  castTurn: number;
  castAt: Date;
}

export interface TerenaChamberTally {
  totalSeats: number;
  seatsFor: number;
  seatsAgainst: number;
  seatsAbstain: number;
  seatsNotVoting: number;
  seatsRequired: number;
  thresholdMet: boolean;
  eligibleVoters: number;
  votesCast: number;
  ballotsFor: number;
  ballotsAgainst: number;
  ballotsAbstain: number;
  computedTurn: number;
  computedAt: Date;
}

export interface TerenaExecutiveRegulation {
  _id: ObjectId;
  kind: TerenaExecutiveRegulationKind;
  title: string;
  text: string;
  legalBasis: string;
  scope: string;
  issuerKind: "character" | "npp";
  issuerId: ObjectId;
  issuerName: string;
  issuerParty?: string | null;
  issuerStance?: TerenaPolicyStance | null;
  issuedTurn: number;
  issuedAt: Date;
  status: TerenaExecutiveRegulationStatus;
  reviewEndsTurn: number | null;
  seatsRequired: number | null;
  totalSeatsAtIssue: number | null;
  votes: Record<string, TerenaRegulationVote>;
  tally?: TerenaChamberTally | null;
  decidedTurn?: number | null;
  decidedAt?: Date | null;
  revokedTurn?: number | null;
  revokedAt?: Date | null;
}

export interface TerenaTreaty {
  _id: ObjectId;
  title: string;
  summary: string;
  partner: string;
  category: TerenaTreatyCategory;
  status: TerenaTreatyStatus;
  proposedByKind: "character" | "npp";
  proposedById: ObjectId;
  proposedByName: string;
  proposedByParty?: string | null;
  proposedByStance?: TerenaPolicyStance | null;
  proposedTurn: number;
  proposedAt: Date;
  requiresAssemblyApproval: boolean;
  votingStartsTurn: number | null;
  votingEndsTurn: number | null;
  seatsRequired: number | null;
  totalSeatsAtProposal: number | null;
  votes: Record<string, TerenaTreatyVote>;
  tally?: TerenaChamberTally | null;
  decidedTurn?: number | null;
  decidedAt?: Date | null;
  withdrawalReason?: string | null;
  withdrawnTurn?: number | null;
}

export interface TerenaNpcExecutiveActionState {
  lastTurn: number;
  lastKind: string;
  count: number;
}

export interface TerenaExecutiveState {
  revision: number;
  regulations: TerenaExecutiveRegulation[];
  treaties: TerenaTreaty[];
  cabinetHistory: TerenaCabinetHistoryEntry[];
  vacancySince: Record<string, { turn: number; at: Date }>;
  npcActions: Record<string, TerenaNpcExecutiveActionState>;
}

export function emptyTerenaExecutiveState(): TerenaExecutiveState {
  return {
    revision: 0,
    regulations: [],
    treaties: [],
    cabinetHistory: [],
    vacancySince: {},
    npcActions: {},
  };
}

function plainRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function validSinceMap(value: unknown): Record<string, { turn: number; at: Date }> {
  const out: Record<string, { turn: number; at: Date }> = {};
  for (const [key, entry] of Object.entries(plainRecord(value))) {
    const row = plainRecord(entry);
    if (
      typeof row.turn === "number" &&
      Number.isSafeInteger(row.turn) &&
      row.turn >= 1 &&
      row.at instanceof Date
    ) {
      out[key] = { turn: row.turn, at: row.at };
    }
  }
  return out;
}

function validNpcActions(value: unknown): Record<string, TerenaNpcExecutiveActionState> {
  const out: Record<string, TerenaNpcExecutiveActionState> = {};
  for (const [key, entry] of Object.entries(plainRecord(value))) {
    const row = plainRecord(entry);
    if (
      typeof row.lastTurn === "number" &&
      Number.isSafeInteger(row.lastTurn) &&
      typeof row.lastKind === "string" &&
      typeof row.count === "number" &&
      Number.isSafeInteger(row.count)
    ) {
      out[key] = { lastTurn: row.lastTurn, lastKind: row.lastKind, count: row.count };
    }
  }
  return out;
}

export function normalizeTerenaExecutiveState(value: unknown): TerenaExecutiveState {
  const raw = plainRecord(value);
  const base = emptyTerenaExecutiveState();
  return {
    revision:
      typeof raw.revision === "number" && Number.isSafeInteger(raw.revision) && raw.revision >= 0
        ? raw.revision
        : base.revision,
    regulations: Array.isArray(raw.regulations)
      ? (raw.regulations as TerenaExecutiveRegulation[])
      : [],
    treaties: Array.isArray(raw.treaties) ? (raw.treaties as TerenaTreaty[]) : [],
    cabinetHistory: Array.isArray(raw.cabinetHistory)
      ? (raw.cabinetHistory as TerenaCabinetHistoryEntry[])
      : [],
    vacancySince: validSinceMap(raw.vacancySince),
    npcActions: validNpcActions(raw.npcActions),
  };
}

export async function readTerenaExecutiveState(db: Db): Promise<TerenaExecutiveState> {
  const row = await countryGameStatesCollection<{ _id: string } & Record<string, unknown>>(
    db
  ).findOne({ _id: "TER" }, { projection: { terenaExecutive: 1 } });
  return normalizeTerenaExecutiveState(row?.terenaExecutive);
}

export async function writeTerenaExecutiveState(
  db: Db,
  state: TerenaExecutiveState,
  now: Date
): Promise<void> {
  await countryGameStatesCollection<{ _id: string } & Record<string, unknown>>(db).updateOne(
    { _id: "TER" },
    { $set: { terenaExecutive: state, updatedAt: now } },
    { upsert: true }
  );
}

export async function readTerenaApprovalRating(db: Db): Promise<number | null> {
  const row = await countryGameStatesCollection<{ _id: string } & Record<string, unknown>>(
    db
  ).findOne({ _id: "TER" }, { projection: { approvalRating: 1 } });
  const value = row?.approvalRating;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
