"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatLorsainCompact } from "@/lib/currency/lorsainCurrency";
import { POLITICS_NAV, SectionNav } from "@/components/lorsain/SectionNav";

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

type Composition = {
  partyId?: string;
  partyName?: string;
  partyColor?: string;
  seats?: number;
};

type PartiesResponse = {
  parties?: Party[];
  orgParties?: { id: string; name: string; totalOrg: number }[];
};

type LoadState = "loading" | "ready" | "error";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as T;
}

function compassLabel(economic = 0, social = 0): string {
  const econ =
    economic < -0.15 ? "Economic left" : economic > 0.15 ? "Economic right" : "Economic centre";
  const soc =
    social > 0.15 ? "social liberal" : social < -0.15 ? "social conservative" : "social centre";
  return `${econ}, ${soc}`;
}

export function PartiesClient() {
  const [parties, setParties] = useState<Party[]>([]);
  const [composition, setComposition] = useState<Composition[]>([]);
  const [partiesState, setPartiesState] = useState<LoadState>("loading");
  const [chamberState, setChamberState] = useState<LoadState>("loading");

  useEffect(() => {
    let cancelled = false;
    getJson<PartiesResponse>("/api/country/ter/parties?includeOrg=1&includeRegionalOrg=1")
      .then((data) => {
        if (cancelled) return;
        setParties(data.parties ?? []);
        setPartiesState("ready");
      })
      .catch(() => !cancelled && setPartiesState("error"));
    getJson<{ composition?: Composition[] }>("/api/country/ter/legislature/members")
      .then((data) => {
        if (cancelled) return;
        setComposition(data.composition ?? []);
        setChamberState("ready");
      })
      .catch(() => !cancelled && setChamberState("error"));
    return () => {
      cancelled = true;
    };
  }, []);

  const seatsByPartySeq = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of composition) {
      if (row.partyId) map[row.partyId] = row.seats ?? 0;
    }
    return map;
  }, [composition]);

  const sorted = useMemo(
    () =>
      [...parties].sort((a, b) => {
        const seatDiff =
          (seatsByPartySeq[String(b.id)] ?? 0) - (seatsByPartySeq[String(a.id)] ?? 0);
        return seatDiff !== 0 ? seatDiff : (b.memberCount ?? 0) - (a.memberCount ?? 0);
      }),
    [parties, seatsByPartySeq]
  );
  const represented = composition.reduce((sum, row) => sum + (row.seats ?? 0), 0);
  const maxSeats = Math.max(1, ...Object.values(seatsByPartySeq));

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={POLITICS_NAV} label="Politics sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Politics · Party headquarters</p>
              <h1 className="lr-title mt-1">Political parties</h1>
              <p className="lr-lede mt-2">
                Leadership, membership, Assembly strength, regional organisations and finances. Each
                party headquarters connects to organising, internal elections and the national
                agenda.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/parties" className="lr-btn lr-btn-sm">
                Party directory
              </Link>
              <Link href="/assembly" className="lr-btn lr-btn-sm">
                Chamber arithmetic
              </Link>
            </div>
          </div>
        </header>

        <section className="lr-card lr-card-pad">
          <div className="lr-row">
            <div>
              <h2 className="lr-section-title">Seats in the National Assembly</h2>
              <p className="lr-meta mt-1">
                {partiesState === "ready" ? `${sorted.length} active parties · ` : ""}
                {chamberState === "ready"
                  ? `${represented} of 420 seats filled · majority 211`
                  : "Chamber composition unavailable"}
              </p>
            </div>
            {chamberState === "error" ? (
              <span className="lr-status lr-status-warning">Composition unavailable</span>
            ) : null}
          </div>
          {chamberState === "error" ? (
            <div className="lr-alert lr-alert-error mt-4">
              The current Assembly composition could not be loaded. Seat bars are hidden rather than
              showing the opening allocation as current.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {sorted.map((party) => {
                const seats = seatsByPartySeq[String(party.id)] ?? 0;
                return (
                  <div key={party.id}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: party.color }}
                        />
                        <span className="truncate font-medium">{party.name}</span>
                        <span className="text-xs text-[var(--lr-muted)]">
                          ({party.abbreviation})
                        </span>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-[var(--lr-muted)]">
                        {chamberState === "ready" ? `${seats} seats` : "Loading"}
                      </span>
                    </div>
                    <div className="lr-bar-track mt-1.5">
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
              {partiesState === "loading" ? (
                <div className="space-y-2" aria-busy="true">
                  <div className="lr-skeleton h-4 w-full" />
                  <div className="lr-skeleton h-4 w-5/6" />
                </div>
              ) : null}
              {partiesState === "error" ? (
                <div className="lr-alert lr-alert-error">
                  Party records could not be loaded. Reload the page to try again.
                </div>
              ) : null}
            </div>
          )}
        </section>

        <section className="mt-7">
          <div className="mb-4">
            <h2 className="lr-title !text-[1.6rem]">Party headquarters</h2>
            {partiesState === "loading" ? <p className="lr-meta mt-1">Loading parties...</p> : null}
          </div>
          <div className="lr-grid lr-grid-2">
            {sorted.map((party) => {
              const seats = seatsByPartySeq[String(party.id)] ?? 0;
              const regions = Object.values(party.organizationByRegion ?? {}).filter(
                (value) => value > 0
              ).length;
              return (
                <article key={party.id} className="lr-card lr-card-pad">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-1 h-10 w-1.5 shrink-0 rounded-full"
                        style={{ background: party.color }}
                      />
                      <div className="min-w-0">
                        <p className="lr-label">
                          {party.abbreviation}
                          {chamberState === "ready" ? ` · ${seats} Assembly seats` : ""}
                        </p>
                        <h3 className="mt-1 text-[1.35rem] font-semibold leading-tight">
                          {party.name}
                        </h3>
                        <p className="mt-1 text-sm text-[var(--lr-muted)]">
                          {compassLabel(party.economicPosition, party.socialPosition)}
                        </p>
                      </div>
                    </div>
                    <span className="lr-status shrink-0">
                      {party.membershipMode === "application" ? "Application" : "Open"}
                    </span>
                  </div>

                  <dl className="mt-4 border-t border-[var(--lr-divider)] pt-2 text-sm">
                    <div className="lr-kv">
                      <dt>Chair</dt>
                      <dd className="max-w-[60%] truncate">{party.chair?.name ?? "Vacant"}</dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Membership</dt>
                      <dd>
                        {party.memberCount ?? 0}{" "}
                        <span className="font-normal text-[var(--lr-muted)]">
                          ({party.playerCount ?? 0} players)
                        </span>
                      </dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Party treasury</dt>
                      <dd>{formatLorsainCompact(party.treasury ?? null)}</dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Regional organisations</dt>
                      <dd>{regions > 0 ? `${regions} active` : "No data"}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      href={`/country/ter/parties/${party.id}`}
                      className="lr-btn lr-btn-primary lr-btn-sm"
                    >
                      Open headquarters
                    </Link>
                    <Link
                      href={`/country/ter/parties/${party.id}?tab=leadership`}
                      className="lr-btn lr-btn-sm"
                    >
                      Leadership
                    </Link>
                    <Link
                      href={`/country/ter/parties/${party.id}?tab=members`}
                      className="lr-btn lr-btn-ghost lr-btn-sm"
                    >
                      Membership
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
          {partiesState === "ready" && sorted.length === 0 ? (
            <div className="lr-empty">
              No active parties are registered in Terena in this world.
            </div>
          ) : null}
        </section>

        <section className="lr-card lr-card-pad mt-5">
          <h2 className="lr-section-title">A chamber built for coalitions</h2>
          <p className="mt-2 max-w-4xl text-sm leading-relaxed text-[var(--lr-muted)]">
            Parties organise in the regions, contest internal leadership elections, publish
            platforms and negotiate the national agenda. The party headquarters is the working home
            for chairs, officers and members.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/assembly" className="lr-btn lr-btn-sm">
              Open the Assembly
            </Link>
            <Link href="/constitution" className="lr-btn lr-btn-sm">
              Party rules in the Constitution
            </Link>
            <Link href="/country/ter/parties/coalition" className="lr-btn lr-btn-sm">
              Coalition politics
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
