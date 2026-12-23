import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sitePageTitle } from "@/lib/siteBrand";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { getGameTime } from "@/lib/time/gameTime";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { terenaAssemblyBallotsCollection } from "@/lib/db/repositories/terenaAssemblyBallots";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import {
  TERENA_BALLOT_DISTRICTS as DISTRICTS,
  TERENA_BALLOT_PROVINCES as PROVINCES,
} from "@/lib/countries/ter/ballotDirectory";
import { terenaAssemblyElectionKind } from "@/lib/countries/ter/rules/assemblyElection";
import {
  HumanAssemblyBallotClient,
  type AssemblyBallotElectionView,
} from "./HumanAssemblyBallotClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Assembly ballot"),
  description: "Cast your ranked ballot in an open Terena National Assembly election.",
};

export default async function AssemblyBallotPage() {
  const user = await getAuthUserWithCharacter();
  if (!user?.character) redirect("/login");
  const character = user.character;
  const db = await getDb();
  const isTerena = character.countryId === "TER";
  const gameTime = await getGameTime();
  const homeProvince = PROVINCES.find((row) => row.id === character.homeState);

  let elections: AssemblyBallotElectionView[] = [];
  if (isTerena) {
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
      parties.map((party) => [String(party.sequentialId), party.name as string])
    );
    const ballotByElection = new Map(
      ownBallots.map((ballot) => [
        ballot.electionId.toHexString(),
        { preferences: ballot.preferences, castAtTurn: ballot.castAtTurn },
      ])
    );
    elections = open.flatMap((election) => {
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
      const view: AssemblyBallotElectionView = {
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
      };
      return [view];
    });
  }

  return (
    <HumanAssemblyBallotClient
      data={{
        characterName: character.name,
        provinceName: homeProvince?.name ?? null,
        isTerena,
        currentTurn: gameTime.currentTurn,
        elections,
      }}
    />
  );
}
