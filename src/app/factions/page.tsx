import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/mongodb";
import { sitePageTitle } from "@/lib/siteBrand";
import { loadTerenaFactions } from "@/lib/countries/ter/politics/factions";
import { FACTIONS_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { Avatar } from "@/components/Avatar";
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Factions"),
  description:
    "Factions inside Terena's membership parties: leadership, membership, organizational influence and platform agreement.",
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
  const totalMembers = directory.factions.reduce((sum, faction) => sum + faction.members.total, 0);
  const largestFaction = [...directory.factions].sort(
    (a, b) => b.members.total - a.members.total
  )[0];

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Politics · Party factions"
          title="Factions"
          lede="Factions organize inside Terena's membership parties. Membership, leadership and platforms change through political activity."
          emblem="parties"
          tabs={FACTIONS_NAV}
          tabLabel="Factions and parties"
          stats={[
            { label: "Factions", value: directory.factions.length },
            { label: "Recorded members", value: totalMembers },
            { label: "Parties with factions", value: partiesWithFactions.length },
            {
              label: "Largest faction",
              value: largestFaction ? largestFaction.name : "None recorded",
            },
          ]}
          actions={
            <Link href="/parties" className="lr-btn lr-btn-sm">
              All parties
            </Link>
          }
        />

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="faction-directory-heading">
          <div className="lr-row">
            <div>
              <h2 id="faction-directory-heading" className="lr-section-title">
                Faction directory
              </h2>
              <p className="lr-meta mt-1">
                Faction wings sit inside one national party. Members, influence and agreement are
                recorded per faction.
              </p>
            </div>
            <div className="text-right">
              <div className="flex flex-wrap justify-end gap-2">
                <Link href="/politics" className="lr-btn lr-btn-sm">
                  Politics overview
                </Link>
                <Link href="/parties" className="lr-btn lr-btn-sm">
                  Party headquarters
                </Link>
              </div>
              <PortraitNoticeLink className="mt-2" />
            </div>
          </div>

          {partiesWithFactions.length === 0 ? (
            <div className="lr-empty mt-4">Faction records are unavailable in this world.</div>
          ) : (
            <div className="lr-table-wrap mt-4">
              <table className="lr-table">
                <thead>
                  <tr>
                    <th scope="col">Faction</th>
                    <th scope="col">Party</th>
                    <th scope="col">Chair</th>
                    <th scope="col" className="text-right">
                      Members
                    </th>
                    <th scope="col" className="text-right">
                      NPP share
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
                  {partiesWithFactions.flatMap(({ party, factions }) =>
                    factions.map((faction) => (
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
                          <Link
                            href={`/country/ter/parties/${party.sequentialId}?tab=platform`}
                            className="inline-flex items-center gap-1.5 hover:underline"
                          >
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: party.color }}
                            />
                            {party.name}
                          </Link>
                          <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">
                            {party.abbreviation}
                          </span>
                        </td>
                        <td>
                          <span className="flex items-center gap-2">
                            {faction.chair.name && faction.chair.avatarUrl ? (
                              <Avatar
                                url={faction.chair.avatarUrl}
                                alt={`Portrait of ${faction.chair.name}`}
                                name={faction.chair.name}
                                size="h-7 w-7"
                              />
                            ) : null}
                            <span>
                              {faction.chair.name ?? "Vacant"}
                              {faction.chair.isNpp ? (
                                <span className="block text-xs text-[var(--lr-muted)]">
                                  NPP chair
                                </span>
                              ) : null}
                            </span>
                          </span>
                        </td>
                        <td className="text-right tabular-nums">{faction.members.total}</td>
                        <td className="text-right tabular-nums">
                          {Math.round(faction.actualShare * 1000) / 10}%
                        </td>
                        <td className="text-right tabular-nums">{faction.organizationInfluence}</td>
                        <td className="text-right tabular-nums">{faction.agreementWithParty}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="faction-rule-heading">
          <h2 id="faction-rule-heading" className="lr-section-title">
            How factions work
          </h2>
          <div className="lr-grid lr-grid-3 mt-4">
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Organize inside a party</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                A faction shares one party&apos;s ballot line but keeps its own members, chair and
                platform emphasis.
              </p>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Influence and agreement</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Influence measures organizing strength. Agreement compares the faction platform with
                the national party platform.
              </p>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Change through politics</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Recruitment, internal elections and platform votes move members and leadership
                between factions.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
