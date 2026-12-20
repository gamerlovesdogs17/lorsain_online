import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/auth";
import { publicPageMetadata } from "@/lib/siteMetadata";
import { isSingleplayer } from "@/lib/singleplayer";
import { getDb } from "@/lib/mongodb";
import { singleplayerStatus } from "@/lib/singleplayerServer";
import {
  formatLorsainCompact,
  formatLorsainMillions,
  formatLorsainNumber,
} from "@/lib/currency/lorsainCurrency";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { buildCountryEconomyOutlook } from "@/lib/economy/queries/countryEconomyOutlook";
import { TER_ATLAS } from "@/lib/countries/ter/atlas";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { HomeAtlas } from "@/components/lorsain/HomeAtlas";
import { LorsainFooter } from "@/components/lorsain/LorsainFooter";
import geography from "@/lib/countries/ter/data/terena_geography.json";
import partySeed from "@/lib/countries/ter/data/terena_parties.json";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata({
    title: "Lorsain | Political simulation in the Republic of Terena",
    description:
      "A persistent fictional political simulation. Contest the 420-seat National Assembly, organise in parties, and govern the Republic of Terena.",
    pathname: "/",
  });
}

/** Canonical opening GDP, 2028 scenario. */
const OPENING_GDP = 3_240_000_000_000;

type PartySeed = { id?: string; organization_type?: string };

