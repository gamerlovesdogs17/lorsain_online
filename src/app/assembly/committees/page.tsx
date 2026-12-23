import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { readTerenaCommittees } from "@/lib/countries/ter/legislature/committees/read";
import { ASSEMBLY_NAV, SectionNav } from "@/components/lorsain/SectionNav";
import { CommitteesClient } from "./CommitteesClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Assembly Committees"),
  description:
    "National Assembly committees: members, chairs, bill reviews, recommendations and ministerial oversight.",
};

export default async function AssemblyCommitteesPage() {
  const db = await getDb();
  const initial = await readTerenaCommittees(db).catch(() => null);
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
      <SectionNav items={ASSEMBLY_NAV} label="Assembly sections" />
      <header className="space-y-2">
        <p className="lr-meta">National Assembly of Terena</p>
        <h1 className="lr-page-title">Assembly Committees</h1>
        <p className="max-w-3xl text-sm text-[var(--lr-ink-soft)]">
          Committees review bills, publish recommendations and question ministers. A committee
          recommendation is advice to the Assembly. It does not block a floor vote.
        </p>
      </header>
      <CommitteesClient initial={initial} />
    </main>
  );
}
