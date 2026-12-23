/** Native Terena governor state stored on the TER country game-state row. */
import type { TerenaGovernorCountResult } from "./rules/governors";

export interface TerenaGovernorVacancyRecord {
  receiptId: string;
  vacancyDate: string;
  reason: string;
  termEnd: string;
  regularPoll: string;
  regularAssumption: string;
  specialRequired: boolean;
  specialPollDeadline: string;
  status: "pending" | "no_special_election" | "by_election_scheduled" | "filled";
  electionId?: string;
}

export interface TerenaGovernorTermRecord {
  officeId: string;
  provinceId: string;
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  cycle: number;
  status: "sitting" | "continued" | "vacant" | "ended";
  holderIdentity: string | null;
  holderName: string | null;
  party: string | null;
  isNPP: boolean;
  nppId?: string | null;
  characterId?: string | null;
  source: "canonical_opening" | "native_election" | "vacancy";
  electionId?: string | null;
  electedAt?: string | null;
  endedAt?: string | null;
  endedReason?: string | null;
  vacancy?: TerenaGovernorVacancyRecord;
}

export interface TerenaGovernorCandidacy {
  id: string;
  electionId: string;
  provinceId: string;
  identity: string;
  nppId?: string | null;
  characterId?: string | null;
  name: string;
  party: string;
  isNPP: boolean;
  status: "active" | "withdrawn" | "elected" | "defeated";
  source: "human" | "npc";
  support: number;
  enteredAt: string;
  registeredTurn: number;
}

export interface TerenaGovernorBallotRecord {
  voterIdentity: string;
  rankings: string[];
  receivedTurn: number;
  source: "human" | "npc";
}

export interface TerenaGovernorElectionRecord {
  id: string;
  provinceId: string;
  officeId: string;
  cycle: number;
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  status: "upcoming" | "active" | "completed" | "cancelled";
  startTurn: number;
  primaryEndTurn: number;
  endTurn: number;
  reason: "regular" | "vacancy";
  vacancy?: TerenaGovernorVacancyRecord;
  candidacies: TerenaGovernorCandidacy[];
  ballots: Record<string, TerenaGovernorBallotRecord>;
  count?: TerenaGovernorCountResult;
  winnerIdentity?: string | null;
  certifiedAt?: string;
  certifiedTurn?: number;
  seatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TerenaGovernorState {
  version: 1;
  revision: number;
  current: Record<string, TerenaGovernorTermRecord>;
  history: TerenaGovernorTermRecord[];
  elections: TerenaGovernorElectionRecord[];
}
