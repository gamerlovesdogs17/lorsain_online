import type { Metadata } from "next";
import Link from "next/link";
import type { Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { sitePageTitle } from "@/lib/siteBrand";
import { getAuthUser } from "@/lib/auth";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { getTerenaConstitutionalReadModel } from "@/lib/countries/ter/constitutionalAmendments";
import { readTerenaAssembly } from "@/lib/countries/ter/assemblyRead";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { formatLorsain, formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { SeatHemicycle, type HemicycleParty } from "@/components/lorsain/SeatHemicycle";
import { POLITICS_NAV, SectionNav } from "@/components/lorsain/SectionNav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Politics"),
  description:
    "The institutions of the Republic of Terena: the National Assembly, the Government, political parties, elections and the Constitution.",
};

async function readPresidentName(db: Db): Promise<{ name: string; party: string | null } | null> {
  try {
    const { handleExecutiveOverview } = await import("@/lib/country/executiveOverview");
    const response = await handleExecutiveOverview(
      new Request("http://localhost/api/country/ter/executive"),
      {
        params: Promise.resolve({ code: "ter" }),
      }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      president?: { characterName?: string; partyName?: string | null } | null;
    };
    if (!data.president?.characterName) return null;
    return { name: data.president.characterName, party: data.president.partyName ?? null };
  } catch {
    return null;
  }
}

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
    readPresidentName(db),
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
        <SectionNav items={POLITICS_NAV} label="Politics sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Republic of Terena</p>
              <h1 className="lr-title mt-1">Politics</h1>
              <p className="lr-lede mt-2">
                The National Assembly, the Presidency, the parties and the Constitution. All figures
                here read the current state of the world.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {user ? (
                <Link href="/player" className="lr-btn lr-btn-primary">
                  My character
                </Link>
              ) : (
                <Link href="/register" className="lr-btn lr-btn-primary">
                  Register
                </Link>
              )}
              <Link href="/constitution" className="lr-btn">
                Read the Constitution
              </Link>
            </div>
          </div>
          {game ? (
            <p className="lr-meta mt-4">
              {calendar?.label ?? game.currentYear} · Turn {game.currentTurn} ·{" "}
              {game.isActive ? "In session" : "Paused"}
            </p>
          ) : null}
        </header>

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
                  <div className="mt-4">
                    <SeatHemicycle parties={hemicycle} totalSeats={totalSeats} height={320} />
                  </div>
                  <ul className="mt-4 grid gap-x-6 gap-y-2 border-t border-[var(--lr-divider)] pt-4 sm:grid-cols-2">
                    {assembly.composition.map((row) => (
                      <li
                        key={row.partyId}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ background: row.partyColor }}
                          />
                          <span className="truncate">{row.partyName}</span>
                        </span>
                        <span className="tabular-nums text-[var(--lr-muted)]">{row.seats}</span>
                      </li>
                    ))}
                  </ul>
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
                Assembly, presidential and party contests are scheduled by the native simulation.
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
