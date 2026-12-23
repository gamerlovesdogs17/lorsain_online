import type { ObjectId } from "mongodb";

/**
 * A human character's ranked ballot in one Terena Assembly contest.
 * Ballots are immutable after insertion and are never synthesized or altered
 * by the autonomous NPC count.
 */
export interface TerenaAssemblyBallot {
  _id: ObjectId;
  countryId: "TER";
  electionId: ObjectId;
  characterId: ObjectId;
  characterName: string;
  constituencyId: string;
  /** Candidate document ids in the voter's ranked order. */
  preferences: string[];
  /** One human ballot counts as one resident ballot in the PR-STV count. */
  weight: 1;
  castAtTurn: number;
  castAt: Date;
}
