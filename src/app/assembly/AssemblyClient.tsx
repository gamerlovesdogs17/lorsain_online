"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SeatHemicycle, type HemicycleParty } from "@/components/lorsain/SeatHemicycle";
import { AssemblyDirectory } from "./AssemblyDirectory";

function memberProfileHref(member: TerenaAssemblyReadModel["members"][number]): string {
  if (!member.isNPP && member.sequentialId != null) {
    return `/character/${member.sequentialId}`;
  }
  return `/politicians/npp/${member.sequentialId ?? member.characterId}`;
}
import type { TerenaAssemblyReadModel } from "@/lib/countries/ter/assemblyRead";

type Member = TerenaAssemblyReadModel["members"][number];
type Leader = {
  characterName?: string;
  party?: string | null;
  sequentialId?: number | null;
  characterId?: string | null;
  isNPP?: boolean;
  since?: string | null;
};
type LeadersResponse = {
  speaker?: Leader | null;
  primeMinister?: Leader | null;
  oppositionLeader?: Leader | null;
};
type President = {
  characterId?: string;
  characterName?: string;
  partyName?: string | null;
  partyColor?: string | null;
};
type Bill = {
  id?: string;
  shortCode?: string;
  title?: string;
  status?: string;
  statusLabel?: string;
  summary?: string;
};

type Loadable<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error" };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as T;
}

const PAGE_SIZE = 25;

