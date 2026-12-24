"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { displayDomesticCurrencyText } from "@/lib/currency/lorsainCurrency";
import { SeatHemicycle, type HemicycleParty } from "@/components/lorsain/SeatHemicycle";
import type { TerenaAssemblyReadModel } from "@/lib/countries/ter/assemblyRead";
import { AssemblyDirectory } from "./AssemblyDirectory";
import { SpeakerElectionPanel } from "./SpeakerElectionPanel";
import { ASSEMBLY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { Avatar } from "@/components/Avatar";
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";

type Leader = {
  characterName?: string;
  party?: string | null;
  sequentialId?: number | null;
  characterId?: string | null;
  isNPP?: boolean;
  since?: string | null;
  avatarUrl?: string | null;
};
type LeadersResponse = {
  speaker?: Leader | null;
};
type President = {
  characterId?: string;
  characterName?: string;
  partyName?: string | null;
  partyColor?: string | null;
  avatarUrl?: string | null;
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
        <span className="flex items-center gap-2.5">
          {name && holder?.avatarUrl ? (
            <Avatar url={holder.avatarUrl} name={name} alt={`Portrait of ${name}`} size="h-9 w-9" />
          ) : null}
          <span className="min-w-0">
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
          </span>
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

  const billsState = bills.status === "ready" ? bills.data : [];
  const leadersData = leaders.status === "ready" ? leaders.data : null;
  const presidentData = president.status === "ready" ? president.data : null;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National Assembly of Terena"
          title="The Chamber"
          lede={`${filledSeats} of ${totalSeats} seats filled, majority ${majority}, ${vacantSeats} vacant. Members are elected by single transferable vote across ${assembly?.constituencies.length ?? 48} districts.`}
          emblem="assembly"
          tabs={ASSEMBLY_NAV}
          tabLabel="Assembly sections"
          stats={[
            { label: "Seats filled", value: `${filledSeats} of ${totalSeats}` },
            { label: "Majority", value: majority },
            { label: "Vacant", value: vacantSeats },
            { label: "Parties", value: hemicycleParties.filter((party) => party.seats > 0).length },
          ]}
        />

        <div className="lr-split">
          <div className="space-y-5">
            <section className="lr-card lr-card-pad" aria-label="Chamber composition">
              <div className="lr-row">
                <div>
                  <h2 className="lr-section-title">Party seats</h2>
                  <p className="lr-meta mt-1">
                    Select a party to filter the district roster below.
                  </p>
                </div>
                {activeParty ? (
                  <button
                    type="button"
                    className="lr-btn lr-btn-sm lr-btn-ghost"
                    onClick={() => setActiveParty(null)}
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

            <SpeakerElectionPanel
              onSpeakerUpdated={() => {
                setLeaders({ status: "loading" });
                getJson<LeadersResponse>("/api/country/ter/legislature/leaders")
                  .then((data) => setLeaders({ status: "ready", data }))
                  .catch(() => setLeaders({ status: "error" }));
              }}
            />

            <section className="lr-card lr-card-pad" aria-label="Current parliamentary business">
              <div className="lr-row">
                <h2 className="lr-section-title">Legislation and voting record</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/assembly/code" className="lr-link text-sm font-semibold">
                    Terena Code
                  </Link>
                  <Link href="/assembly/legislation" className="lr-link text-sm font-semibold">
                    All bills
                  </Link>
                </div>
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
                              {displayDomesticCurrencyText(bill.title, "TER") ?? "Untitled bill"}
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

            <section className="lr-card lr-card-pad" aria-label="Geographic Assembly roster">
              <div className="lr-row-wrap !items-end !justify-between">
                <div>
                  <h2 className="lr-section-title">Representation directory</h2>
                  <p className="lr-meta mt-1">
                    Start with the national map, select a region, then open a district to see its
                    sitting representatives by party.
                  </p>
                </div>
                <Link href="/atlas?layer=constituencies" className="lr-link text-sm font-semibold">
                  Open the national atlas
                </Link>
              </div>
              <div className="mt-4">
                <AssemblyDirectory
                  assembly={assembly}
                  partyFilter={activeParty ?? "all"}
                  onPartyFilterChange={(value) => setActiveParty(value === "all" ? null : value)}
                />
              </div>
            </section>
          </div>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad" aria-label="Assembly leadership">
              <div className="lr-row-wrap !items-start !justify-between">
                <h2 className="lr-section-title">Assembly leadership</h2>
                <span className="lr-status">Elected by the Assembly</span>
              </div>
              <dl className="mt-3 text-sm">
                {leaders.status === "loading" ? (
                  <div className="lr-kv">
                    <dt>Speaker</dt>
                    <dd>
                      <span className="lr-skeleton inline-block h-4 w-28 align-middle" />
                    </dd>
                  </div>
                ) : leaders.status === "error" ? (
                  <div className="lr-kv">
                    <dt>Speaker</dt>
                    <dd className="font-normal text-[var(--lr-muted)]">Unavailable</dd>
                  </div>
                ) : (
                  <LeaderRow
                    office="Speaker"
                    holder={leadersData?.speaker}
                    fallback="Vacant. The Assembly must elect a Speaker."
                  />
                )}
              </dl>
              <p className="lr-meta mt-3">
                The Speaker presides over the chamber, sets its business and refers bills to
                committees. Each seated party also elects a Floor Leader and a Whip.
              </p>
              <PortraitNoticeLink className="mt-2" />
              <div className="mt-4 grid gap-2">
                <Link
                  href="/assembly/leadership"
                  className="lr-btn lr-btn-primary lr-btn-sm w-full"
                >
                  Leadership and elections
                </Link>
                <div className="grid grid-cols-2 gap-2">
                  <Link href="/assembly/committees" className="lr-btn lr-btn-sm w-full">
                    Committees
                  </Link>
                  <Link href="/assembly/legislation" className="lr-btn lr-btn-sm w-full">
                    Bills
                  </Link>
                </div>
              </div>
            </section>

            <section className="lr-card lr-card-pad" aria-label="Head of state">
              <h2 className="lr-section-title">Head of state</h2>
              <dl className="mt-3 text-sm">
                <div className="lr-kv !items-start">
                  <dt>President of Terena</dt>
                  <dd>
                    {president.status === "loading" ? (
                      <span className="lr-skeleton inline-block h-4 w-28 align-middle" />
                    ) : president.status === "error" ? (
                      <span className="font-normal text-[var(--lr-muted)]">Unavailable</span>
                    ) : presidentData?.characterName ? (
                      <span className="flex items-center gap-2.5">
                        <Avatar
                          url={presidentData.avatarUrl}
                          name={presidentData.characterName}
                          alt={`Portrait of ${presidentData.characterName}`}
                          size="h-9 w-9"
                        />
                        <span className="min-w-0">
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
                        </span>
                      </span>
                    ) : (
                      <span className="font-normal text-[var(--lr-muted)]">Vacant</span>
                    )}
                  </dd>
                </div>
              </dl>
              <Link href="/government" className="lr-link mt-3 inline-block text-sm font-semibold">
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
