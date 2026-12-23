import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { readTerenaAssemblyLeadership } from "@/lib/countries/ter/legislature/leadership/read";
import { ASSEMBLY_NAV, SectionNav } from "@/components/lorsain/SectionNav";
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
        <SectionNav items={ASSEMBLY_NAV} label="Assembly sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">National Assembly · Parliamentary leadership</p>
              <h1 className="lr-title mt-1">Floor Leaders and Whips</h1>
              <p className="lr-lede mt-2">
                Each represented party elects a Floor Leader to coordinate its legislative strategy
                and a Whip to assess support and issue voting recommendations. Both offices are
                elected by the party&apos;s seated Assembly delegation.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/assembly" className="lr-btn lr-btn-sm">
                National Assembly
              </Link>
              <Link href="/elections" className="lr-btn lr-btn-sm">
                Elections
              </Link>
            </div>
          </div>
        </header>

        <p className="mb-4 text-sm text-[var(--lr-muted)]">
          Floor Leaders set sponsorship priorities and lead negotiations. Whips issue
          recommendations that influence NPC legislators through loyalty, discipline, ideology and
          relationships. Recommendations never bind a player&apos;s vote.
        </p>

        <LeadershipClient model={model} />
      </div>
    </div>
  );
}
