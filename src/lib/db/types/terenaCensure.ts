import type { ObjectId } from "mongodb";

export type TerenaCensureStatus = "debating" | "voting" | "passed" | "failed" | "cancelled";

export type TerenaCensureChoice = "censure" | "oppose" | "abstain";

export type TerenaCensureCancelReason = "office-vacant" | "holder-changed" | "assembly-unavailable";

export interface TerenaCensureTargetSnapshot {
  cabinetMemberId: ObjectId;
  positionId: string;
  positionName: string;
  holderKind: "character" | "npp";
  characterId?: ObjectId;
  nppId?: ObjectId;
  holderName: string;
  party?: string;
  appointedAt?: Date;
}

export interface TerenaCensureVote {
  choice: TerenaCensureChoice;
  voterKind: "human" | "npp";
  voterName: string;
  party?: string;
  seats: number;
  castTurn: number;
  castAt: Date;
}

export interface TerenaCensureTally {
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

export interface TerenaCensureCertification {
  outcome: "removed" | "retained" | "cancelled";
  at: Date;
  turn: number;
  totalSeats: number;
  seatsRequired: number;
  seatsFor: number;
  seatsAgainst: number;
  seatsAbstain: number;
  seatsNotVoting: number;
  thresholdMet: boolean;
  removedCabinetMemberId?: ObjectId;
  removedHolderName?: string;
  removedHolderKind?: "character" | "npp";
  positionId: string;
  positionName: string;
  cancelReason?: TerenaCensureCancelReason;
}

export interface TerenaCensureMotion {
  _id: ObjectId;
  countryId: "TER";
  status: TerenaCensureStatus;
  target: TerenaCensureTargetSnapshot;
  filedByCharacterId: ObjectId;
  filedByName: string;
  filedByParty?: string;
  filedTurn: number;
  statement?: string;
  debateEndsTurn: number;
  votingStartsTurn: number;
  votingEndsTurn: number;
  actionRevision: number;
  votes: Record<string, TerenaCensureVote>;
  totalSeatsAtFiling: number;
  seatsRequiredAtFiling: number;
  tally?: TerenaCensureTally;
  certification?: TerenaCensureCertification;
  retryAfterTurn?: number | null;
  cancelReason?: TerenaCensureCancelReason | null;
  resolvedTurn?: number | null;
  resolvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
