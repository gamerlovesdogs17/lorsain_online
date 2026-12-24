import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { readTerenaAssemblyLeadership } from "@/lib/countries/ter/legislature/leadership/read";
import { ASSEMBLY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { LeadershipClient } from "../LeadershipClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Assembly leadership elections"),
  description:
    "Open Floor Leader and Whip contests for the parties seated in the Terena National Assembly.",
};

export default async function AssemblyLeadershipElectionsPage() {
  const db = await getDb();
  const [authUser, gameState] = await Promise.all([
    getAuthUser().catch(() => null),
    getGameState(db),
  ]);
  const character = authUser
    ? await getCharacterByUserId(db, authUser.userId).catch(() => null)
    : null;
  const model = await readTerenaAssemblyLeadership(db, {
    currentTurn: gameState?.currentTurn ?? 0,
    viewerCharacterId: character?._id ?? null,
  });
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National Assembly of Terena · Delegation contests"
          title="Leadership elections"
          lede="Seated members of each party elect their Floor Leader and Whip. Nominations and ballots close at the turn shown on each contest."
          emblem="assembly"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
          actions={
            <Link href="/assembly/leadership" className="lr-btn lr-btn-sm">
              Current leadership
            </Link>
          }
        />
        <LeadershipClient model={model} electionsOnly />
      </div>
    </div>
  );
}
