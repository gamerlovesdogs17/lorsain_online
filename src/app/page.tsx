import type { Metadata } from "next";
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

  return (
    <div className="lr-page">
      <div className="lr-container pb-12 pt-8 md:pt-12">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(440px,1.1fr)]">
          <section>
            <p className="lr-kicker">Republic of Terena</p>
            <h1 className="lr-serif mt-2 text-[3.3rem] font-bold leading-none tracking-[-0.02em] md:text-[4.4rem]">
              Lorsain
            </h1>
            <p className="lr-lede mt-4 text-[1.05rem]">
              A persistent political simulation set in a fictional republic of 72 million people.
              Win a seat in the National Assembly, build a party from the constituencies up, and
              govern through the institutions of Terena.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/register" className="lr-btn lr-btn-primary min-h-11 px-5">
                Register
              </Link>
              <Link href="/login" className="lr-btn min-h-11 px-5">
                Sign in
              </Link>
              <Link
                href="/chronicle"
                className="lr-serif ml-1 text-[0.98rem] text-[var(--lr-accent-ink)] underline-offset-4 hover:underline"
              >
                Read the Chronicle
              </Link>
            </div>
            <dl className="mt-9 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-[var(--lr-divider)] pt-5 sm:grid-cols-3 sm:gap-6">
              {[
                [formatLorsainNumber(geography.country.population), "Residents"],
                [String(geography.country.assembly_seats), "Assembly seats"],
                [String(geography.constituencies.length), "Constituencies"],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="lr-label">{label}</dt>
                  <dd className="mt-1 text-[1.25rem] font-semibold leading-none tabular-nums sm:text-[1.45rem]">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <figure className="min-w-0">
            <div className="overflow-hidden rounded-[6px] border border-[var(--lr-divider)] bg-[var(--lr-surface)]">
              <HomeAtlas atlas={TER_ATLAS} className="w-full" />
            </div>
            <figcaption className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--lr-muted)]">
              <span>
                Canonical Lorsain map: {TER_ATLAS.provinces.length} regions and{" "}
                {TER_ATLAS.constituencies.length} constituencies. Shading shows resident population.
              </span>
              <Link href="/atlas" className="lr-link font-semibold">
                Open the atlas
              </Link>
            </figcaption>
          </figure>
        </div>

        <div className="mt-12 grid gap-8 border-t border-[var(--lr-divider)] pt-8 md:grid-cols-3">
          <section>
            <h2 className="lr-section-title">Opening state</h2>
            <p className="lr-meta mt-1">Canonical 2028 scenario</p>
            <dl className="mt-3 text-sm">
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
                  {governmentCount} membership parties and {independentCount} independent aggregate
                </dd>
              </div>
            </dl>
          </section>

          <section>
            <h2 className="lr-section-title">Current world</h2>
            <p className="lr-meta mt-1">Live simulation state</p>
            {world ? (
              <dl className="mt-3 text-sm">
                <div className="lr-kv">
                  <dt>Fictional date</dt>
                  <dd>{calendar?.label ?? "No date"}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Turn</dt>
                  <dd className="tabular-nums">{world.currentTurn}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Status</dt>
                  <dd>{world.isActive ? "In session" : "Paused"}</dd>
                </div>
                <div className="lr-kv">
                  <dt>National GDP</dt>
                  <dd>
                    {liveGdpMillions != null
                      ? formatLorsainMillions(liveGdpMillions)
                      : "Unavailable"}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="lr-empty mt-3">World data is unavailable.</p>
            )}
          </section>

          <section>
            <h2 className="lr-section-title">The Republic</h2>
            <p className="lr-meta mt-1">Public records</p>
            <nav className="mt-3 flex flex-col text-[0.92rem]" aria-label="Public records">
              {[
                ["/politics", "Politics: Assembly, government, parties and constitution"],
                ["/economy", "Economy: national accounts, finances and markets"],
                ["/atlas", "Atlas: regions, constituencies and representation"],
                ["/constitution", "Constitution: operative text and amendment catalogue"],
                ["/chronicle", "The Terena Chronicle: national newspaper"],
              ].map(([href, label]) => (
                <Link
                  key={href}
                  href={href}
                  className="border-b border-[var(--lr-divider)] py-2.5 text-[var(--lr-ink)] hover:text-[var(--lr-accent-ink)]"
                >
                  {label}
                </Link>
              ))}
            </nav>
          </section>
        </div>
      </div>
      <LorsainFooter />
    </div>
  );
}
