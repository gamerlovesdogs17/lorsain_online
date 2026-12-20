"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatLorsainCompact } from "@/lib/currency/lorsainCurrency";

type Party = {
  id: string;
  name: string;
  abbreviation: string;
  color: string;
  economicPosition?: number;
  socialPosition?: number;
  chair?: { name?: string } | null;
  treasury?: number;
  memberCount?: number;
  playerCount?: number;
  nppCount?: number;
  organizationByRegion?: Record<string, number>;
  tier?: string;
  membershipMode?: string;
};

type Composition = { partyId?: string; partyName?: string; partyColor?: string; seats?: number };

type PartiesResponse = { parties?: Party[]; orgParties?: { id: string; name: string; totalOrg: number }[] };

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function compassLabel(economic = 0, social = 0): string {
  const econ = economic < -0.15 ? "Economic left" : economic > 0.15 ? "Economic right" : "Economic centre";
  const soc = social > 0.15 ? "social liberal" : social < -0.15 ? "social conservative" : "social centre";
  return `${econ}, ${soc}`;
}

export function PartiesClient() {
  const [parties, setParties] = useState<Party[]>([]);
  const [composition, setComposition] = useState<Composition[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getJson<PartiesResponse>("/api/country/ter/parties?includeOrg=1&includeRegionalOrg=1"),
      getJson<{ composition?: Composition[] }>("/api/country/ter/legislature/members"),
    ]).then(([partyData, memberData]) => {
      if (cancelled) return;
      setParties(partyData?.parties ?? []);
      setComposition(memberData?.composition ?? []);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const seatsByName = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of composition) {
      if (row.partyName) map[row.partyName] = row.seats ?? 0;
    }
    return map;
  }, [composition]);

  const sorted = useMemo(
    () =>
      [...parties].sort((a, b) => {
        const seatDiff = (seatsByName[b.name] ?? 0) - (seatsByName[a.name] ?? 0);
        return seatDiff !== 0 ? seatDiff : (b.memberCount ?? 0) - (a.memberCount ?? 0);
      }),
    [parties, seatsByName]
  );
  const totalSeats = Object.values(seatsByName).reduce((sum, seats) => sum + seats, 0) || 420;
  const maxSeats = Math.max(1, ...Object.values(seatsByName));

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">Politics · Party headquarters</p>
              <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
                Political parties
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
                Leadership, membership, Assembly strength, regional organizations and finances.
                Each party headquarters connects to organising, internal elections and the national
                agenda.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/parties" className="lr-btn lr-btn-sm">Full party directory</Link>
              <Link href="/assembly" className="lr-btn lr-btn-sm">Chamber arithmetic</Link>
            </div>
          </div>
        </header>

        <section className="lr-card lr-card-pad mt-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="lr-eyebrow">Chamber share</p>
              <h2 className="lr-section-title mt-1">Seats in the National Assembly</h2>
            </div>
            <p className="lr-meta">{sorted.length || "Loading"} active parties · 420 seats · majority 211</p>
          </div>
          <div className="mt-5 space-y-3">
            {sorted.map((party) => {
              const seats = seatsByName[party.name] ?? 0;
              return (
                <div key={party.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: party.color }} />
                    <span className="truncate text-sm font-semibold">{party.name}</span>
                    <span className="text-xs text-[var(--muted)]">({party.abbreviation})</span>
                  </div>
                  <span className="text-xs tabular-nums text-[var(--muted)]">{seats} seats</span>
                  <div className="col-span-2 lr-bar-track">
                    <div
                      className="lr-bar-fill"
                      style={{
                        width: `${Math.max(2, (seats / maxSeats) * 100)}%`,
                        background: party.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
            {sorted.length === 0 && !loading ? (
              <div className="lr-empty">No active parties are registered in Terena in this world.</div>
            ) : null}
          </div>
          <p className="lr-meta mt-4">Chamber total: {totalSeats} seats represented.</p>
        </section>

        <section className="mt-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="lr-eyebrow">Party headquarters</p>
              <h2 className="lr-title !text-[1.7rem]">Movements of the Republic</h2>
            </div>
            {loading ? <p className="lr-meta">Loading parties...</p> : null}
          </div>
          <div className="lr-grid lr-grid-2">
            {sorted.map((party) => {
              const seats = seatsByName[party.name] ?? 0;
              const regions = Object.values(party.organizationByRegion ?? {}).filter((value) => value > 0).length;
              return (
                <article key={party.id} className="lr-card lr-card-pad overflow-hidden">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-1 h-10 w-1.5 shrink-0 rounded-full"
                        style={{ background: party.color }}
                      />
                      <div className="min-w-0">
                        <p className="lr-label">{party.abbreviation} · {seats} Assembly seats</p>
                        <h3 className="mt-1 font-[family-name:var(--font-fraunces)] text-[1.5rem] font-semibold leading-tight">
                          {party.name}
                        </h3>
                        <p className="mt-1 text-sm text-[var(--muted)]">{compassLabel(party.economicPosition, party.socialPosition)}</p>
                      </div>
                    </div>
                    <span className="lr-pill lr-pill-gold shrink-0">{party.membershipMode === "application" ? "Application" : "Open"}</span>
                  </div>

                  <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--card-border)] pt-4 text-sm">
                    <div>
                      <dt className="lr-label">Chair</dt>
                      <dd className="mt-1 truncate font-semibold">{party.chair?.name ?? "Vacant"}</dd>
                    </div>
                    <div>
                      <dt className="lr-label">Membership</dt>
                      <dd className="mt-1 font-semibold tabular-nums">
                        {party.memberCount ?? 0} <span className="font-normal text-[var(--muted)]">({party.playerCount ?? 0} players)</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="lr-label">Party treasury</dt>
                      <dd className="mt-1 font-semibold tabular-nums">{formatLorsainCompact(party.treasury ?? 0)}</dd>
                    </div>
                    <div>
                      <dt className="lr-label">Regional organizations</dt>
                      <dd className="mt-1 font-semibold tabular-nums">{regions > 0 ? `${regions} active` : "No data"}</dd>
                    </div>
                  </dl>

                  <div className="mt-5 flex flex-wrap gap-2">
                    <Link href={`/country/ter/parties/${party.id}`} className="lr-btn lr-btn-steel lr-btn-sm">
                      Open party headquarters
                    </Link>
                    <Link href={`/country/ter/parties/${party.id}?tab=leadership`} className="lr-btn lr-btn-sm">
                      Leadership
                    </Link>
                    <Link href={`/country/ter/parties/${party.id}?tab=members`} className="lr-btn lr-btn-ghost lr-btn-sm">
                      Membership
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="lr-card lr-card-pad mt-5">
          <p className="lr-eyebrow">Party system</p>
          <h2 className="lr-section-title mt-1">A chamber built for coalitions</h2>
          <p className="mt-3 max-w-4xl text-sm leading-relaxed text-[var(--muted)]">
            No party holds a majority of the 420 seats on its own. Parties organise in the regions,
            contest internal leadership elections, publish platforms and negotiate the national
            agenda. The party headquarters is the working home for chairs, officers and members.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/assembly" className="lr-btn lr-btn-sm">Open the Assembly</Link>
            <Link href="/constitution" className="lr-btn lr-btn-sm">Party rules in the Constitution</Link>
            <Link href="/country/ter/parties/coalition" className="lr-btn lr-btn-sm">Coalition politics</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
