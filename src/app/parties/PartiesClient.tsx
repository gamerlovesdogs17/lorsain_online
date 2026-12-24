"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatLorsainCompact } from "@/lib/currency/lorsainCurrency";
import { PARTIES_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { Avatar } from "@/components/Avatar";
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";

type Party = {
  id: string;
  name: string;
  abbreviation: string;
  color: string;
  economicPosition?: number;
  socialPosition?: number;
  chair?: { name?: string; avatarUrl?: string | null } | null;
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
  const totalTreasury = sorted.reduce((sum, party) => sum + (party.treasury ?? 0), 0);

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Politics · Party headquarters"
          title="Political parties"
          lede="Leadership, membership, Assembly strength, regional organisations and finances. Each party headquarters connects to organising, internal elections and the national agenda."
          emblem="parties"
          tabs={PARTIES_NAV}
          tabLabel="Parties and people"
          stats={[
            { label: "Parties", value: sorted.length },
            {
              label: "Assembly seats",
              value: chamberState === "ready" ? `${represented} of 420` : "Unavailable",
            },
            { label: "Majority", value: 211 },
            {
              label: "Combined treasuries",
              value: partiesState === "ready" ? formatLorsainCompact(totalTreasury) : "Unavailable",
            },
          ]}
        />
        <PortraitNoticeLink className="mt-2" />

        <section className="lr-card lr-card-pad" aria-labelledby="party-seats-heading">
          <div className="lr-row">
            <div>
              <h2 id="party-seats-heading" className="lr-section-title">
                Seats in the National Assembly
              </h2>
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
              The current Assembly composition could not be loaded. Seat totals are hidden until the
              chamber read succeeds.
            </div>
          ) : chamberState === "loading" ? (
            <div className="mt-4 space-y-2" aria-busy="true">
              <div className="lr-skeleton h-4 w-full" />
              <div className="lr-skeleton h-4 w-5/6" />
            </div>
          ) : (
            <>
              <div
                className="mt-4 flex h-4 w-full overflow-hidden rounded-full bg-[var(--lr-surface-muted)]"
                role="img"
                aria-label="Assembly seats by party"
              >
                {sorted.map((party) => {
                  const seats = seatsByPartySeq[String(party.id)] ?? 0;
                  if (seats <= 0) return null;
                  return (
                    <span
                      key={party.id}
                      style={{
                        width: `${(seats / Math.max(1, represented)) * 100}%`,
                        background: party.color,
                      }}
                      title={`${party.name}: ${seats} seats`}
                    />
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
                {sorted.map((party) => {
                  const seats = seatsByPartySeq[String(party.id)] ?? 0;
                  return (
                    <Link
                      key={party.id}
                      href={`/country/ter/parties/${party.id}`}
                      className="inline-flex items-center gap-1.5 text-[var(--lr-muted)] hover:text-[var(--lr-ink)]"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: party.color }}
                      />
                      <span className="font-medium text-[var(--lr-ink)]">{party.abbreviation}</span>
                      <span className="tabular-nums">{seats}</span>
                    </Link>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="party-directory-heading">
          <div className="lr-row">
            <div>
              <h2 id="party-directory-heading" className="lr-section-title">
                Party headquarters
              </h2>
              <p className="lr-meta mt-1">
                Open a headquarters for leadership, members, candidates, treasury and internal
                elections.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/factions" className="lr-btn lr-btn-sm">
                Factions
              </Link>
              <Link href="/country/ter/parties/coalition" className="lr-btn lr-btn-sm">
                Coalitions
              </Link>
            </div>
          </div>

          {partiesState === "error" ? (
            <div className="lr-alert lr-alert-error mt-4">
              Party records could not be loaded. Reload the page to try again.
            </div>
          ) : partiesState === "loading" ? (
            <div className="mt-4 space-y-2" aria-busy="true">
              <div className="lr-skeleton h-5 w-full" />
              <div className="lr-skeleton h-5 w-4/5" />
              <div className="lr-skeleton h-5 w-3/5" />
            </div>
          ) : sorted.length === 0 ? (
            <div className="lr-empty mt-4">
              No active parties are registered in Terena in this world.
            </div>
          ) : (
            <div className="lr-table-wrap mt-4">
              <table className="lr-table">
                <thead>
                  <tr>
                    <th scope="col">Party</th>
                    <th scope="col">Assembly seats</th>
                    <th scope="col">Chair</th>
                    <th scope="col" className="text-right">
                      Members
                    </th>
                    <th scope="col" className="text-right">
                      Treasury
                    </th>
                    <th scope="col" className="text-right">
                      Regions
                    </th>
                    <th scope="col">Membership</th>
                    <th scope="col" />
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((party) => {
                    const seats = seatsByPartySeq[String(party.id)] ?? 0;
                    const regions = Object.values(party.organizationByRegion ?? {}).filter(
                      (value) => value > 0
                    ).length;
                    return (
                      <tr key={party.id}>
                        <th scope="row">
                          <span className="flex items-start gap-2.5">
                            <span
                              aria-hidden="true"
                              className="mt-1 h-8 w-1.5 shrink-0 rounded-full"
                              style={{ background: party.color }}
                            />
                            <span>
                              <Link
                                href={`/country/ter/parties/${party.id}`}
                                className="text-[0.98rem] font-semibold hover:text-[var(--lr-accent-ink)]"
                              >
                                {party.name}
                              </Link>
                              <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
                                {party.abbreviation} ·{" "}
                                {compassLabel(party.economicPosition, party.socialPosition)}
                              </span>
                            </span>
                          </span>
                        </th>
                        <td>
                          {chamberState === "ready" ? (
                            <div className="flex min-w-28 items-center gap-2">
                              <span className="w-7 shrink-0 text-right font-medium tabular-nums">
                                {seats}
                              </span>
                              <div className="lr-bar-track">
                                <div
                                  className="lr-bar-fill"
                                  style={{
                                    width: `${Math.max(2, (seats / maxSeats) * 100)}%`,
                                    background: party.color,
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--lr-muted)]">Unavailable</span>
                          )}
                        </td>
                        <td>
                          {party.chair?.name ? (
                            <span className="flex items-center gap-2">
                              {party.chair.avatarUrl ? (
                                <Avatar
                                  url={party.chair.avatarUrl}
                                  alt={`Portrait of ${party.chair.name}`}
                                  name={party.chair.name}
                                  size="h-7 w-7"
                                />
                              ) : null}
                              <span>{party.chair.name}</span>
                            </span>
                          ) : (
                            "Vacant"
                          )}
                        </td>
                        <td className="text-right tabular-nums">
                          {party.memberCount ?? 0}
                          <span className="block text-xs text-[var(--lr-muted)]">
                            {party.playerCount ?? 0} players · {party.nppCount ?? 0} NPCs
                          </span>
                        </td>
                        <td className="text-right tabular-nums">
                          {formatLorsainCompact(party.treasury ?? null)}
                        </td>
                        <td className="text-right tabular-nums">
                          {regions > 0 ? regions : "None"}
                        </td>
                        <td>
                          <span className="lr-status">
                            {party.membershipMode === "application" ? "Application" : "Open"}
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Link
                              href={`/country/ter/parties/${party.id}`}
                              className="lr-btn lr-btn-primary lr-btn-sm"
                            >
                              Headquarters
                            </Link>
                            <Link
                              href={`/country/ter/parties/${party.id}?tab=members`}
                              className="lr-btn lr-btn-sm"
                            >
                              Members
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="party-organising-heading">
          <h2 id="party-organising-heading" className="lr-section-title">
            Party organising and coalitions
          </h2>
          <div className="lr-grid lr-grid-3 mt-4">
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Headquarters</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Chairs, officers and members manage recruitment, platforms, candidates and regional
                organisations from each headquarters.
              </p>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Factions</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Wings inside a membership party keep their own members, chair, influence and
                platform agreement.
              </p>
              <Link href="/factions" className="lr-link mt-2 inline-block text-xs font-semibold">
                Browse factions
              </Link>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">Coalitions</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                No party holds a majority alone. Coalitions negotiate the national agenda and
                committee balance.
              </p>
              <Link
                href="/country/ter/parties/coalition"
                className="lr-link mt-2 inline-block text-xs font-semibold"
              >
                Coalition politics
              </Link>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/assembly" className="lr-btn lr-btn-sm">
              Open the Assembly
            </Link>
            <Link href="/constitution" className="lr-btn lr-btn-sm">
              Party rules in the Constitution
            </Link>
            <Link href="/politics" className="lr-btn lr-btn-sm">
              Politics overview
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
