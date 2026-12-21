import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { readTerenaProvincialInstitutions } from "@/lib/countries/ter/provincialAssemblies";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import geography from "@/lib/countries/ter/data/terena_geography.json";
import { ProvincesClient } from "./ProvincesClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Provincial Assemblies"),
  description:
    "Terena's provincial assemblies: seated delegates, presiding officers, motions, priorities and ratification.",
};

export default async function ProvincesPage() {
  const db = await getDb();
  const [institutions, game, auth] = await Promise.all([
    readTerenaProvincialInstitutions(db).catch(() => null),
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
  let playerDelegate: { provinceId: string; organizationId: string; identity: string } | null =
    null;
  if (auth && institutions) {
    const character = await getCharacterByUserId(db, auth.userId).catch(() => null);
    if (character) {
      const identity = `player:${character._id.toHexString()}`;
      for (const assembly of institutions.assemblies) {
        const delegate = assembly.delegates.find((row) => row.identity === identity);
        if (delegate) {
          playerDelegate = {
            provinceId: assembly.provinceId,
            organizationId: delegate.organizationId,
            identity,
          };
          break;
        }
      }
    }
  }
  return (
    <ProvincesClient
      initialInstitutions={institutions}
      provinces={geography.provinces.map((row) => ({ id: row.id, name: row.name }))}
      turn={turn}
      date={date}
      signedIn={Boolean(auth)}
      playerDelegate={playerDelegate}
    />
  );
}
