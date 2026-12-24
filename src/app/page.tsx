import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Building2, Landmark, Map, Scale } from "lucide-react";
import { getAuthUser } from "@/lib/auth";
import { publicPageMetadata } from "@/lib/siteMetadata";
import { isSingleplayer } from "@/lib/singleplayer";
import { getDb } from "@/lib/mongodb";
import { singleplayerStatus } from "@/lib/singleplayerServer";
import { formatLorsainMillions, formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { buildCountryEconomyOutlook } from "@/lib/economy/queries/countryEconomyOutlook";
import { TER_ATLAS } from "@/lib/countries/ter/atlas";
import { TERENA_COURT_SEATS } from "@/lib/countries/ter/rules/judiciary";
import { readTerenaAssembly } from "@/lib/countries/ter/assemblyRead";
import { readTerenaPresidentName } from "@/lib/countries/ter/executive/presidentName";
import { getNewsFeed } from "@/lib/news/queries/newsQueries";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { HomeAtlas } from "@/components/lorsain/HomeAtlas";
import { loadLatestTickerItems } from "@/lib/homepage/latestTicker";
import geography from "@/lib/countries/ter/data/terena_geography.json";
import partySeed from "@/lib/countries/ter/data/terena_parties.json";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata({
    title: "Lorsain | Politics in the Republic of Terena",
    description:
      "Follow the National Assembly, parties and government of the Republic of Terena. Join as a citizen to organise, campaign and take part in its institutions.",
    pathname: "/",
  });
}

type PartySeed = { id?: string; organization_type?: string };

function membershipPartyCount(): number {
  const list: PartySeed[] = Array.isArray(partySeed)
    ? (partySeed as PartySeed[])
    : ((partySeed as { parties?: PartySeed[] }).parties ?? []);
  return list.filter((party) => party.organization_type === "membership_party").length;
}

