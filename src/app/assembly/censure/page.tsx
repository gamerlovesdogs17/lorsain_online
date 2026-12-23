import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { readTerenaCensure } from "@/lib/countries/ter/executive/censure/read";
import { ASSEMBLY_NAV, SectionNav } from "@/components/lorsain/SectionNav";
import { CensureClient } from "./CensureClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Ministerial censure"),
  description:
    "National Assembly censure motions against Terena ministers, voting records and outcomes.",
};

export default async function CensurePage() {
  const db = await getDb();
  const [authUser, gameState] = await Promise.all([
    getAuthUser().catch(() => null),
    getGameState(db),
  ]);
  const character = authUser
    ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
    : null;
  const initialModel = await readTerenaCensure(db, {
    viewerCharacterId: character?._id ?? null,
    currentTurn: gameState?.currentTurn ?? 0,
  }).catch(() => null);
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={ASSEMBLY_NAV} label="Assembly sections" />
        <CensureClient initialModel={initialModel} />
      </div>
    </div>
  );
}
