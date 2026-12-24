import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { readTerenaExecutivePage } from "@/lib/countries/ter/executive/read";
import { GOVERNMENT_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { ExecutiveClient } from "./ExecutiveClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Executive powers"),
  description:
    "Terena cabinet appointments, executive regulations and treaties before the National Assembly.",
};

export default async function ExecutivePage() {
  const db = await getDb();
  const [authUser, gameState] = await Promise.all([
    getAuthUser().catch(() => null),
    getGameState(db),
  ]);
  const character = authUser
    ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
    : null;
  const initialModel = await readTerenaExecutivePage(db, {
    viewerCharacterId: character?._id ?? null,
    currentTurn: gameState?.currentTurn ?? 0,
  }).catch(() => null);
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Terena Republic · Executive and Assembly review"
          title="Executive powers"
          lede="The President appoints and removes ministers, issues lawful regulations and proposes treaties. The National Assembly reviews regulations and votes on treaties according to the constitutional order in force."
          emblem="government"
          tabs={GOVERNMENT_NAV}
          tabLabel="Executive sections"
          stats={[
            {
              label: "Current turn",
              value: initialModel?.currentTurn ?? gameState?.currentTurn ?? 0,
            },
            {
              label: "Ministries filled",
              value: initialModel
                ? `${initialModel.ministers.filter((seat) => seat.holderName).length} of ${initialModel.ministers.length}`
                : "Unavailable",
            },
            {
              label: "Regulations",
              value: initialModel?.regulations.length ?? "Unavailable",
            },
            {
              label: "Treaties",
              value: initialModel?.treaties.length ?? "Unavailable",
            },
          ]}
        />
        <ExecutiveClient initialModel={initialModel} embedded />
      </div>
    </div>
  );
}
