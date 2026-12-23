import type { Db, ObjectId } from "mongodb";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { terenaAssemblyBallotsCollection } from "@/lib/db/repositories/terenaAssemblyBallots";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import {
  TERENA_BALLOT_DISTRICTS as DISTRICTS,
  TERENA_BALLOT_PROVINCES as PROVINCES,
} from "./ballotDirectory";
import { terenaAssemblyElectionKind } from "./rules/assemblyElection";
import { isTerenaCountryId } from "./countryScope";

export interface AssemblyBallotCandidateView {
  id: string;
  name: string;
  party: string;
  partyName: string;
  isNPP: boolean;
}

export interface AssemblyBallotCastView {
  preferences: string[];
  castAtTurn: number;
}

export interface AssemblyBallotElectionView {
  electionId: string;
  districtId: string;
  districtName: string;
  provinceName: string;
  kind: "regular" | "special";
  seats: number;
  startTurn: number | null;
  endTurn: number | null;
  candidates: AssemblyBallotCandidateView[];
  castBallot: AssemblyBallotCastView | null;
}

export async function loadTerenaAssemblyBallotPage(
  db: Db,
  character: { _id: ObjectId; countryId: string; homeState: string }
): Promise<{
  isTerena: boolean;
  provinceName: string | null;
  elections: AssemblyBallotElectionView[];
}> {
  const homeProvince = PROVINCES.find((row) => row.id === character.homeState);
  if (!isTerenaCountryId(character.countryId)) {
    return { isTerena: false, provinceName: homeProvince?.name ?? null, elections: [] };
  }
  const open = await electionsCollection(db)
    .find(
      {
        countryId: "TER",
        electionType: { $in: ["terAssembly", "special_terAssembly"] },
        status: "active",
      },
      {
        projection: {
          _id: 1,
          electionType: 1,
          state: 1,
          status: 1,
          startTurn: 1,
          endTurn: 1,
          totalSeats: 1,
        },
      }
    )
    .sort({ endTurn: 1, state: 1 })
    .toArray();
  const ids = open.map((election) => election._id);
  const [candidates, ownBallots, parties] = await Promise.all([
    ids.length
      ? electionCandidatesCollection(db)
          .find(
            { electionId: { $in: ids }, status: "active" },
            { projection: { _id: 1, electionId: 1, characterName: 1, party: 1, isNPP: 1 } }
          )
          .toArray()
      : [],
    ids.length
      ? terenaAssemblyBallotsCollection(db)
          .find({ characterId: character._id, electionId: { $in: ids } })
          .toArray()
      : [],
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1 } })
      .toArray(),
  ]);
  const partyName = new Map(
    parties.map((party) => [String(party.sequentialId), String(party.name)])
  );
  const ballotByElection = new Map(
    ownBallots.map((ballot) => [
      ballot.electionId.toHexString(),
      { preferences: ballot.preferences, castAtTurn: ballot.castAtTurn },
    ])
  );
  const elections = open.flatMap((election): AssemblyBallotElectionView[] => {
    const district = DISTRICTS.find((row) => row.id === election.state);
    const kind = terenaAssemblyElectionKind(election.electionType);
    if (!district || !kind) return [];
    const field = candidates
      .filter((candidate) => candidate.electionId.equals(election._id))
      .map((candidate) => ({
        id: candidate._id.toHexString(),
        name: candidate.characterName,
        party: candidate.party,
        partyName:
          candidate.party === "independent"
            ? "Independent"
            : (partyName.get(candidate.party) ?? "Independent"),
        isNPP: candidate.isNPP === true,
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const province = PROVINCES.find((row) => row.id === district.plurality_province_id);
    return [
      {
        electionId: election._id.toHexString(),
        districtId: district.id,
        districtName: district.name,
        provinceName: province?.name ?? district.plurality_province_id,
        kind,
        seats: election.totalSeats ?? district.seats,
        startTurn: typeof election.startTurn === "number" ? election.startTurn : null,
        endTurn: typeof election.endTurn === "number" ? election.endTurn : null,
        candidates: field,
        castBallot: ballotByElection.get(election._id.toHexString()) ?? null,
      },
    ];
  });
  return {
    isTerena: true,
    provinceName: homeProvince?.name ?? null,
    elections,
  };
}
