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
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";
import { LeadershipClient } from "./LeadershipClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Assembly leadership"),
  description:
    "Floor Leaders, Whips and delegation leadership elections for every party seated in the Terena National Assembly.",
};

export default async function AssemblyLeadershipPage() {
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
          kicker="National Assembly of Terena · Parliamentary leadership"
          title="Floor Leaders and Whips"
          lede="Each represented party elects a Floor Leader to coordinate its legislative strategy and a Whip to assess support and issue voting recommendations. Both offices are elected by the party's seated Assembly delegation."
          emblem="assembly"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
          actions={
            <Link href="/assembly/leadership/elections" className="lr-btn lr-btn-sm">
              Leadership elections
            </Link>
          }
        />

        <p className="mb-4 text-sm text-[var(--lr-muted)]">
          Floor Leaders set sponsorship priorities and lead negotiations. Whips issue
          recommendations that influence NPC legislators through loyalty, discipline, ideology and
          relationships. Recommendations never bind a player&apos;s vote.
        </p>
        <PortraitNoticeLink className="mb-4" />

        <LeadershipClient model={model} />
      </div>
    </div>
  );
}