function shortDate(value: unknown): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function clip(text: string, length: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length).trimEnd()}...` : clean;
}

const PUBLIC_RECORDS: Array<[string, string, string]> = [
  ["/politics", "Politics", "Assembly, Government, parties and elections"],
  ["/assembly/code", "Terena Code", "Enacted law, policy options and effects"],
  ["/economy", "Economy", "National accounts, public finances and markets"],
  ["/atlas", "Atlas", "Provinces, districts and representation"],
  ["/constitution", "Constitution", "Operative text and amendment procedure"],
  ["/chronicle", "The Terena Chronicle", "National newspaper and dispatches"],
  ["/situation-room", "Situation Room", "Active crises and national response"],
  ["/politicians", "Political directory", "Players and public figures in office"],
];

export default async function LandingPage() {
  if (isSingleplayer()) {
    const status = await singleplayerStatus(await getDb());
    if (!status.hasWorld) redirect("/singleplayer");
    if (status.mode === "worldsim") redirect("/singleplayer/worldsim");
    if (!status.hasCharacter) redirect("/create-character");
    redirect("/profile");
  }

  const user = await getAuthUser();
  if (user) redirect("/dashboard");

  const db = await getDb();
  const [world, outlook, tickerItems, assembly, president, articleFeed] = await Promise.all([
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
    buildCountryEconomyOutlook(db, "TER").catch(() => null),
    loadLatestTickerItems(db, 8).catch(() => []),
    readTerenaAssembly(db).catch(() => null),
    readTerenaPresidentName(),
    getNewsFeed(db, { limit: 4, offset: 0, authorId: null, feed: "article", userId: null }).catch(
      () => null
    ),
  ]);

  const calendar = world ? fictionalMonthYear(world) : null;
  const liveGdpMillions = outlook?.pulse?.gdpMillions;
  const governmentCount = membershipPartyCount();
  const populationLabel = formatLorsainNumber(geography.country.population);
  const liveGdpLabel =
    liveGdpMillions != null ? formatLorsainMillions(liveGdpMillions) : "Unavailable";
  const yearLabel = world?.currentYear ?? 2028;
  const articles = articleFeed?.posts ?? [];
  const totalSeats = assembly?.totalSeats ?? geography.country.assembly_seats;
  const filledSeats = assembly?.filledSeats ?? null;
  const districts = geography.constituencies.length;
  const provinces = TER_ATLAS.provinces.length;

  return (
    <div className="lr-page lr-home">
      <section className="lr-home-hero">
        <div className="lr-container lr-home-hero-inner">
          <div className="lr-home-hero-top">
            <div className="lr-home-hero-copy">
              <div className="lr-home-hero-brandline">
                <Image
                  src="/brand/lorsain-mark.svg"
                  alt=""
                  width={52}
                  height={52}
                  priority
                  className="lr-home-hero-mark"
                />
                <div>
                  <p className="lr-home-hero-kicker">Republic of Terena</p>
                  <h1 className="lr-home-hero-title">
                    Lorsain <span className="lr-home-hero-year">{yearLabel}</span>
                  </h1>
                </div>
              </div>
              <p className="lr-home-hero-sub">
                Follow the National Assembly, the Presidency and the parties of Terena. Register as
                a citizen to organise, campaign and take part in the institutions of the Republic.
              </p>
            </div>
            <div className="lr-home-hero-actions">
              <Link href="/register" className="lr-btn lr-btn-primary">
                Register
              </Link>
              <Link href="/login" className="lr-btn">
                Sign in
              </Link>
            </div>
          </div>
          <dl className="lr-home-hero-stats">
            <div>
              <dt>National Assembly</dt>
              <dd>{filledSeats == null ? totalSeats : `${filledSeats} of ${totalSeats}`} seats</dd>
            </div>
            <div>
              <dt>Parties</dt>
              <dd>{governmentCount} membership parties</dd>
            </div>
            <div>
              <dt>Provinces</dt>
              <dd>
                {provinces} provinces, {districts} districts
              </dd>
            </div>
            <div>
              <dt>Residents</dt>
              <dd>{populationLabel}</dd>
            </div>
            <div>
              <dt>National GDP</dt>
              <dd>{liveGdpLabel}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="lr-ticker" aria-label="Latest developments">
        <span className="lr-ticker-badge">Latest</span>
        <div className="lr-ticker-track">
          {tickerItems.length === 0 ? (
            <span className="lr-ticker-item">No recent developments recorded.</span>
          ) : (
            tickerItems.map((item) => (
              <span key={item.id} className="lr-ticker-item">
                {item.href ? (
                  <Link href={item.href} className="hover:underline">
                    {item.text}
                  </Link>
                ) : (
                  item.text
                )}
              </span>
            ))
          )}
        </div>
      </div>

      <section
        className="lr-container lr-home-institutions"
        aria-labelledby="home-institutions-heading"
      >
        <div className="lr-home-section-head">
          <div>
            <p className="lr-kicker">The Republic</p>
            <h2 id="home-institutions-heading" className="lr-section-title">
              Institutions
            </h2>
          </div>
          <Link href="/politics" className="lr-link text-sm font-semibold">
            Politics overview
          </Link>
        </div>
        <div className="lr-home-inst-grid">
          <Link href="/assembly" className="lr-home-inst-card">
            <span className="lr-home-inst-icon" aria-hidden="true">
              <Landmark size={22} />
            </span>
            <span className="lr-home-inst-kicker">Legislature</span>
            <strong className="lr-home-inst-title">National Assembly</strong>
            <span className="lr-home-inst-stat">
              {filledSeats == null
                ? `${totalSeats} seats`
                : `${filledSeats} of ${totalSeats} seats filled`}
            </span>
            <span className="lr-home-inst-detail">
              {assembly
                ? `${assembly.vacantSeats} vacant seats`
                : "Elected by single transferable vote"}{" "}
              · {districts} districts
            </span>
            <span className="lr-home-inst-link">
              Open the chamber <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>

          <Link href="/government" className="lr-home-inst-card">
            <span className="lr-home-inst-icon" aria-hidden="true">
              <Building2 size={22} />
            </span>
            <span className="lr-home-inst-kicker">Executive</span>
            <strong className="lr-home-inst-title">The Presidency</strong>
            <span className="lr-home-inst-stat">{president?.name ?? "Office not recorded"}</span>
            <span className="lr-home-inst-detail">
              {president ? (president.party ?? "Independent") : "Executive record"} · Head of state
              and chief executive
            </span>
            <span className="lr-home-inst-link">
              Open the Government <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>

          <Link href="/provinces" className="lr-home-inst-card">
            <span className="lr-home-inst-icon" aria-hidden="true">
              <Map size={22} />
            </span>
            <span className="lr-home-inst-kicker">Regional</span>
            <strong className="lr-home-inst-title">Provinces</strong>
            <span className="lr-home-inst-stat">{provinces} provinces</span>
            <span className="lr-home-inst-detail">
              {districts} Assembly districts · {provinces} elected Governors and Provincial
              Assemblies
            </span>
            <span className="lr-home-inst-link">
              Provincial institutions <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>

          <Link href="/court" className="lr-home-inst-card">
            <span className="lr-home-inst-icon" aria-hidden="true">
              <Scale size={22} />
            </span>
            <span className="lr-home-inst-kicker">Judiciary</span>
            <strong className="lr-home-inst-title">Constitutional Court</strong>
            <span className="lr-home-inst-stat">{TERENA_COURT_SEATS} Justices</span>
            <span className="lr-home-inst-detail">
              Appointed by the President and confirmed by three fifths of the Assembly
            </span>
            <span className="lr-home-inst-link">
              Open the Court <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>
        </div>
      </section>

      <section className="lr-container lr-home-main" aria-label="News, records and country facts">
        <div className="lr-home-main-copy">
          <section className="lr-card lr-card-pad" aria-labelledby="home-chronicle-heading">
            <div className="lr-row">
              <div>
                <p className="lr-kicker">The Terena Chronicle</p>
                <h2 id="home-chronicle-heading" className="lr-section-title mt-0.5">
                  Latest dispatches
                </h2>
              </div>
              <Link href="/chronicle" className="lr-btn lr-btn-sm">
                Full edition
              </Link>
            </div>
            {articles.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--lr-muted)]">
                No citizen dispatches have been filed yet. The official wire records national
                developments as the world clock advances.
              </p>
            ) : (
              <ul className="lr-home-news-list">
                {articles.map((post) => (
                  <li key={post._id}>
                    <Link href={`/news/${post._id}`} className="lr-home-news-title">
                      {post.title ?? clip(post.content, 90)}
                    </Link>
                    <p className="lr-home-news-meta">
                      {post.authorName ? <span>{post.authorName}</span> : null}
                      {post.createdAt ? <span>{shortDate(post.createdAt)}</span> : null}
                    </p>
                    {post.content ? (
                      <p className="lr-home-news-excerpt">{clip(post.content, 140)}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="lr-card lr-card-pad" aria-labelledby="home-records-heading">
            <h2 id="home-records-heading" className="lr-section-title">
              Public records
            </h2>
            <nav className="lr-home-quicklinks mt-3" aria-label="Public records">
              {PUBLIC_RECORDS.map(([href, label, detail]) => (
                <Link key={href} href={href}>
                  {label}
                  <small>{detail}</small>
                </Link>
              ))}
            </nav>
          </section>
        </div>

        <aside className="lr-home-main-aside">
          <section className="lr-home-fact-panel">
            <div className="lr-home-stat-row">
              <div className="lr-home-mini-stat">
                <span className="lr-label">Residents</span>
                <strong>{populationLabel}</strong>
              </div>
              <div className="lr-home-mini-stat">
                <span className="lr-label">Assembly seats</span>
                <strong>{totalSeats}</strong>
              </div>
              <div className="lr-home-mini-stat">
                <span className="lr-label">Districts</span>
                <strong>{districts}</strong>
              </div>
              <div className="lr-home-mini-stat">
                <span className="lr-label">National GDP</span>
                <strong>{liveGdpLabel}</strong>
              </div>
            </div>

            <figure className="min-w-0">
              <div className="lr-home-map-card">
                <HomeAtlas atlas={TER_ATLAS} className="w-full" />
              </div>
              <figcaption className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--lr-muted)]">
                <span>
                  Map of Terena: {provinces} provinces and {districts} districts. Shading shows
                  resident population.
                </span>
                <Link href="/atlas" className="lr-link font-bold">
                  Open the atlas
                </Link>
              </figcaption>
            </figure>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Session</h2>
                <span
                  className={`lr-status ${world?.isActive ? "lr-status-positive" : "lr-status-warning"}`}
                >
                  {world ? (world.isActive ? "In session" : "Paused") : "Unavailable"}
                </span>
              </div>
              {world ? (
                <dl className="mt-2 text-sm">
                  <div className="lr-kv">
                    <dt>Date</dt>
                    <dd>{calendar?.label ?? "No date"}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>Turn</dt>
                    <dd className="tabular-nums">{world.currentTurn}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>Capital</dt>
                    <dd>{TER_ATLAS.capital}</dd>
                  </div>
                </dl>
              ) : (
                <p className="lr-empty mt-3">World data is unavailable.</p>
              )}
            </section>
          </section>
        </aside>
      </section>

      <section className="lr-home-placards-section" aria-labelledby="home-take-part-heading">
        <div className="lr-home-placards-head">
          <p className="lr-kicker">Take part</p>
          <h2 id="home-take-part-heading" className="lr-section-title">
            How to play
          </h2>
        </div>
        <div className="lr-home-placards">
          <article className="lr-placard lr-placard-blue">
            <span className="lr-placard-step">Assembly</span>
            <h3>Win a seat</h3>
            <p>
              Stand in one of {districts} districts, campaign and take a seat in the{" "}
              {geography.country.assembly_seats}-seat National Assembly.
            </p>
            <Link href="/register">Create your citizen</Link>
          </article>
          <article className="lr-placard lr-placard-white">
            <span className="lr-placard-step">Parties</span>
            <h3>Organise</h3>
            <p>
              Join one of {governmentCount} membership parties, take part in internal elections and
              work with factions across the regions of Terena.
            </p>
            <Link href="/parties">Browse parties</Link>
          </article>
          <article className="lr-placard lr-placard-blue">
            <span className="lr-placard-step">Government</span>
            <h3>Legislate</h3>
            <p>
              Draft bills from the Terena Code, debate them on the floor, negotiate with other
              politicians and follow the budget and executive appointments.
            </p>
            <Link href="/assembly/code">Open the Terena Code</Link>
          </article>
        </div>
      </section>
    </div>
  );
}
