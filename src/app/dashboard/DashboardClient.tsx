"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatLorsainCompact, formatLorsainMillions, formatLorsainPercent } from "@/lib/currency/lorsainCurrency";
import { SeatHemicycle, type HemicycleParty } from "@/components/lorsain/SeatHemicycle";

type Party = {
  id: string;
  name: string;
  abbreviation: string;
  color: string;
  memberCount?: number;
  chair?: { name?: string } | null;
};

type Me = {
  user?: {
    username?: string;
    isAdmin?: boolean;
    hasCharacter?: boolean;
    character?: {
      id?: string;
      name?: string;
      partyName?: string;
      homeStateName?: string;
      actions?: number;
      funds?: number;
      cashOnHand?: number;
      nationalInfluence?: number;
      countryId?: string;
    };
  };
};

type Economy = {
  pulse?: {
    gdpMillions?: number;
    gdpPerCapita?: number;
    gdpGrowth?: { value: number | null };
    inflation?: { value: number | null; target?: number };
    primeRate?: { value: number | null };
  };
  realEconomy?: { unemployment?: { value: number | null } };
  markets?: { surplus?: number | null; deficitToGdp?: number | null; exchangeName?: string | null };
};

type Executive = {
  president?: { characterName?: string; partyName?: string; partyColor?: string } | null;
};

type Bill = { id?: string; shortCode?: string; title?: string; status?: string; statusLabel?: string };
type NewsPost = { id?: string; title?: string; content?: string; createdAt?: string; authorName?: string };
type Composition = { partyId?: string; partyName?: string; partyColor?: string; seats?: number };

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

const OPENING_SEATS: HemicycleParty[] = [
  { id: "LAB", label: "Labour", color: "#c84b4b", seats: 128 },
  { id: "NU", label: "National Union", color: "#3d6fa8", seats: 110 },
  { id: "CR", label: "Civic Reform", color: "#c9a227", seats: 69 },
  { id: "GRN", label: "Green", color: "#4f9d6a", seats: 41 },
  { id: "RL", label: "Rural League", color: "#8a7445", seats: 35 },
  { id: "PM", label: "People's Movement", color: "#8a5a9e", seats: 29 },
  { id: "IND", label: "Independent", color: "#6e8299", seats: 8 },
];

