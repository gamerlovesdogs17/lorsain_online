import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sitePageTitle } from "@/lib/siteBrand";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { getGameTime } from "@/lib/time/gameTime";
import { loadTerenaAssemblyBallotPage } from "@/lib/countries/ter/ballotPage";
import { HumanAssemblyBallotClient } from "./HumanAssemblyBallotClient";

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
  const gameTime = await getGameTime();
  const { isTerena, provinceName, elections } = await loadTerenaAssemblyBallotPage(db, character);

  return (
    <HumanAssemblyBallotClient
      data={{
        characterName: character.name,
        provinceName,
        isTerena,
        currentTurn: gameTime.currentTurn,
        elections,
      }}
    />
  );
}
