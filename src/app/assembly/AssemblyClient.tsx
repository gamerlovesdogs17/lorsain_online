"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SeatHemicycle, type HemicycleParty } from "@/components/lorsain/SeatHemicycle";

type Composition = { partyId?: string; partyName?: string; partyColor?: string; seats?: number };
type Member = {
  characterId?: string;
  sequentialId?: number | null;
  characterName?: string;
  constituency?: string;
  party?: string;
  partyName?: string;
  partyColor?: string;
  isNPP?: boolean;
  seatsHeld?: number;
};
type MembersResponse = { totalSeats?: number; filledSeats?: number; vacantSeats?: number; composition?: Composition[]; members?: Member[] };
type Leader = { characterName?: string; party?: string | null; avatarUrl?: string | null; isNPP?: boolean; since?: string | null };
type LeadersResponse = { speaker?: Leader | null; primeMinister?: Leader | null };
type President = { characterName?: string; partyName?: string | null; partyColor?: string | null };
type Bill = { id?: string; shortCode?: string; title?: string; status?: string; statusLabel?: string; summary?: string };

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
  { id: "LAB", label: "Labour Party", color: "#c84b4b", seats: 128 },
  { id: "NU", label: "National Union", color: "#3d6fa8", seats: 110 },
  { id: "CR", label: "Civic Reform Party", color: "#c9a227", seats: 69 },
  { id: "GRN", label: "Green Alliance", color: "#4f9d6a", seats: 41 },
  { id: "RL", label: "Rural League", color: "#8a7445", seats: 35 },
  { id: "PM", label: "People's Movement", color: "#8a5a9e", seats: 29 },
  { id: "IND", label: "Independent", color: "#6e8299", seats: 8 },
];