function PartyLegend({
  parties,
  active,
  hovered,
  onSelect,
  onHover,
}: {
  parties: HemicycleParty[];
  active: string | null;
  hovered: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  if (parties.length === 0) return null;
  const highlighted = hovered ?? active;
  return (
    <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
      {parties.map((party) => {
        const selected = active === party.id;
        const dimmed = highlighted !== null && highlighted !== party.id;
        return (
          <li key={party.id}>
            <button
              type="button"
              onClick={() => onSelect(party.id)}
              onMouseEnter={() => onHover(party.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(party.id)}
              onBlur={() => onHover(null)}
              className={`flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-sm transition-all ${
                selected
                  ? "bg-[var(--lr-accent-soft)] text-[var(--lr-accent-ink)]"
                  : "text-[var(--lr-ink)] hover:bg-[var(--lr-surface-subtle)]"
              } ${dimmed ? "opacity-35" : "opacity-100"}`}
              aria-pressed={selected}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: party.color }}
                />
                <span className="truncate">{party.label}</span>
              </span>
              <span className="tabular-nums text-[var(--lr-muted)]">{party.seats}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function leaderHref(leader: Leader | null | undefined): string | null {
  if (!leader) return null;
  const id = leader.sequentialId ?? leader.characterId;
  if (!id) return null;
  return leader.isNPP ? `/politicians/npp/${id}` : `/character/${id}`;
}

function LeaderRow({
  office,
  holder,
  fallback,
}: {
  office: string;
  holder: Leader | null | undefined;
  fallback: string;
}) {
  const href = leaderHref(holder);
  const name = holder?.characterName ?? null;
  return (
    <div className="lr-kv !items-start">
      <dt>{office}</dt>
      <dd>
        {name ? (
          href ? (
            <Link href={href} className="lr-link">
              {name}
            </Link>
          ) : (
            name
          )
        ) : (
          <span className="font-normal text-[var(--lr-muted)]">Not recorded</span>
        )}
        <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
          {name ? (holder?.party ?? "Independent") : fallback}
        </span>
      </dd>
    </div>
  );
}

export function AssemblyClient({
  initialAssembly,
}: {
  initialAssembly: TerenaAssemblyReadModel | null;
}) {
  const [assembly] = useState<TerenaAssemblyReadModel | null>(initialAssembly);
  const [leaders, setLeaders] = useState<Loadable<LeadersResponse>>({ status: "loading" });
  const [president, setPresident] = useState<Loadable<President | null>>({ status: "loading" });
  const [bills, setBills] = useState<Loadable<Bill[]>>({ status: "loading" });
  const [activeParty, setActiveParty] = useState<string | null>(null);
  const [hoveredParty, setHoveredParty] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    getJson<LeadersResponse>("/api/country/ter/legislature/leaders")
      .then((data) => !cancelled && setLeaders({ status: "ready", data }))
      .catch(() => !cancelled && setLeaders({ status: "error" }));
    getJson<{ president?: President | null }>("/api/country/ter/executive")
      .then((data) => !cancelled && setPresident({ status: "ready", data: data.president ?? null }))
      .catch(() => !cancelled && setPresident({ status: "error" }));
    getJson<{ bills?: Bill[] }>("/api/country/ter/legislature/bills")
      .then((data) => !cancelled && setBills({ status: "ready", data: data.bills ?? [] }))
      .catch(() => !cancelled && setBills({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  const hemicycleParties: HemicycleParty[] = useMemo(
    () =>
      (assembly?.composition ?? []).map((row) => ({
        id: row.partyId,
        label: row.partyName,
        color: row.partyColor,
        seats: row.seats,
        order: row.spectrumOrder,
      })),
    [assembly]
  );

  const totalSeats = assembly?.totalSeats ?? 420;
  const filledSeats = assembly?.filledSeats ?? 0;
  const vacantSeats = assembly?.vacantSeats ?? Math.max(0, totalSeats - filledSeats);
  const majority = Math.floor(totalSeats / 2) + 1;

  const filteredMembers = useMemo(() => {
    const rows = assembly?.members ?? [];
    const needle = query.trim().toLowerCase();
    return rows
      .filter((member) => !activeParty || member.party === activeParty)
      .filter(
        (member) =>
          !needle ||
          member.characterName.toLowerCase().includes(needle) ||
          member.constituency.toLowerCase().includes(needle) ||
          member.partyName.toLowerCase().includes(needle)
      );
  }, [assembly, activeParty, query]);

  const pageCount = Math.max(1, Math.ceil(filteredMembers.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageMembers = filteredMembers.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const billsState = bills.status === "ready" ? bills.data : [];
  const leadersData = leaders.status === "ready" ? leaders.data : null;
  const presidentData = president.status === "ready" ? president.data : null;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">National Assembly of Terena</p>
              <h1 className="lr-title mt-1">The Chamber</h1>
              <p className="lr-lede mt-2">
                {filledSeats} of {totalSeats} seats filled · majority {majority} · {vacantSeats}{" "}
                vacant · elected by single transferable vote across 48 constituencies.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/legislature" className="lr-btn lr-btn-sm">
                Legislative record
              </Link>
              <Link href="/atlas?layer=constituencies" className="lr-btn lr-btn-sm">
                Constituency map
              </Link>
            </div>
          </div>
        </header>

        <section className="lr-card lr-card-pad mb-5" aria-label="Geographic Assembly roster">
          <div className="lr-row-wrap !items-end !justify-between">
            <div>
              <h2 className="lr-section-title">Representation directory</h2>
              <p className="lr-meta mt-1">
                Start with the national map, select a region, then open a constituency to see its
                sitting representatives by party.
              </p>
            </div>
            <Link href="/atlas?layer=constituencies" className="lr-link text-sm font-semibold">
              Open the national atlas
            </Link>
          </div>
          <div className="mt-4">
            <AssemblyDirectory assembly={assembly} />
          </div>
        </section>

        <div className="lr-split">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad" aria-label="Chamber composition">
              <div className="lr-row">
                <div>
                  <h2 className="lr-section-title">Party seats</h2>
                  <p className="lr-meta mt-1">Select a party to filter the roster below.</p>
                </div>
                {activeParty ? (
                  <button
                    type="button"
                    className="lr-btn lr-btn-sm lr-btn-ghost"
                    onClick={() => {
                      setActiveParty(null);
                      setPage(1);
                    }}
                  >
                    Clear party filter
                  </button>
                ) : null}
              </div>
              {assembly && hemicycleParties.length > 0 ? (
                <>
                  <div className="mt-4">
                    <SeatHemicycle
                      parties={hemicycleParties}
                      totalSeats={totalSeats}
                      height={360}
                      highlightedPartyId={hoveredParty ?? activeParty}
                      onHighlightParty={setHoveredParty}
                      onSelectParty={(id) => {
                        setActiveParty((current) => (current === id ? null : id));
                        setPage(1);
                      }}
                    />
                  </div>
                  <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                    <PartyLegend
                      parties={hemicycleParties}
                      active={activeParty}
                      hovered={hoveredParty}
                      onHover={setHoveredParty}
                      onSelect={(id) => {
                        setActiveParty((current) => (current === id ? null : id));
                        setPage(1);
                      }}
                    />
                    {vacantSeats > 0 ? (
                      <p className="lr-meta mt-3 flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full bg-[var(--lr-vacant)]"
                        />
                        {vacantSeats} vacant {vacantSeats === 1 ? "seat" : "seats"}
                      </p>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="lr-empty mt-4">
                  <p className="lr-empty-strong">Composition unavailable</p>
                  <p className="mt-1">
                    The chamber record could not be read. No founding seat allocation is shown as
                    current membership. Try reloading the page.
                  </p>
                </div>
              )}
            </section>

            <section className="lr-card lr-card-pad" aria-label="Current parliamentary business">
              <div className="lr-row">
                <h2 className="lr-section-title">Legislation and voting record</h2>
                <Link href="/country/ter/legislature" className="lr-link text-sm font-semibold">
                  All bills
                </Link>
              </div>
              {bills.status === "loading" ? (
                <div className="mt-4 space-y-2" aria-busy="true">
                  <div className="lr-skeleton h-5 w-2/3" />
                  <div className="lr-skeleton h-5 w-1/2" />
                </div>
              ) : bills.status === "error" ? (
                <div className="lr-alert lr-alert-error mt-4">
                  The legislative record could not be loaded.{" "}
                  <button
                    type="button"
                    className="lr-link font-semibold"
                    onClick={() => {
                      setBills({ status: "loading" });
                      getJson<{ bills?: Bill[] }>("/api/country/ter/legislature/bills")
                        .then((data) => setBills({ status: "ready", data: data.bills ?? [] }))
                        .catch(() => setBills({ status: "error" }));
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : billsState.length === 0 ? (
                <div className="lr-empty mt-4">
                  No bills are currently filed in the National Assembly. Members can propose
                  legislation from the legislative record.
                </div>
              ) : (
                <div className="lr-table-wrap mt-4 !border-0">
                  <table className="lr-table">
                    <thead>
                      <tr>
                        <th scope="col">Bill</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="text-right">
                          Record
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {billsState.slice(0, 12).map((bill, index) => (
                        <tr key={bill.id ?? index}>
                          <th scope="row">
                            <span className="block font-medium">
                              {bill.title ?? "Untitled bill"}
                            </span>
                            <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
                              {bill.shortCode ?? "Bill"}
                            </span>
                          </th>
                          <td>
                            <span className="lr-status">
                              {bill.statusLabel ?? (bill.status ?? "Filed").replaceAll("_", " ")}
                            </span>
                          </td>
                          <td className="text-right">
                            {bill.id ? (
                              <Link
                                href={`/congress/bills/${bill.id}`}
                                className="lr-link text-sm font-semibold"
                              >
                                Open
                              </Link>
                            ) : (
                              <span className="text-xs text-[var(--lr-muted)]">Not available</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="lr-card lr-card-pad" aria-label="Assembly member index">
              <div className="lr-row-wrap !items-end !justify-between">
                <div>
                  <h2 className="lr-section-title">Member index</h2>
                  <p className="lr-meta mt-1">
                    {assembly
                      ? `${filteredMembers.length} of ${assembly.members.length} seated members`
                      : "Members unavailable"}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <span className="sr-only">Search Assembly members</span>
                  <input
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setPage(1);
                    }}
                    placeholder="Search name, party or region"
                    className="lr-input !h-9 !min-h-0 w-64 max-w-full"
                  />
                </label>
              </div>
              {!assembly ? (
                <div className="lr-empty mt-4">
                  <p className="lr-empty-strong">Roster unavailable</p>
                  <p className="mt-1">Member data could not be read for the current turn.</p>
                </div>
              ) : pageMembers.length === 0 ? (
                <div className="lr-empty mt-4">
                  {assembly.members.length === 0
                    ? "No members are seated in the current record."
                    : "No seated members match this search or party filter."}
                </div>
              ) : (
                <>
                  <div className="lr-table-wrap mt-4 !border-0">
                    <table className="lr-table">
                      <thead>
                        <tr>
                          <th scope="col">Member</th>
                          <th scope="col">Party</th>
                          <th scope="col">Constituency</th>
                          <th scope="col" className="text-right">
                            Seats
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageMembers.map((member: Member) => {
                          const href = memberProfileHref(member);
                          const dimRow = hoveredParty !== null && member.party !== hoveredParty;
                          return (
                            <tr
                              key={
                                member.characterId ||
                                `${member.characterName}-${member.constituency}`
                              }
                              className={
                                dimRow ? "opacity-35 transition-opacity" : "transition-opacity"
                              }
                            >
                              <th scope="row">
                                <span className="block font-medium">
                                  {href ? (
                                    <Link href={href} className="lr-link">
                                      {member.characterName}
                                    </Link>
                                  ) : (
                                    member.characterName
                                  )}
                                </span>
                                <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
                                  {member.isNPP ? "Assembly member" : "Player member"}
                                </span>
                              </th>
                              <td>
                                <span className="inline-flex items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ background: member.partyColor }}
                                  />
                                  {member.partyName}
                                </span>
                              </td>
                              <td>{member.constituency}</td>
                              <td className="text-right tabular-nums">{member.seatsHeld}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {pageCount > 1 ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="lr-meta">
                        Page {currentPage} of {pageCount}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="lr-btn lr-btn-sm"
                          disabled={currentPage <= 1}
                          onClick={() => setPage((value) => Math.max(1, value - 1))}
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          className="lr-btn lr-btn-sm"
                          disabled={currentPage >= pageCount}
                          onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Institutional leadership</h2>
              <dl className="mt-3 text-sm">
                <div className="lr-kv !items-start">
                  <dt>President of Terena</dt>
                  <dd>
                    {president.status === "loading" ? (
                      <span className="lr-skeleton inline-block h-4 w-28 align-middle" />
                    ) : president.status === "error" ? (
                      <span className="font-normal text-[var(--lr-muted)]">Unavailable</span>
                    ) : presidentData?.characterName ? (
                      <>
                        {presidentData.characterId ? (
                          <Link
                            href={`/character/${presidentData.characterId}`}
                            className="lr-link"
                          >
                            {presidentData.characterName}
                          </Link>
                        ) : (
                          presidentData.characterName
                        )}
                        <span className="mt-0.5 block text-xs font-normal text-[var(--lr-muted)]">
                          {presidentData.partyName ?? "Independent"}
                        </span>
                      </>
                    ) : (
                      <span className="font-normal text-[var(--lr-muted)]">Vacant</span>
                    )}
                  </dd>
                </div>
                {leaders.status === "loading" ? (
                  <div className="lr-kv">
                    <dt>Chamber leadership</dt>
                    <dd>
                      <span className="lr-skeleton inline-block h-4 w-28 align-middle" />
                    </dd>
                  </div>
                ) : leaders.status === "error" ? (
                  <div className="lr-kv">
                    <dt>Chamber leadership</dt>
                    <dd className="font-normal text-[var(--lr-muted)]">Unavailable</dd>
                  </div>
                ) : (
                  <>
                    <LeaderRow
                      office="Speaker"
                      holder={leadersData?.speaker}
                      fallback="No Speaker is recorded for this session"
                    />
                    <LeaderRow
                      office="Prime Minister"
                      holder={leadersData?.primeMinister}
                      fallback="No Prime Minister appointed"
                    />
                    <LeaderRow
                      office="Opposition Leader"
                      holder={leadersData?.oppositionLeader}
                      fallback="No recognized Opposition Leader"
                    />
                  </>
                )}
              </dl>
              <Link href="/government" className="lr-btn lr-btn-sm mt-4 w-full">
                Open the Government
              </Link>
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Balance of the chamber</h2>
              <dl className="mt-3 text-sm">
                <div className="lr-kv">
                  <dt>Seats filled</dt>
                  <dd>{filledSeats}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Majority threshold</dt>
                  <dd>{majority}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Vacant</dt>
                  <dd>{vacantSeats}</dd>
                </div>
                <div className="lr-kv">
                  <dt>Parties represented</dt>
                  <dd>{hemicycleParties.filter((party) => party.seats > 0).length}</dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
