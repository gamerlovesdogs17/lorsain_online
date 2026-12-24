import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { readTerenaCommittees } from "@/lib/countries/ter/legislature/committees/read";
import { ASSEMBLY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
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
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National Assembly of Terena · Committee system"
          title="Assembly Committees"
          lede="Committees review bills, publish recommendations and question ministers. A recommendation is advice to the Assembly and does not block a floor vote."
          emblem="assembly"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
        />
        <CommitteesClient initial={initial} />
      </div>
    </div>
  );
}
