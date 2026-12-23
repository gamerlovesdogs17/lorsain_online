import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { readTerenaAssemblyLeadership } from "@/lib/countries/ter/legislature/leadership/read";
import { ASSEMBLY_NAV, SectionNav } from "@/components/lorsain/SectionNav";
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
        <SectionNav items={ASSEMBLY_NAV} label="Assembly sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">National Assembly · Delegation contests</p>
              <h1 className="lr-title mt-1">Leadership elections</h1>
              <p className="lr-lede mt-2">
                Seated members of each party elect their Floor Leader and Whip. Nominations and
                ballots close at the turn shown on each contest.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/assembly/leadership" className="lr-btn lr-btn-sm">
                Current leadership
              </Link>
              <Link href="/assembly/committees" className="lr-btn lr-btn-sm">
                Committees
              </Link>
            </div>
          </div>
        </header>
        <LeadershipClient model={model} electionsOnly />
      </div>
    </div>
  );
}