function membershipPartyCount(): number {
  const list: PartySeed[] = Array.isArray(partySeed)
    ? (partySeed as PartySeed[])
    : ((partySeed as { parties?: PartySeed[] }).parties ?? []);
  return list.filter((party) => party.organization_type === "membership_party").length;
}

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
  const [world, outlook] = await Promise.all([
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
  ]);

  const calendar = world ? fictionalMonthYear(world) : null;
  const liveGdpMillions = outlook?.pulse?.gdpMillions;
  const governmentCount = membershipPartyCount();
  const independentCount = 1;
  const openingGdpLabel = formatLorsainCompact(OPENING_GDP);
  const populationLabel = formatLorsainNumber(geography.country.population);
  const liveGdpLabel =
    liveGdpMillions != null ? formatLorsainMillions(liveGdpMillions) : "Unavailable";
  const yearLabel = world?.currentYear ?? 2028;

  const tickerItems = [
    `Republic of Terena · ${calendar?.label ?? "January 2028"} · Turn ${world?.currentTurn ?? 1}`,
    `National Assembly: ${geography.country.assembly_seats} seats across ${geography.constituencies.length} constituencies`,
    `Opening GDP ${openingGdpLabel} · Terenan mark (Ŧ)`,
    `${governmentCount} membership parties and ${independentCount} independent aggregate`,
    `Current world: ${world?.isActive ? "in session" : "paused"} · National GDP ${liveGdpLabel}`,
  ];

  return (
    <div className="lr-page lr-home">
      <section className="lr-home-hero">
        <div className="lr-container lr-home-hero-inner">
          <Image
            src="/brand/lorsain-mark.svg"
            alt=""
            width={54}
            height={54}
            priority
            className="lr-home-hero-mark"
          />
          <p className="lr-home-hero-kicker">Republic of Terena</p>
          <h1 className="lr-home-hero-title">Lorsain</h1>
          <p className="lr-home-hero-year">{yearLabel}</p>
          <p className="lr-home-hero-sub">
            A persistent political simulation in a fictional republic of {populationLabel} people.
          </p>
          <div className="lr-home-hero-actions">
            <Link href="/register" className="lr-btn lr-btn-primary">
              Register
            </Link>
            <Link href="/login" className="lr-btn">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <div className="lr-ticker" aria-label="Republic briefing">
        <span className="lr-ticker-badge">Latest</span>
        <div className="lr-ticker-track">
          {tickerItems.map((item) => (
            <span key={item} className="lr-ticker-item">
              {item}
            </span>
          ))}
        </div>
      </div>

      <section className="lr-home-campaign">
        <h2 className="lr-home-campaign-title">Your seat in the Republic starts here</h2>
        <div className="lr-home-campaign-rule" aria-hidden="true" />
        <p className="lr-home-campaign-sub">From the constituencies to the National Assembly</p>
        <p className="lr-home-campaign-copy">
          Win a seat in the 420-member National Assembly, build a party from the constituencies up,
          and govern through the institutions of Terena. Every representative and minister is a
          player or a living part of the simulation.
        </p>
        <div className="lr-home-campaign-links">
          <Link href="/register" className="lr-btn lr-btn-primary">
            Create your citizen
          </Link>
          <Link href="/politics" className="lr-btn">
            Explore the institutions
          </Link>
        </div>
      </section>

      <section className="lr-home-placards-section" aria-label="How Lorsain plays">
        <div className="lr-home-placards">
          <article className="lr-placard lr-placard-blue">
            <span className="lr-placard-step">Step 01 · Compete</span>
            <h3>Win a seat</h3>
            <p>
              Stand in one of {geography.constituencies.length} constituencies, campaign on the
              issues that matter and earn a place in the {geography.country.assembly_seats}-seat
              National Assembly.
            </p>
            <Link href="/register">Create your citizen</Link>
          </article>
          <article className="lr-placard lr-placard-white">
            <span className="lr-placard-step">Step 02 · Organise</span>
            <h3>Build a party</h3>
            <p>
              Join one of {governmentCount} membership parties or the independent aggregate. Shape
              policy, contest leadership and organise across the regions of Terena.
            </p>
            <Link href="/parties">Browse the parties</Link>
          </article>
          <article className="lr-placard lr-placard-blue">
            <span className="lr-placard-step">Step 03 · Govern</span>
            <h3>Lead Terena</h3>
            <p>
              Debate legislation, negotiate commitments with fellow politicians, and manage the
              economy, finances and government of the Republic.
            </p>
            <Link href="/politics">See how government works</Link>
          </article>
        </div>
      </section>

      <section className="lr-container lr-home-facts" aria-label="Republic facts and live world">
        <div className="lr-home-fact-grid">
          <div>
            <figure className="min-w-0">
              <div className="lr-home-map-card">
                <HomeAtlas atlas={TER_ATLAS} className="w-full" />
              </div>
              <figcaption className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--lr-muted)]">
                <span>
                  Canonical Lorsain map: {TER_ATLAS.provinces.length} regions and{" "}
                  {TER_ATLAS.constituencies.length} constituencies. Shading shows resident
                  population.
                </span>
                <Link href="/atlas" className="lr-link font-bold">
                  Open the atlas
                </Link>
              </figcaption>
            </figure>
          </div>

          <div className="lr-home-fact-panel">
            <div className="lr-home-stat-row">
              <div className="lr-home-mini-stat">
                <span className="lr-label">Residents</span>
                <strong>{populationLabel}</strong>
              </div>
              <div className="lr-home-mini-stat">
                <span className="lr-label">Assembly seats</span>
                <strong>{geography.country.assembly_seats}</strong>
              </div>
              <div className="lr-home-mini-stat">
                <span className="lr-label">Constituencies</span>
                <strong>{geography.constituencies.length}</strong>
              </div>
              <div className="lr-home-mini-stat">
                <span className="lr-label">National GDP</span>
                <strong>{liveGdpLabel}</strong>
              </div>
            </div>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Opening state</h2>
                <span className="lr-pill">Canonical 2028 scenario</span>
              </div>
              <dl className="mt-2 text-sm">
                <div className="lr-kv">
                  <dt>Capital</dt>
                  <dd>Valen</dd>
                </div>
                <div className="lr-kv">
                  <dt>Currency</dt>
                  <dd>Terenan mark (Ŧ)</dd>
                </div>
                <div className="lr-kv">
                  <dt>Opening GDP</dt>
                  <dd>{openingGdpLabel}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Founding parties</dt>
                  <dd>
                    {governmentCount} membership parties and {independentCount} independent
                    aggregate
                  </dd>
                </div>
              </dl>
            </section>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Current world</h2>
                <span
                  className={`lr-status ${world?.isActive ? "lr-status-positive" : "lr-status-warning"}`}
                >
                  {world ? (world.isActive ? "In session" : "Paused") : "Unavailable"}
                </span>
              </div>
              {world ? (
                <dl className="mt-2 text-sm">
                  <div className="lr-kv">
                    <dt>Fictional date</dt>
                    <dd>{calendar?.label ?? "No date"}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>Turn</dt>
                    <dd className="tabular-nums">{world.currentTurn}</dd>
                  </div>
                  <div className="lr-kv">
                    <dt>National GDP</dt>
                    <dd>{liveGdpLabel}</dd>
                  </div>
                </dl>
              ) : (
                <p className="lr-empty mt-3">World data is unavailable.</p>
              )}
            </section>

            <section>
              <h2 className="mb-2 text-[0.74rem] font-extrabold uppercase tracking-[0.12em] text-[var(--lr-muted)]">
                Public records
              </h2>
              <nav className="lr-home-quicklinks" aria-label="Public records">
                {[
                  ["/politics", "Politics", "Assembly, government, parties and elections"],
                  ["/economy", "Economy", "National accounts, finances and markets"],
                  ["/atlas", "Atlas", "Regions, constituencies and representation"],
                  ["/constitution", "Constitution", "Operative text and amendment procedure"],
                  ["/chronicle", "The Terena Chronicle", "National newspaper and dispatches"],
                  [
                    "/country/ter/politicians",
                    "Political directory",
                    "Assembly members and NPC politicians",
                  ],
                ].map(([href, label, detail]) => (
                  <Link key={href} href={href}>
                    {label}
                    <small>{detail}</small>
                  </Link>
                ))}
              </nav>
            </section>
          </div>
        </div>
      </section>

      <LorsainFooter />
    </div>
  );
}
