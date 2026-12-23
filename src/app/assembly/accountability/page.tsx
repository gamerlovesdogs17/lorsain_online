import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { readTerenaAccountability } from "@/lib/countries/ter/executive/accountability/read";
import { ASSEMBLY_NAV, SectionNav } from "@/components/lorsain/SectionNav";
import { AccountabilityClient } from "./AccountabilityClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Constitutional accountability"),
  description:
    "Terena presidential recall, impeachment of constitutional officers and emergency authority proceedings before the Assembly and the Constitutional Court.",
};

export default async function AccountabilityPage() {
  const db = await getDb();
  const [authUser, gameState] = await Promise.all([
    getAuthUser().catch(() => null),
    getGameState(db),
  ]);
  const character = authUser
    ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
    : null;
  const initialModel = await readTerenaAccountability(db, {
    ...(character?._id ? { viewerCharacterId: character._id } : {}),
    currentTurn: gameState?.currentTurn ?? 0,
  }).catch(() => null);
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={ASSEMBLY_NAV} label="Assembly sections" />
        <AccountabilityClient initialModel={initialModel} />
      </div>
    </div>
  );
}
