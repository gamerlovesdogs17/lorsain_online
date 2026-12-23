import { ObjectId, type Db } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { terenaAssemblyBallotsCollection } from "@/lib/db/repositories/terenaAssemblyBallots";
import type { TerenaAssemblyBallot } from "@/lib/db/types/terenaAssemblyBallot";
import { isDuplicateKeyError } from "@/lib/elections/duplicateKey";
import type { RankedBallot } from "@/lib/elections/rules/prStv";
import geography from "../data/terena_geography.json";
import {
  mustUseTerenaAssemblyLifecycle,
  terenaAssemblyElectionKind,
} from "../rules/assemblyElection";
import {
  mergeTerenaAssemblyCountBallots,
  terenaAssemblyResidencyGap,
  terenaAssemblyVotingWindow,
  validateTerenaRankedBallotPreferences,
  type TerenaAssemblyBallotRefusal,
} from "./humanAssemblyBallotRules";

const DISTRICTS = geography.constituencies as readonly {
  id: string;
  name: string;
  seats: number;
  province_population_shares: { province_id: string; share: number }[];
}[];

export interface CastTerenaHumanAssemblyBallotInput {
  electionId: ObjectId;
  characterId: ObjectId;
  preferences: readonly string[];
  now: Date;
  currentTurn: number;
}

export type CastTerenaHumanAssemblyBallotResult =
  | {
      ok: true;
      ballotId: string;
      electionId: string;
      constituencyId: string;
      preferences: string[];
      castAtTurn: number;
      message: string;
    }
  | TerenaAssemblyBallotRefusal;

function refuse(
  status: TerenaAssemblyBallotRefusal["status"],
  message: string
): TerenaAssemblyBallotRefusal {
  return { ok: false, status, message };
}

export async function castTerenaHumanAssemblyBallot(
  db: Db,
  input: CastTerenaHumanAssemblyBallotInput
): Promise<CastTerenaHumanAssemblyBallotResult> {
  if (
    !(input.electionId instanceof ObjectId) ||
    !(input.characterId instanceof ObjectId) ||
    !Number.isFinite(input.now.getTime()) ||
    !Number.isSafeInteger(input.currentTurn) ||
    input.currentTurn < 1
  )
    return refuse(400, "Invalid ballot request.");

  try {
    return await withSessionDb(db, async (tx) => {
      const [election, character] = await Promise.all([
        electionsCollection(tx).findOne(
          { _id: input.electionId, countryId: "TER" },
          {
            projection: {
              countryId: 1,
              electionType: 1,
              status: 1,
              state: 1,
              startTurn: 1,
              endTurn: 1,
              totalSeats: 1,
            },
          }
        ),
        charactersCollection(tx).findOne(
          { _id: input.characterId, countryId: "TER" },
          { projection: { name: 1, homeState: 1, countryId: 1 } }
        ),
      ]);
      if (!election) return refuse(404, "Terena Assembly election not found.");
      if (!mustUseTerenaAssemblyLifecycle(election))
        return refuse(400, "This contest is not a Terenan Assembly election.");
      const window = terenaAssemblyVotingWindow(election, input.currentTurn);
      if (!window.open) return refuse(409, window.message);
      const district = DISTRICTS.find((row) => row.id === election.state);
      const kind = terenaAssemblyElectionKind(election.electionType);
      if (
        !district ||
        !kind ||
        (kind === "regular" ? election.totalSeats !== district.seats : election.totalSeats !== 1)
      )
        return refuse(409, "This Assembly contest is unavailable.");
      if (!character)
        return refuse(403, "A Terenan character is required to vote in this election.");
      const residencyGap = terenaAssemblyResidencyGap({
        countryId: character.countryId,
        homeState: character.homeState,
        districtProvinceIds: district.province_population_shares.map((row) => row.province_id),
      });
      if (residencyGap) return refuse(403, residencyGap);

      const field = await electionCandidatesCollection(tx)
        .find({ electionId: election._id, status: "active" }, { projection: { _id: 1 } })
        .toArray();
      const candidateIds = field.map((row) => row._id.toHexString());
      if (candidateIds.length === 0)
        return refuse(409, "No candidates are on the ballot in this election.");
      const validated = validateTerenaRankedBallotPreferences(input.preferences, candidateIds);
      if (!validated.ok) return refuse(400, validated.message);

      const existing = await terenaAssemblyBallotsCollection(tx).findOne({
        electionId: election._id,
        characterId: character._id,
      });
      if (existing)
        return refuse(
          409,
          "You already cast a ballot in this election. Ballots cannot be changed after casting."
        );

      const ballotId = new ObjectId();
      const ballot: TerenaAssemblyBallot = {
        _id: ballotId,
        countryId: "TER",
        electionId: election._id,
        characterId: character._id,
        characterName: character.name,
        constituencyId: district.id,
        preferences: validated.preferences,
        weight: 1,
        castAtTurn: input.currentTurn,
        castAt: input.now,
      };
      await terenaAssemblyBallotsCollection(tx).insertOne(ballot);
      return {
        ok: true as const,
        ballotId: ballotId.toHexString(),
        electionId: election._id.toHexString(),
        constituencyId: district.id,
        preferences: validated.preferences,
        castAtTurn: input.currentTurn,
        message: "Your ranked ballot has been recorded.",
      };
    });
  } catch (error) {
    if (isDuplicateKeyError(error))
      return refuse(
        409,
        "You already cast a ballot in this election. Ballots cannot be changed after casting."
      );
    throw error;
  }
}

export async function readTerenaHumanAssemblyBallot(
  db: Db,
  electionId: ObjectId,
  characterId: ObjectId
): Promise<TerenaAssemblyBallot | null> {
  return terenaAssemblyBallotsCollection(db).findOne({ electionId, characterId });
}

export async function loadTerenaHumanAssemblyBallotsForCount(
  db: Db,
  electionIds: readonly ObjectId[]
): Promise<Map<string, Array<Pick<TerenaAssemblyBallot, "preferences">>>> {
  const byElection = new Map<string, Array<Pick<TerenaAssemblyBallot, "preferences">>>();
  if (electionIds.length === 0) return byElection;
  const rows = await terenaAssemblyBallotsCollection<
    Pick<TerenaAssemblyBallot, "electionId" | "preferences">
  >(db)
    .find(
      { electionId: { $in: [...electionIds] } },
      { projection: { electionId: 1, preferences: 1 } }
    )
    .toArray();
  for (const row of rows) {
    const key = row.electionId.toHexString();
    const list = byElection.get(key) ?? [];
    list.push({ preferences: row.preferences });
    byElection.set(key, list);
  }
  return byElection;
}

/**
 * Count-side helper for the Assembly lifecycle host. Call it with the resident
 * (NPP-synthesized) ballots for the contest and the field of active candidates;
 * it returns the merged source ballots with each valid human ballot weighted 1.
 */
export async function mergeStoredTerenaHumanBallotsIntoCount(
  db: Db,
  electionId: ObjectId,
  activeCandidateIds: readonly string[],
  residentBallots: readonly RankedBallot[]
): Promise<{ ballots: RankedBallot[]; humanBallotsCounted: number; humanBallotsSkipped: number }> {
  const stored = await terenaAssemblyBallotsCollection<Pick<TerenaAssemblyBallot, "preferences">>(
    db
  )
    .find({ electionId }, { projection: { preferences: 1 } })
    .toArray();
  return mergeTerenaAssemblyCountBallots(residentBallots, stored, activeCandidateIds);
}
