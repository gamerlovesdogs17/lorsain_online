import type { ObjectId } from "mongodb";

export type TerenaLeadershipOffice = "floorLeader" | "whip";

export type TerenaLeadershipElectionStatus = "nominating" | "voting" | "completed" | "cancelled";

export type TerenaLeadershipReason =
  "initial" | "new_term" | "vacancy" | "challenge" | "succession";

export type TerenaLeadershipTermEndReason =
  "lost_mandate" | "party_changed" | "resigned" | "replaced" | "election_voided";

export interface TerenaLeadershipCandidate {
  _id: ObjectId;
  identity: string;
  name: string;
  party: string;
  partyName: string;
  isNPP: boolean;
  nppId: ObjectId | null;
  characterId: ObjectId | null;
  memberOfficeId: ObjectId;
  constituencyId: string | null;
  avatarUrl?: string | null;
  sequentialId?: number | null;
  nominatedBy: "self" | "npc_delegation" | "canonical";
  nominatedTurn: number;
}

export interface TerenaLeadershipBallot {
  candidateId: string;
  castTurn: number;
  castAt: Date;
  source: "human" | "npc";
}

export interface TerenaLeadershipRound {
  round: 1 | 2;
  candidateIds: string[];
  votes: Record<string, number>;
  ballotsCast: number;
  quorum: number;
  quorumMet: boolean;
  majorityThreshold: number;
  outcome: "elected" | "runoff" | "no-quorum";
  winnerCandidateId?: string;
  runoffCandidateIds?: string[];
  tieBreak?: "candidate_id";
  endedTurn: number;
}

export interface TerenaLeadershipElection {
  _id: ObjectId;
  countryId: "TER";
  party: string;
  partyName: string;
  office: TerenaLeadershipOffice;
  cycle: number;
  reason: TerenaLeadershipReason;
  status: TerenaLeadershipElectionStatus;
  openedTurn: number;
  nominationEndsTurn: number;
  votingEndsTurn: number;
  runoffEndsTurn?: number | null;
  quorumExtensions: number;
  candidates: TerenaLeadershipCandidate[];
  ballots: Record<string, TerenaLeadershipBallot>;
  rounds: TerenaLeadershipRound[];
  winnerIdentity?: string | null;
  winnerName?: string | null;
  completedTurn?: number | null;
  completedAt?: Date | null;
  cancelledReason?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TerenaLeadershipTerm {
  _id: ObjectId;
  countryId: "TER";
  party: string;
  partyName: string;
  office: TerenaLeadershipOffice;
  holderIdentity: string;
  holderName: string;
  isNPP: boolean;
  nppId: ObjectId | null;
  characterId: ObjectId | null;
  memberOfficeId: ObjectId | null;
  cycle: number;
  electedTurn: number;
  endedTurn: number | null;
  endedReason: TerenaLeadershipTermEndReason | null;
  source: "canonical_opening" | "election";
  electionId?: ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type TerenaWhipRecommendationChoice = "support" | "oppose" | "abstain";

export interface TerenaFloorLeaderPriority {
  _id: ObjectId;
  countryId: "TER";
  party: string;
  billId: ObjectId;
  priority: "priority" | "oppose";
  note?: string | null;
  issuedByIdentity: string;
  issuedByName: string;
  issuedTurn: number;
  issuedAt: Date;
  active: boolean;
  supersededAt?: Date | null;
}

export interface TerenaWhipRecommendation {
  _id: ObjectId;
  countryId: "TER";
  party: string;
  billId: ObjectId;
  issuedByIdentity: string;
  issuedByName: string;
  recommendation: TerenaWhipRecommendationChoice;
  note?: string | null;
  issuedTurn: number;
  issuedAt: Date;
  active: boolean;
  supersededAt?: Date | null;
}
