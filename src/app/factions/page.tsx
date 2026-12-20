import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/mongodb";
import { sitePageTitle } from "@/lib/siteBrand";
import { loadTerenaFactions } from "@/lib/countries/ter/politics/factions";
import { POLITICS_NAV, SectionNav } from "@/components/lorsain/SectionNav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Factions"),
  description:
    "The 15 canonical factions of Terena's six membership parties: leadership, membership, organizational influence and platform agreement.",
};

export default async function FactionsPage() {
  const db = await getDb();
  const directory = await loadTerenaFactions(db);
  const partiesWithFactions = directory.parties
    .map((party) => ({
      party,
      factions: directory.factions.filter(
        (faction) => faction.party.sequentialId === party.sequentialId
      ),
    }))
    .filter((group) => group.factions.length > 0);

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={POLITICS_NAV} label="Politics sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Republic of Terena</p>
              <h1 className="lr-title mt-1">Factions</h1>
              <p className="lr-lede mt-2">
                Fifteen canonical factions organize inside Terena&apos;s six membership parties.
                Opening shares are calibration targets, not permanent quotas. Membership, leadership
                and platforms change through play.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/parties" className="lr-btn">
                All parties
              </Link>
              <Link href="/politics" className="lr-btn">
                Politics overview
              </Link>
            </div>
          </div>
          <p className="lr-meta mt-4">
            {directory.factions.length} factions ·{" "}
            {directory.factions.reduce((sum, f) => sum + f.members.total, 0)} recorded members
          </p>
        </header>

        <div className="space-y-5">
          {partiesWithFactions.length === 0 ? (
            <div className="lr-empty">
              Faction records are unavailable. The canonical factions are seeded with the Terena
              world and can be backfilled on an existing world.
            </div>
          ) : (
            partiesWithFactions.map(({ party, factions }) => (
              <section key={party.sequentialId} className="lr-card lr-card-pad">
                <div className="lr-row">
                  <div>
                    <h2 className="lr-section-title flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ background: party.color }}
                      />
                      {party.name}
                    </h2>
                    <p className="lr-meta mt-1">
                      {party.abbreviation} · {party.rule?.label ?? "Party rules"} ·{" "}
                      {factions.length} factions
                    </p>
                  </div>
                  <Link
                    href={`/country/TER/parties/${party.sequentialId}?tab=platform`}
                    className="lr-btn lr-btn-sm"
                  >
                    Party platform
                  </Link>
                </div>
                <div className="lr-table-wrap mt-4">
                  <table className="lr-table">
                    <thead>
                      <tr>
                        <th scope="col">Faction</th>
                        <th scope="col">Chair</th>
                        <th scope="col" className="text-right">
                          Members
                        </th>
                        <th scope="col" className="text-right">
                          Opening share
                        </th>
                        <th scope="col" className="text-right">
                          Current NPP share
                        </th>
                        <th scope="col" className="text-right">
                          Influence
                        </th>
                        <th scope="col" className="text-right">
                          Agreement
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {factions.map((faction) => (
                        <tr key={faction.id}>
                          <th scope="row">
                            <Link
                              href={`/factions/${faction.slug}`}
                              className="flex items-start gap-2 font-medium"
                            >
                              <span
                                aria-hidden="true"
                                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ background: faction.color }}
                              />
                              <span>
                                {faction.name}
                                <span className="mt-0.5 block max-w-md text-xs font-normal text-[var(--lr-muted)]">
                                  {faction.description}
                                </span>
                              </span>
                            </Link>
                          </th>
                          <td>
                            {faction.chair.name ?? "Vacant"}
                            {faction.chair.isNpp ? (
                              <span className="block text-xs text-[var(--lr-muted)]">
                                NPP chair
                              </span>
                            ) : null}
                          </td>
                          <td className="text-right tabular-nums">{faction.members.npps}</td>
                          <td className="text-right tabular-nums">
                            {faction.canonicalShare !== null
                              ? `${Math.round(faction.canonicalShare * 100)}%`
                              : "-"}
                          </td>
                          <td className="text-right tabular-nums">
                            {Math.round(faction.actualShare * 1000) / 10}%
                          </td>
                          <td className="text-right tabular-nums">
                            {faction.organizationInfluence}
                          </td>
                          <td className="text-right tabular-nums">{faction.agreementWithParty}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