export function DashboardClient() {
  const [me, setMe] = useState<Me | null>(null);
  const [parties, setParties] = useState<Party[]>([]);
  const [economy, setEconomy] = useState<Economy | null>(null);
  const [executive, setExecutive] = useState<Executive | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [news, setNews] = useState<NewsPost[]>([]);
  const [composition, setComposition] = useState<Composition[]>([]);
  const [clock, setClock] = useState<{ currentTurn?: number; currentYear?: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getJson<Me>("/api/auth/me"),
      getJson<{ parties?: Party[] }>("/api/country/ter/parties"),
      getJson<Economy>("/api/country/ter/economy"),
      getJson<Executive>("/api/country/ter/executive"),
      getJson<{ bills?: Bill[] }>("/api/country/ter/legislature/bills"),
      getJson<{ posts?: NewsPost[] }>("/api/news?feed=article&limit=4"),
      getJson<{ currentTurn?: number; currentYear?: number }>("/api/game-time"),
      getJson<{ composition?: Composition[] }>("/api/country/ter/legislature/members"),
    ]).then(([meData, partyData, economyData, executiveData, billData, newsData, clockData, memberData]) => {
      if (cancelled) return;
      setMe(meData);
      setComposition(memberData?.composition ?? []);
      setParties(partyData?.parties ?? []);
      setEconomy(economyData);
      setExecutive(executiveData);
      setBills(billData?.bills ?? []);
      setNews(newsData?.posts ?? []);
      setClock(clockData);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const user = me?.user;
  const character = user?.character;
  const hemicycleParties: HemicycleParty[] = composition.length
    ? composition.map((row) => ({
        id: row.partyId ?? row.partyName ?? "independent",
        label: row.partyName ?? "Independent",
        color: row.partyColor ?? "#6e8299",
        seats: row.seats ?? 0,
      }))
    : [];

  const sortedParties = [...parties].sort((a, b) => (b.memberCount ?? 0) - (a.memberCount ?? 0));
  const pulse = economy?.pulse;
  const gdp = pulse?.gdpMillions;

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">National dashboard</p>
              <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.2rem] font-semibold leading-tight text-[#f4f7fb] md:text-[2.8rem]">
                {character?.name ? `Welcome, ${character.name}.` : user ? "Welcome to Lorsain." : "The Republic of Terena."}
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0] md:text-[0.98rem]">
                {character
                  ? `${character.partyName || "Independent"} · ${character.homeStateName || "Terena"} · ${formatLorsain(character.funds ?? 0)} campaign funds · ${character.actions ?? 0} actions available.`
                  : user
                    ? "Your account is ready. Create your politician to enter the Assembly, join a party and begin campaigning."
                    : "A living fictional republic with 420 Assembly seats, 48 constituencies and 21 regions. Sign in to take part."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {user ? (
                <>
                  <Link href={character ? "/profile" : "/create-character"} className="lr-btn lr-btn-primary">
                    {character ? "Open your profile" : "Create your politician"}
                  </Link>
                  <Link href="/atlas" className="lr-btn">Open the atlas</Link>
                </>
              ) : (
                <>
                  <Link href="/register" className="lr-btn lr-btn-primary">Join the republic</Link>
                  <Link href="/login" className="lr-btn">Sign in</Link>
                </>
              )}
            </div>
          </div>
          {clock?.currentTurn ? (
            <p className="mt-6 border-t border-[#334a63] pt-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#9fb0c5]">
              Turn {clock.currentTurn} · {clock.currentYear ?? "In session"} · National Assembly in session · Valen
            </p>
          ) : null}
        </header>

        <div className="lr-grid lr-grid-4 mt-5">
          {[
            {
              label: "Head of state",
              value: executive?.president?.characterName ?? "Vacant",
              meta: executive?.president?.partyName ?? "Presidency",
              href: "/government",
            },
            {
              label: "National GDP",
              value: gdp != null ? formatLorsainMillions(gdp) : "No data",
              meta: pulse?.gdpGrowth?.value != null ? `${formatLorsainPercent(pulse.gdpGrowth.value)} growth` : "Awaiting current turn",
              href: "/economy",
            },
            {
              label: "Inflation",
              value: pulse?.inflation?.value != null ? formatLorsainPercent(pulse.inflation.value) : "No data",
              meta: pulse?.inflation?.target != null ? `Target ${pulse.inflation.target}%` : "Central Bank of Terena",
              href: "/economy",
            },
            {
              label: "Prime rate",
              value: pulse?.primeRate?.value != null ? formatLorsainPercent(pulse.primeRate.value, 2) : "No data",
              meta: economy?.markets?.exchangeName ?? "Valen Exchange",
              href: "/economy",
            },
          ].map((card) => (
            <Link key={card.label} href={card.href} className="lr-card lr-card-pad lr-card-rule transition-colors hover:border-[#6f9bc9]">
              <p className="lr-label">{card.label}</p>
              <p className="lr-stat-value mt-2">{loading ? "..." : card.value}</p>
              <p className="lr-meta mt-2 truncate">{card.meta}</p>
            </Link>
          ))}
        </div>

        <div className="lr-split mt-5">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="lr-eyebrow">The chamber</p>
                  <h2 className="lr-section-title mt-1">National Assembly</h2>
                </div>
                <Link href="/assembly" className="lr-link text-sm font-semibold">Open the chamber →</Link>
              </div>
              <div className="mt-4">
                <SeatHemicycle parties={hemicycleParties.length ? hemicycleParties : OPENING_SEATS} totalSeats={420} />
              </div>
              <p className="lr-meta mt-2 text-center">
                420 seats · majority 211 · 48 constituencies · single transferable vote
              </p>
            </section>

            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="lr-eyebrow">Parliamentary business</p>
                  <h2 className="lr-section-title mt-1">Legislation on the floor</h2>
                </div>
                <Link href="/assembly" className="lr-link text-sm font-semibold">Full record →</Link>
              </div>
              {bills.length === 0 ? (
                <div className="lr-empty mt-4">
                  No national bills are on the floor yet. Members of the Assembly can propose the first bill.
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--card-border)]">
                  {bills.slice(0, 5).map((bill, index) => (
                    <li key={bill.id ?? index} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--foreground)]">{bill.title ?? "Untitled bill"}</p>
                        <p className="lr-meta mt-0.5">{bill.shortCode ?? "Bill"}</p>
                      </div>
                      <span className="lr-pill shrink-0">{bill.statusLabel ?? (bill.status ?? "Filed").replaceAll("_", " ")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="lr-eyebrow">The parties</p>
                  <h2 className="lr-section-title mt-1">Party strength</h2>
                </div>
                <Link href="/parties" className="lr-link text-sm font-semibold">All parties →</Link>
              </div>
              <div className="mt-4 space-y-3">
                {(sortedParties.length ? sortedParties.slice(0, 7) : []).map((party) => {
                  const max = Math.max(1, ...parties.map((item) => item.memberCount ?? 0));
                  return (
                    <div key={party.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: party.color }} />
                        <Link href={`/country/ter/parties/${party.id}`} className="truncate text-sm font-semibold text-[var(--foreground)] hover:text-[#c9a227]">
                          {party.name}
                        </Link>
                      </div>
                      <span className="text-xs tabular-nums text-[var(--muted)]">{party.memberCount ?? 0} members</span>
                      <div className="col-span-2 lr-bar-track">
                        <div className="lr-bar-fill" style={{ width: `${Math.max(4, ((party.memberCount ?? 0) / max) * 100)}%`, background: party.color }} />
                      </div>
                    </div>
                  );
                })}
                {parties.length === 0 && !loading ? <div className="lr-empty">Party data is not available in this world.</div> : null}
              </div>
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Your next move</p>
              <h2 className="lr-section-title mt-1">{character ? "Political opportunities" : "Enter the republic"}</h2>
              <div className="mt-4 space-y-2.5">
                {(character
                  ? [
                      ["Open your profile", "/profile", "Stats, finances and political history"],
                      ["National atlas", "/atlas", "Your region, constituency and the country"],
                      ["Parties and headquarters", "/parties", "Leadership, membership and regional organizations"],
                      ["The Chronicle", "/chronicle", "Elections, legislation and national news"],
                    ]
                  : [
                      ["Join the republic", "/register", "Create a local account and politician"],
                      ["Read the Constitution", "/constitution", "The supreme law of Terena"],
                      ["National atlas", "/atlas", "21 regions and 48 constituencies"],
                      ["The Chronicle", "/chronicle", "The national newspaper"],
                    ]
                ).map(([label, href, detail]) => (
                  <Link key={href} href={href} className="block rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] px-3.5 py-3 transition-colors hover:border-[#6f9bc9]">
                    <span className="block text-sm font-semibold text-[var(--foreground)]">{label}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">{detail}</span>
                  </Link>
                ))}
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="lr-eyebrow">Chronicle</p>
                  <h2 className="lr-section-title mt-1">Latest headlines</h2>
                </div>
                <Link href="/chronicle" className="lr-link text-xs font-semibold">All →</Link>
              </div>
              {news.length === 0 ? (
                <div className="lr-empty mt-4">The Chronicle has no published articles yet.</div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {news.slice(0, 4).map((post, index) => (
                    <li key={post.id ?? index} className="border-b border-[var(--card-border)] pb-3 last:border-b-0 last:pb-0">
                      <p className="text-sm font-semibold leading-snug text-[var(--foreground)]">
                        {post.title ?? post.content?.slice(0, 90) ?? "Chronicle report"}
                      </p>
                      <p className="lr-meta mt-1">{post.authorName ?? "Chronicle staff"}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Economy</p>
              <h2 className="lr-section-title mt-1">At a glance</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--muted)]">GDP per capita</dt>
                  <dd className="font-semibold tabular-nums">{pulse?.gdpPerCapita != null ? formatLorsain(pulse.gdpPerCapita) : "No data"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--muted)]">Unemployment</dt>
                  <dd className="font-semibold tabular-nums">{formatLorsainPercent(economy?.realEconomy?.unemployment?.value)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--muted)]">Budget balance</dt>
                  <dd className="font-semibold tabular-nums">{economy?.markets?.surplus != null ? formatLorsainCompact(economy.markets.surplus) : "No data"}</dd>
                </div>
              </dl>
              <Link href="/economy" className="lr-btn lr-btn-sm mt-5 w-full">Open national economy</Link>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

function formatLorsain(amount: number): string {
  return `Ŧ${Math.round(amount).toLocaleString("en-US")}`;
}