function PartyLegend({ parties, active, onSelect }: { parties: HemicycleParty[]; active: string | null; onSelect: (id: string | null) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {parties.map((party) => (
        <button
          key={party.id}
          type="button"
          onClick={() => onSelect(active === party.id ? null : party.id)}
          className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
            active === party.id
              ? "border-[#c9a227] bg-[color-mix(in_srgb,#c9a227_10%,transparent)]"
              : "border-[var(--card-border)] hover:border-[#6f9bc9]"
          }`}
          aria-pressed={active === party.id}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: party.color }} />
            <span className="truncate font-semibold">{party.label}</span>
          </span>
          <span className="tabular-nums text-[var(--muted)]">{party.seats}</span>
        </button>
      ))}
    </div>
  );
}

export function AssemblyClient() {
  const [members, setMembers] = useState<MembersResponse | null>(null);
  const [leaders, setLeaders] = useState<LeadersResponse | null>(null);
  const [president, setPresident] = useState<President | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeParty, setActiveParty] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getJson<MembersResponse>("/api/country/ter/legislature/members"),
      getJson<LeadersResponse>("/api/country/ter/legislature/leaders"),
      getJson<{ president?: President | null }>("/api/country/ter/executive"),
      getJson<{ bills?: Bill[] }>("/api/country/ter/legislature/bills"),
    ]).then(([memberData, leaderData, executiveData, billData]) => {
      if (cancelled) return;
      setMembers(memberData);
      setLeaders(leaderData);
      setPresident(executiveData?.president ?? null);
      setBills(billData?.bills ?? []);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const hemicycleParties: HemicycleParty[] = useMemo(
    () =>
      members?.composition?.length
        ? members.composition.map((row) => ({
            id: row.partyId ?? row.partyName ?? "independent",
            label: row.partyName ?? "Independent",
            color: row.partyColor ?? "#6e8299",
            seats: row.seats ?? 0,
          }))
        : OPENING_SEATS,
    [members]
  );
  const totalSeats = members?.totalSeats ?? 420;
  const filledSeats = members?.filledSeats ?? hemicycleParties.reduce((sum, party) => sum + party.seats, 0);
  const majority = Math.floor(totalSeats / 2) + 1;

  const filteredMembers = useMemo(() => {
    const rows = members?.members ?? [];
    const needle = query.trim().toLowerCase();
    return rows
      .filter((member) => !activeParty || member.party === activeParty || member.partyName === activeParty)
      .filter((member) => !needle || (member.characterName ?? "").toLowerCase().includes(needle) || (member.constituency ?? "").toLowerCase().includes(needle))
      .slice(0, 60);
  }, [members, activeParty, query]);

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">National Assembly of Terena</p>
              <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
                The Chamber
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
                {filledSeats} of {totalSeats} seats filled · majority {majority} · 48 constituencies ·
                single transferable vote.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/legislature" className="lr-btn lr-btn-sm">Full legislative record</Link>
              <Link href="/atlas?layer=constituencies" className="lr-btn lr-btn-sm">Constituency map</Link>
            </div>
          </div>
        </header>

        <div className="lr-split mt-5">
          <section className="lr-card lr-card-pad">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="lr-eyebrow">Chamber composition</p>
                <h2 className="lr-section-title mt-1">Party seats</h2>
              </div>
              <p className="lr-meta">Select a party to filter members</p>
            </div>
            <div className="mt-5">
              <SeatHemicycle parties={hemicycleParties} totalSeats={totalSeats} height={390} />
            </div>
            <div className="mt-5">
              <PartyLegend parties={hemicycleParties} active={activeParty} onSelect={setActiveParty} />
            </div>
          </section>

          <aside className="space-y-5">
            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Leadership gallery</p>
              <h2 className="lr-section-title mt-1 !text-[1.2rem]">Presiding officers</h2>
              <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] p-3.5">
                  <p className="lr-label">President of Terena</p>
                  <p className="mt-1.5 font-[family-name:var(--font-fraunces)] text-lg font-semibold">
                    {president?.characterName ?? "Vacant"}
                  </p>
                  <p className="lr-meta mt-0.5">{president?.partyName ?? "Head of state and chief executive"}</p>
                </div>
                <div className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] p-3.5">
                  <p className="lr-label">Speaker of the National Assembly</p>
                  <p className="mt-1.5 font-[family-name:var(--font-fraunces)] text-lg font-semibold">
                    {leaders?.speaker?.characterName ?? "Vacant"}
                  </p>
                  <p className="lr-meta mt-0.5">{leaders?.speaker?.party ?? "No currently authorized Speaker"}</p>
                </div>
                <Link href="/government" className="lr-btn lr-btn-sm w-full">Open the government</Link>
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Parliamentary arithmetic</p>
              <h2 className="lr-section-title mt-1 !text-[1.2rem]">Balance of the chamber</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Seats filled</dt><dd className="font-semibold tabular-nums">{filledSeats}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Majority threshold</dt><dd className="font-semibold tabular-nums">{majority}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Vacant</dt><dd className="font-semibold tabular-nums">{members?.vacantSeats ?? Math.max(0, totalSeats - filledSeats)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Parties represented</dt><dd className="font-semibold tabular-nums">{hemicycleParties.filter((party) => party.seats > 0).length}</dd></div>
              </dl>
            </section>
          </aside>
        </div>

        <section className="mt-5 lr-card lr-card-pad">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="lr-eyebrow">Current parliamentary business</p>
              <h2 className="lr-section-title mt-1">Legislation and voting record</h2>
            </div>
            <Link href="/country/ter/legislature" className="lr-link text-sm font-semibold">All bills and agenda →</Link>
          </div>
          {bills.length === 0 ? (
            <div className="lr-empty mt-4">
              {loading
                ? "Loading the legislative record..."
                : "No bills are currently filed in the National Assembly. Members can propose legislation from the full legislative record."}
            </div>
          ) : (
            <div className="lr-table-wrap mt-4 !border-0">
              <table className="lr-table">
                <thead>
                  <tr>
                    <th scope="col">Bill</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="text-right">Record</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.slice(0, 12).map((bill, index) => (
                    <tr key={bill.id ?? index}>
                      <td>
                        <p className="font-semibold">{bill.title ?? "Untitled bill"}</p>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{bill.shortCode ?? "Bill"}</p>
                      </td>
                      <td><span className="lr-pill">{bill.statusLabel ?? (bill.status ?? "Filed").replaceAll("_", " ")}</span></td>
                      <td className="text-right">
                        {bill.id ? (
                          <Link href={`/congress/bills/${bill.id}`} className="lr-link text-sm font-semibold">Open →</Link>
                        ) : (
                          <span className="text-xs text-[var(--muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-5 lr-card lr-card-pad">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="lr-eyebrow">Members</p>
              <h2 className="lr-section-title mt-1">Assembly roster</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeParty ? (
                <button type="button" className="lr-btn lr-btn-sm lr-btn-ghost" onClick={() => setActiveParty(null)}>
                  Clear party filter
                </button>
              ) : null}
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search member or constituency"
                aria-label="Search Assembly members"
                className="h-9 w-56 rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm outline-none focus:border-[#6f9bc9]"
              />
            </div>
          </div>
          {filteredMembers.length === 0 ? (
            <div className="lr-empty mt-4">
              {loading ? "Loading members..." : "No members match this filter in the current record."}
            </div>
          ) : (
            <div className="lr-table-wrap mt-4 !border-0">
              <table className="lr-table">
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Party</th>
                    <th scope="col">Constituency</th>
                    <th scope="col" className="text-right">Seats</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map((member, index) => (
                    <tr key={member.characterId ?? index}>
                      <td>
                        <p className="font-semibold">{member.characterName ?? "Unknown member"}</p>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{member.isNPP ? "Assembly member" : "Player member"}</p>
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full" style={{ background: member.partyColor ?? "#6e8299" }} />
                          {member.partyName ?? "Independent"}
                        </span>
                      </td>
                      <td>{member.constituency ?? "Terena"}</td>
                      <td className="text-right tabular-nums">{member.seatsHeld ?? 1}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {members?.members && members.members.length > filteredMembers.length ? (
            <p className="lr-meta mt-3">
              Showing {filteredMembers.length} of {members.members.length} seated members. Use the search or party filter to narrow the roster.
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
