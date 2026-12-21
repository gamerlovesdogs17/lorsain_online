import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { getTerenaCourtReadModel } from "@/lib/countries/ter/judicial";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";
import { CourtClient } from "./CourtClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Constitutional Court"),
  description:
    "The Constitutional Court of Terena: Justices, vacancies, appointments, confirmation ballots and constitutional cases.",
};

export default async function CourtPage() {
  const db = await getDb();
  const [court, game, auth] = await Promise.all([
    getTerenaCourtReadModel(db).catch(() => null),
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, startingYear: 1, preIteration: 1, preIterationTurns: 1 } }
      )
      .catch(() => null),
    getAuthUser().catch(() => null),
  ]);
  const turn = game?.currentTurn ?? 1;
  const date = terenaCivilDateAtTurn(turn, game?.startingYear ?? 2028, {
    preIterationActive: game?.preIteration?.active,
    preIterationTurns: game?.preIterationTurns,
  });
  let roles = { president: false, assembly: false, justice: false, citizen: false };
  if (auth) {
    const character = await getCharacterByUserId(db, auth.userId).catch(() => null);
    if (character) {
      const offices = await electedOfficialsCollection(db)
        .find(
          { countryId: "TER", characterId: character._id, seatsHeld: { $gt: 0 } },
          { projection: { officeType: 1 } }
        )
        .toArray()
        .catch(() => []);
      const types = new Set(offices.map((row) => row.officeType));
      roles = {
        president: types.has("president"),
        assembly: types.has("terAssembly"),
        justice: types.has("constitutional_court_justice"),
        citizen: isTerenaCountry(character.countryId),
      };
    }
  }
  return (
    <CourtClient
      initialCourt={court}
      turn={turn}
      date={date}
      signedIn={Boolean(auth)}
      roles={roles}
    />
  );
}
