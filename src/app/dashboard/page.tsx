import type { Metadata } from "next";
import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { buildCountryEconomyOutlook } from "@/lib/economy/queries/countryEconomyOutlook";
import { readTerenaAssembly } from "@/lib/countries/ter/assemblyRead";
import { getNewsFeed } from "@/lib/news/queries/newsQueries";
import { handleExecutiveOverview } from "@/lib/country/executiveOverview";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import {
  formatLorsainCompact,
  formatLorsainMillions,
  formatLorsainNumber,
  formatLorsainPercent,
} from "@/lib/currency/lorsainCurrency";
import { SeatHemicycle, type HemicycleParty } from "@/components/lorsain/SeatHemicycle";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("National overview"),
  description:
    "National developments, institutions, leadership, economy and player opportunities in the Republic of Terena.",
};

type PresidentView = {
  characterName?: string;
  partyName?: string | null;
};

async function readPresident(): Promise<PresidentView | null> {
  try {
    const response = await handleExecutiveOverview(
      new Request("http://localhost/api/country/ter/executive"),
      { params: Promise.resolve({ code: "ter" }) }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { president?: PresidentView | null };
    return data.president ?? null;
  } catch {
    return null;
  }
}

export default async function DashboardPage() {
  const db = await getDb();
  const auth = await getAuthUser().catch(() => null);
  const character = auth ? await getCharacterByUserId(db, auth.userId).catch(() => null) : null;

  const [assembly, outlook, parties, newsFeed, world, president] = await Promise.all([
    readTerenaAssembly(db).catch(() => null),
    buildCountryEconomyOutlook(db, "TER").catch(() => null),
    politicalPartiesCollection(db)
      .find(
        { countryId: "TER", isDefunct: { $ne: true } },
        { projection: { sequentialId: 1, name: 1, color: 1, memberCount: 1, treasury: 1 } }
      )
      .toArray()
      .catch(() => null),
    getNewsFeed(db, {
      limit: 4,
      offset: 0,
      authorId: null,
      feed: "article",
      userId: auth?.userId ?? null,
    }).catch(() => null),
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
    readPresident(),
  ]);

  const calendar = world ? fictionalMonthYear(world) : null;
  const hemicycleParties: HemicycleParty[] =
    assembly?.composition.map((row) => ({
      id: row.partyId,
      label: row.partyName,
      color: row.partyColor,
      seats: row.seats,
      order: row.spectrumOrder,
    })) ?? [];
  const seatsByPartySeq = new Map(
    (assembly?.composition ?? []).map((row) => [row.partyId, row.seats])
  );
  const sortedParties = parties
    ? [...parties].sort(
        (a, b) =>
          (seatsByPartySeq.get(String(b.sequentialId)) ?? 0) -
            (seatsByPartySeq.get(String(a.sequentialId)) ?? 0) ||
          (b.memberCount ?? 0) - (a.memberCount ?? 0)
      )
    : [];
  const maxParty = Math.max(
    1,
    ...sortedParties.map((party) => seatsByPartySeq.get(String(party.sequentialId)) ?? 0)
  );

  let characterPartyName: string | null = null;
  if (character?.party) {
    const partySeq = Number.parseInt(character.party, 10);
    if (Number.isFinite(partySeq)) {
      const party = await politicalPartiesCollection(db)
        .findOne({ sequentialId: partySeq, countryId: "TER" }, { projection: { name: 1 } })
        .catch(() => null);
      characterPartyName = party?.name ?? null;
    } else if (character.party !== "independent") {
      characterPartyName = character.party;
    }
  }

  const pulse = outlook?.pulse;
  const news = newsFeed?.posts ?? [];
  const gdpValue =
    pulse?.gdpMillions != null ? formatLorsainMillions(pulse.gdpMillions) : "Unavailable";

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Republic of Terena · National overview</p>
              <h1 className="lr-title mt-1">
                {character?.name
                  ? `Welcome, ${character.name}.`
                  : auth
                    ? "Welcome to Lorsain."
                    : "The Republic of Terena."}
              </h1>
              <p className="lr-lede mt-2">
                {character
                  ? `${characterPartyName ?? "Independent"} · ${character.actions ?? 0} actions available.`
                  : auth
                    ? "Create your politician to enter the Assembly, join a party and begin campaigning."
                    : "A living fictional republic with a 420-seat National Assembly, 48 constituencies and 21 regions."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {auth ? (
                <>
                  <Link href="/player" className="lr-btn lr-btn-primary">
                    My character
                  </Link>
                  <Link href="/actions" className="lr-btn">
                    Actions
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/register" className="lr-btn lr-btn-primary">
                    Register
                  </Link>
                  <Link href="/login" className="lr-btn">
                    Sign in
                  </Link>
                </>
              )}
              <Link href="/politics" className="lr-btn">
                Politics
              </Link>
            </div>
          </div>
          {world ? (
            <p className="lr-meta mt-4">
              {calendar?.label ?? world.currentYear} · Turn {world.currentTurn} ·{" "}
              {world.isActive ? "In session" : "Paused"}
            </p>
          ) : null}
        </header>

        <div className="lr-grid lr-grid-4">
          {[
            {
              label: "Head of state",
              value: president?.characterName ?? "Not recorded",
              meta: president
                ? (president.partyName ?? "Independent")
                : "Executive record unavailable",
              href: "/government",
            },
            {
              label: "National GDP",
              value: gdpValue,
              meta:
                pulse?.gdpGrowth?.value != null
                  ? `${formatLorsainPercent(pulse.gdpGrowth.value)} growth`
                  : "Growth unavailable",
              href: "/economy",
            },
            {
              label: "Inflation",
              value:
                pulse?.inflation?.value != null
                  ? formatLorsainPercent(pulse.inflation.value)
                  : "Unavailable",
              meta:
                pulse?.inflation?.target != null
                  ? `Target ${formatLorsainPercent(pulse.inflation.target)}`
                  : "Central Bank of Terena",
              href: "/economy",
            },
            {
              label: "Prime rate",
              value:
                pulse?.primeRate?.value != null
                  ? formatLorsainPercent(pulse.primeRate.value, 2)
                  : "Unavailable",
              meta: outlook?.markets?.exchangeName ?? "Valen Exchange",
              href: "/economy",
            },
          ].map((card) => (
            <Link
              key={card.label}
              href={card.href}
              className="lr-stat block hover:border-[var(--lr-divider-strong)]"
            >
              <p className="lr-label">{card.label}</p>
              <p className="lr-stat-value mt-1.5 !text-[1.3rem]">{card.value}</p>
              <p className="lr-meta mt-1.5 truncate">{card.meta}</p>
            </Link>
          ))}
        </div>

        <div className="lr-split mt-5">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <div>
                  <h2 className="lr-section-title">National Assembly</h2>
                  <p className="lr-meta mt-1">
                    {assembly
                      ? `${assembly.filledSeats} of ${assembly.totalSeats} seats filled · majority ${Math.floor(assembly.totalSeats / 2) + 1}`
                      : "Current chamber record unavailable"}
                  </p>
                </div>
                <Link href="/assembly" className="lr-link text-sm font-semibold">
                  Open the chamber
                </Link>
              </div>
              {assembly && hemicycleParties.length > 0 ? (
                <div className="mt-4">
                  <SeatHemicycle
                    parties={hemicycleParties}
                    totalSeats={assembly.totalSeats}
                    height={320}
                  />
                </div>
              ) : (
                <div className="lr-empty mt-4">
                  The current composition could not be read. No opening allocation is shown as
                  current membership.
                </div>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Party strength</h2>
                <Link href="/parties" className="lr-link text-sm font-semibold">
                  All parties
                </Link>
              </div>
              {sortedParties.length > 0 ? (
                <div className="mt-3 space-y-3">
                  {sortedParties.slice(0, 7).map((party) => {
                    const seats = seatsByPartySeq.get(String(party.sequentialId)) ?? 0;
                    return (
                      <div key={String(party._id)}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <Link
                            href={`/country/ter/parties/${party.sequentialId}`}
                            className="flex min-w-0 items-center gap-2 font-medium hover:text-[var(--lr-accent-ink)]"
                          >
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ background: party.color ?? "#777777" }}
                            />
                            <span className="truncate">{party.name}</span>
                          </Link>
                          <span className="shrink-0 text-xs tabular-nums text-[var(--lr-muted)]">
                            {seats} seats · {formatLorsainNumber(party.memberCount ?? 0)} members
                          </span>
                        </div>
                        <div className="lr-bar-track mt-1.5">
                          <div
                            className="lr-bar-fill"
                            style={{
                              width: `${Math.max(2, (seats / maxParty) * 100)}%`,
                              background: party.color ?? "#777777",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="lr-empty mt-4">
                  <p className="lr-empty-strong">Party records unavailable</p>
                  <p className="mt-1">The party list could not be read for this world.</p>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            {auth ? (
              <section className="lr-card lr-card-pad">
                <h2 className="lr-section-title">Your next move</h2>
                <div className="mt-3 divide-y divide-[var(--lr-divider)] text-sm">
                  {[
                    ["/player", "My character", "Resources, commitments and activity"],
                    ["/actions", "Actions", "Campaign, organise and raise funds"],
                    ["/elections", "Elections", "Current and upcoming contests"],
                    ["/chronicle", "The Chronicle", "National news and dispatches"],
                  ].map(([href, label, detail]) => (
                    <Link
                      key={href}
                      href={href}
                      className="block py-2.5 hover:text-[var(--lr-accent-ink)]"
                    >
                      <span className="block font-medium">{label}</span>
                      <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">{detail}</span>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Latest headlines</h2>
                <Link href="/chronicle" className="lr-link text-xs font-semibold">
                  All
                </Link>
              </div>
              {news.length === 0 ? (
                <p className="lr-meta mt-3">The Chronicle has no published articles yet.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {news.map((post) => (
                    <li
                      key={post._id}
                      className="border-b border-[var(--lr-divider)] pb-3 last:border-b-0 last:pb-0"
                    >
                      <Link
                        href={`/news/${post._id}`}
                        className="lr-article-title block text-[0.95rem] font-semibold leading-snug hover:text-[var(--lr-accent-ink)]"
                      >
                        {post.title ?? "Dispatch from Terena"}
                      </Link>
                      <p className="lr-meta mt-1">{post.authorName ?? "Chronicle staff"}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Economy at a glance</h2>
              <dl className="mt-2 text-sm">
                <div className="lr-kv">
                  <dt>GDP per capita</dt>
                  <dd>
                    {pulse?.gdpPerCapita != null
                      ? formatLorsainCompact(pulse.gdpPerCapita)
                      : "Unavailable"}
                  </dd>
                </div>
                <div className="lr-kv">
                  <dt>Unemployment</dt>
                  <dd>{formatLorsainPercent(outlook?.realEconomy?.unemployment?.value)}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Budget balance</dt>
                  <dd>
                    {outlook?.markets?.surplus != null
                      ? formatLorsainCompact(outlook.markets.surplus)
                      : "Unavailable"}
                  </dd>
                </div>
              </dl>
              <Link href="/economy" className="lr-btn lr-btn-sm mt-4 w-full">
                Open the economy
              </Link>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
