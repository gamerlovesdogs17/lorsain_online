import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/mongodb";
import { sitePageTitle } from "@/lib/siteBrand";
import { getAuthUser } from "@/lib/auth";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { getTerenaConstitutionalReadModel } from "@/lib/countries/ter/constitutionalAmendments";
import { readTerenaAssembly } from "@/lib/countries/ter/assemblyRead";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { formatLorsain, formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { HemicycleWithLegend } from "@/components/lorsain/HemicycleWithLegend";
import type { HemicycleParty } from "@/components/lorsain/SeatHemicycle";
import { POLITICS_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { readTerenaPresidentName } from "@/lib/countries/ter/executive/presidentName";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Politics"),
  description:
    "The institutions of the Republic of Terena: the National Assembly, the Government, political parties, elections and the Constitution.",
};

export default async function PoliticsPage() {
  const db = await getDb();
  const [assembly, parties, game, constitution, president, user] = await Promise.all([
    readTerenaAssembly(db).catch(() => null),
    politicalPartiesCollection(db)
      .find(
        { countryId: "TER" },
        { projection: { sequentialId: 1, name: 1, color: 1, treasury: 1, memberCount: 1 } }
      )
      .toArray()
      .catch(() => []),
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        {
          projection: {
            currentTurn: 1,
            currentYear: 1,
            isActive: 1,
            startingYear: 1,
            preIterationTurns: 1,
            preIteration: 1,
          },
        }
      )
      .catch(() => null),
    getTerenaConstitutionalReadModel(db).catch(() => null),
    readTerenaPresidentName(),
    getAuthUser().catch(() => null),
  ]);

  const calendar = game ? fictionalMonthYear(game) : null;
  const hemicycle: HemicycleParty[] =
    assembly?.composition.map((row) => ({
      id: row.partyId,
      label: row.partyName,
      color: row.partyColor,
      seats: row.seats,
      order: row.spectrumOrder,
    })) ?? [];
  const totalSeats = assembly?.totalSeats ?? 420;
  const filledSeats = assembly?.filledSeats ?? 0;
  const majority = Math.floor(totalSeats / 2) + 1;
  const seatsByPartyId = new Map(
    (assembly?.composition ?? []).map((row) => [row.partyId, row.seats] as const)
  );
  const membershipParties = parties
    .filter((party) => Number.isFinite(party.sequentialId))
    .map((party) => ({
      ...party,
      assemblySeats: seatsByPartyId.get(String(party.sequentialId)) ?? 0,
    }))
    .sort(
      (a, b) => b.assemblySeats - a.assemblySeats || (b.memberCount ?? 0) - (a.memberCount ?? 0)
    );
  const totalPartyTreasury = membershipParties.reduce(
    (sum, party) => sum + (party.treasury ?? 0),
    0
  );
  const ratified = constitution?.state.ratified ?? [];
  const activeProposals =
    constitution?.state.proposals.filter(
      (proposal) => proposal.status !== "ratified" && proposal.status !== "failed"
    ).length ?? 0;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Republic of Terena · Institutions"
          title="Politics"
          lede="The National Assembly, the Presidency, the provinces and the Constitution, with the parties and people who hold office."
          emblem="government"
          tabs={POLITICS_NAV}
          tabLabel="Politics sections"
          stats={[
            { label: "Assembly", value: `${filledSeats} of ${totalSeats} seats` },
            { label: "Parties", value: membershipParties.length },
            { label: "President", value: president?.name ?? "Not recorded" },
            { label: "Date", value: calendar?.label ?? (game ? game.currentYear : "Unavailable") },
            {
              label: "Status",
              value: game ? (game.isActive ? "In session" : "Paused") : "Unavailable",
            },
          ]}
          actions={
            user ? (
              <Link href="/player" className="lr-btn lr-btn-sm">
                My character
              </Link>
            ) : (
              <Link href="/register" className="lr-btn lr-btn-sm">
                Register
              </Link>
            )
          }
        />

        <section className="lr-card lr-card-pad mb-5" aria-labelledby="politics-directory-heading">
          <div className="lr-row">
            <h2 id="politics-directory-heading" className="lr-section-title">
              Institutions of the Republic
            </h2>
            <Link href="/assembly/code" className="lr-link text-sm font-semibold">
              Terena Code
            </Link>
          </div>
          <div className="lr-directory-grid mt-3">
            {[
              [
                "/assembly",
                "National Assembly",
                `${filledSeats} of ${totalSeats} seats filled · majority ${majority}`,
              ],
              [
                "/government",
                "Presidency",
                president
                  ? `${president.name} · ${president.party ?? "Independent"}`
                  : "Office not recorded",
              ],
              ["/provinces", "Provinces and Governors", "21 provincial assemblies and governors"],
              [
                "/situation-room",
                "Situation Room",
                "Active crises, emergencies and national response",
              ],
              ["/court", "Constitutional Court", "Nine Justices and constitutional review"],
              [
                "/constitution",
                "Constitution",
                `${ratified.length} ratified amendments · ${activeProposals} proposals open`,
              ],
              ["/parties", "Political parties", `${membershipParties.length} membership parties`],
              ["/elections", "Elections", "Assembly, presidential and party contests"],
            ].map(([href, label, detail]) => (
              <Link key={href} href={href} className="lr-directory-item">
                <strong>{label}</strong>
                <span>{detail}</span>
              </Link>
            ))}
          </div>
        </section>

        <div className="lr-split">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <div>
                  <h2 className="lr-section-title">National Assembly</h2>
                  <p className="lr-meta mt-1">
                    {filledSeats} of {totalSeats} seats filled · majority {majority}
                  </p>
                </div>
                <Link href="/assembly" className="lr-btn lr-btn-sm">
                  Open the chamber
                </Link>
              </div>
              {assembly ? (
                <>
                  <HemicycleWithLegend parties={hemicycle} totalSeats={totalSeats} height={320} />
                  {assembly.vacantSeats > 0 ? (
                    <p className="lr-meta mt-3">{assembly.vacantSeats} seats are vacant.</p>
                  ) : null}
                </>
              ) : (
                <div className="lr-empty mt-4">
                  Assembly data is unavailable right now. The chamber record could not be read.
                </div>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <div>
                  <h2 className="lr-section-title">Parties</h2>
                  <p className="lr-meta mt-1">
                    {membershipParties.length} parties organising in Terena
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href="/factions" className="lr-btn lr-btn-sm">
                    Factions
                  </Link>
                  <Link href="/parties" className="lr-btn lr-btn-sm">
                    All parties
                  </Link>
                </div>
              </div>
              {membershipParties.length === 0 ? (
                <div className="lr-empty mt-4">Party records are unavailable right now.</div>
              ) : (
                <div className="lr-table-wrap mt-4">
                  <table className="lr-table">
                    <thead>
                      <tr>
                        <th scope="col">Party</th>
                        <th scope="col" className="text-right">
                          Assembly seats
                        </th>
                        <th scope="col" className="text-right">
                          Members
                        </th>
                        <th scope="col" className="text-right">
                          Treasury
                        </th>
                        <th scope="col" />
                      </tr>
                    </thead>
                    <tbody>
                      {membershipParties.map((party) => (
                        <tr key={party._id.toString()}>
                          <th scope="row">
                            <span className="flex items-center gap-2 font-medium">
                              <span
                                aria-hidden="true"
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ background: party.color ?? "#777777" }}
                              />
                              {party.name}
                            </span>
                          </th>
                          <td className="text-right tabular-nums">{party.assemblySeats}</td>
                          <td className="text-right tabular-nums">
                            {formatLorsainNumber(party.memberCount ?? 0)}
                          </td>
                          <td className="text-right tabular-nums">
                            {formatLorsain(party.treasury ?? null)}
                          </td>
                          <td className="text-right">
                            <Link
                              href={`/country/ter/parties/${party.sequentialId}`}
                              className="lr-link text-sm font-semibold"
                            >
                              Headquarters
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">The Presidency</h2>
              <p className="mt-2 text-[1.15rem] font-semibold">
                {president?.name ?? "Office not recorded"}
              </p>
              <p className="lr-meta mt-0.5">
                {president ? (president.party ?? "Independent") : "Executive data unavailable"}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-[var(--lr-muted)]">
                Head of state and chief executive of the Republic, elected nationally for a
                five-year term.
              </p>
              <Link href="/government" className="lr-btn lr-btn-sm mt-4 w-full">
                Open the Government
              </Link>
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Constitution</h2>
              {constitution ? (
                <dl className="mt-3 text-sm">
                  <div className="lr-kv">
                    <dt>Amendable subjects</dt>
                    <dd>{constitution.subjects.length}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>Ratified amendments</dt>
                    <dd>{ratified.length}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>Proposals on record</dt>
                    <dd>{activeProposals}</dd>
                  </div>
                </dl>
              ) : (
                <p className="lr-meta mt-2">Constitutional data is unavailable right now.</p>
              )}
              <Link href="/constitution" className="lr-btn lr-btn-sm mt-4 w-full">
                Browse the Constitution
              </Link>
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Elections and contests</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
                Assembly, presidential and party elections follow the schedule in the Constitution
                and party rules.
              </p>
              <Link href="/elections" className="lr-btn lr-btn-sm mt-4 w-full">
                View elections
              </Link>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
