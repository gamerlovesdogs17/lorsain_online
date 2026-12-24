import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { getGameState } from "@/lib/gameState";
import { readTerenaAccountability } from "@/lib/countries/ter/executive/accountability/read";
import { readTerenaCensure } from "@/lib/countries/ter/executive/censure/read";
import { ASSEMBLY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { AccountabilityClient } from "./AccountabilityClient";
import { CensureClient } from "../censure/CensureClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Constitutional accountability"),
  description:
    "Terena presidential recall, impeachment of constitutional officers, emergency authority and ministerial censure before the Assembly and the Constitutional Court.",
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
  const currentTurn = gameState?.currentTurn ?? 0;
  const [initialModel, initialCensure] = await Promise.all([
    readTerenaAccountability(db, {
      ...(character?._id ? { viewerCharacterId: character._id } : {}),
      currentTurn,
    }).catch(() => null),
    readTerenaCensure(db, {
      viewerCharacterId: character?._id ?? null,
      currentTurn,
    }).catch(() => null),
  ]);
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National Assembly of Terena · Safeguards"
          title="Accountability"
          lede="Recall of the President, impeachment of constitutional officers, emergency powers and censure of ministers all begin in the Assembly."
          emblem="court"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
          stats={[
            { label: "Current turn", value: currentTurn },
            { label: "Recall threshold", value: "Three fifths" },
            { label: "Impeachment threshold", value: "Two thirds" },
            { label: "Censure threshold", value: "55 percent" },
          ]}
        />

        <nav className="mb-6 flex flex-wrap gap-2" aria-label="Accountability sections">
          <Link href="#recall-heading" className="lr-btn lr-btn-sm">
            Presidential recall
          </Link>
          <Link href="#impeachment-heading" className="lr-btn lr-btn-sm">
            Impeachment
          </Link>
          <Link href="#emergency-heading" className="lr-btn lr-btn-sm">
            Emergency powers
          </Link>
          <Link href="#censure" className="lr-btn lr-btn-sm">
            Ministerial censure
          </Link>
        </nav>

        <div className="space-y-8">
          <div className="scroll-mt-24">
            <AccountabilityClient initialModel={initialModel} embedded />
          </div>
          <section id="censure" className="scroll-mt-24 border-t border-[var(--lr-divider)] pt-7">
            <div className="mb-4">
              <p className="lr-kicker">National Assembly · Executive accountability</p>
              <h2 className="mt-1 text-2xl font-bold text-[var(--lr-ink)]">Ministerial censure</h2>
              <p className="mt-2 max-w-3xl text-sm text-[var(--lr-muted)]">
                A censure motion removes an individual minister when it reaches 55 percent of all
                seated Assembly seats. Any seated member with active duties may file a motion.
                Abstentions and absences count against removal.
              </p>
            </div>
            <CensureClient initialModel={initialCensure} embedded />
          </section>
        </div>
      </div>
    </div>
  );
}
