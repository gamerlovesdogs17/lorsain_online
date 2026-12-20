import type { ObjectId } from "mongodb";
import type { CountryId } from "@/lib/constants/countriesCoreTables";

export type NationalPartyElectionStatus = "voting" | "completed" | "cancelled";
export type NationalPartyElectionPosition = "chair" | "viceChair" | "treasurer";

export interface NationalPartyElection {
  _id: ObjectId;
  partyId: string;
  /** Country ID to distinguish parties with the same sequentialId across countries */
  countryId: CountryId;
  position: NationalPartyElectionPosition;
  status: NationalPartyElectionStatus;
  /** Serializes a committee appointment with this election closing. */
  interimChairRevision?: number;
  startTime: Date;
  endTime: Date;
  startTurn: number;
  endTurn: number;
  durationTurns: number;
  winnerId: ObjectId | null;
  /**
   * Marks the accelerated 12-turn chair election spawned per party while the
   * live pre-iteration founding phase is active. Founding elections waive the
   * 24h new-character cooldown and the party-tenure gate for entry and voting,
   * so brand-new players can seat their first chair at iteration start.
   */
  founding?: boolean;
  /**
   * Turn on which quorum acceleration was applied. Set exactly once per
   * election; prevents re-halving. Not applied on a party's first
   * completed-chair cycle. Undefined when never triggered.
   */
  quorumAcceleratedAtTurn?: number;
  /**
   * The pre-acceleration `endTurn` — the turn this election would naturally
   * have ended on. Recorded only when quorum acceleration shortens the timer.
   * `createMissingNationalElections` uses it to defer recreating this position
   * until the natural cycle end, so the accelerated chair re-syncs with
   * viceChair/treasurer instead of drifting permanently ahead.
   */
  originalEndTurn?: number;
  cancelledById?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface NationalPartyVote {
  _id: ObjectId;
  electionId: ObjectId;
  voterId: ObjectId;
  candidateId: ObjectId;
  votedAt: Date;
  /** Voter's partyInfluence at vote time — stored when leadershipElectionMethod is "influence" */
  voterPartyInfluence?: number;
  /** Terena internal leadership ballot weight resolved from the party rule. */
  voterWeight?: number;
  /** Set when a Terena NPC cast this ballot through the native political activity phase. */
  voterIsNpp?: boolean;
}

export interface NationalPartyCandidate {
  _id: ObjectId;
  electionId: ObjectId;
  characterId: ObjectId;
  characterName: string;
  partyId?: string;
  countryId?: CountryId;
  position: NationalPartyElectionPosition;
  enteredAt: Date;
  withdrawnAt?: Date;
  /** Set when the parent election resolves and the candidacy is terminalized. */
  resolvedAt?: Date;
  // "withdrawn" = the player chose to leave; "completed" = the election concluded.
  status: "active" | "withdrawn" | "completed";
  /** Terena NPC candidacies store the NPP id in characterId to use the native unique index. */
  isNpp?: boolean;
  nppId?: ObjectId;
  /** Persisted endorsements from actual Assembly members, factions or party officers. */
  endorsements?: Array<{
    id: string;
    source: "assembly_caucus" | "faction" | "npc" | "player";
    name: string;
    endorserId?: string;
    weight?: number;
  }>;
}
