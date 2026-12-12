"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { InstitutionalSubnav } from "@/components/shell/InstitutionalSubnav";
import { ASSEMBLY_SUBNAV } from "@/components/shell/nav-config";
import { Hemicycle } from "@/components/assembly/Hemicycle";
import { PoliticianIdentity } from "@/components/ui/PoliticianIdentity";
import { initialsFromName } from "@/lib/slug";

type Party = {
  id: string;
  canonId: string;
  short: string;
  name: string;
  color: string;
  seats: number;
};

type Snapshot = {
  gameDateLabel: string;
  occupiedSeats: number;
  totalSeats: number;
  vacantSeats: number;
  majorityThreshold: number;
  parties: Party[];
  speaker: { fullName: string; slug: string } | null;
  president: { fullName: string; slug: string } | null;
  openVotes: number;
  bills: { id: string; shortCode: string; title: string; statusLabel: string }[];
};

type MemberRow = {
  fullName: string;
  slug: string;
  constituencyId: string | null;
  constituencyLabel: string | null;
  partyShort: string | null;
  partyColor: string | null;
  portraitUrl: string | null;
  initials: string;
};

function statusLabel(raw: string): string {
  return raw.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function AssemblyPage() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [selectedParty, setSelectedParty] = useState<string | null>(null);
  const [memberQ, setMemberQ] = useState("");
  const [constituencyFilter, setConstituencyFilter] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const pageSize = 20;

  useEffect(() => {
    fetch("/api/assembly/snapshot")
      .then((r) => r.json())
      .then((d) => setSnap(d))
      .catch(() => setSnap(null));
  }, []);

  useEffect(() => {
    setPage(1);
  }, [memberQ, selectedParty, constituencyFilter]);

  useEffect(() => {
    const params = new URLSearchParams({
      q: memberQ,
      page: String(page),
      pageSize: String(pageSize),
      office: "Assembly",
    });
    if (selectedParty) params.set("party", selectedParty);
    if (constituencyFilter.trim()) params.set("constituency", constituencyFilter.trim());
    fetch(`/api/politicians/search?${params}`)
      .then((r) => r.json())
      .then((d) => {
        setTotal(Number(d.total ?? d.results?.length ?? 0));
        setMembers(
          (d.results ?? []).map(
            (r: {
              fullName: string;
              slug: string;
              constituencyId: string | null;
              constituencyLabel?: string | null;
              districtLabel?: string | null;
              portraitUrl?: string | null;
              party: { short: string | null; color?: string | null } | null;
            }) => ({
              fullName: r.fullName,
              slug: r.slug,
              constituencyId: r.constituencyId,
              constituencyLabel: r.constituencyLabel ?? r.districtLabel ?? null,
              partyShort: r.party?.short ?? null,
              partyColor: r.party?.color ?? null,
              portraitUrl: r.portraitUrl ?? null,
              initials: initialsFromName(r.fullName),
            }),
          ),
        );
      })
      .catch(() => setMembers([]));
  }, [memberQ, selectedParty, constituencyFilter, page]);

  const hemicycleParties = useMemo(
    () => (snap?.parties ?? []).map((p) => ({ id: p.short, color: p.color, seats: p.seats })),
    [snap],
  );

  if (!snap) {
    return (
      <GameShell>
        <p>Loading the chamber…</p>
      </GameShell>
    );
  }

  const largest = snap.parties[0];
  const selected = snap.parties.find((p) => p.short === selectedParty) ?? null;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <GameShell gameDateLabel={snap.gameDateLabel}>
      <div className="lo-inst-banner" data-institution="assembly">
        <div>
          <p className="lo-eyebrow">National Assembly of Terena</p>
          <h1>The Chamber</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            {snap.occupiedSeats}/{snap.totalSeats} seated · Majority {snap.majorityThreshold}
            {snap.vacantSeats > 0 ? ` · ${snap.vacantSeats} vacant` : ""}
          </p>
        </div>
      </div>

      <InstitutionalSubnav items={ASSEMBLY_SUBNAV} label="Assembly sections" />

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Leadership</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>Speaker</div>
            <div style={{ fontWeight: 600 }}>
              {snap.speaker ? (
                <Link href={`/politicians/${snap.speaker.slug}`}>{snap.speaker.fullName}</Link>
              ) : (
                <em>Vacant</em>
              )}
            </div>
          </div>
          <div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>President of the Republic</div>
            <div style={{ fontWeight: 600 }}>
              {snap.president ? (
                <Link href={`/politicians/${snap.president.slug}`}>{snap.president.fullName}</Link>
              ) : (
                <em>Vacant</em>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="lo-assembly-layout">
        <div className="lo-stage">
          <div className="lo-stage-header">
            <span>National Assembly</span>
            <span>{snap.gameDateLabel}</span>
          </div>
          {hemicycleParties.length > 0 ? (
            <div className="lo-hemicycle-container">
              <Hemicycle parties={hemicycleParties} onSelectParty={(id) => setSelectedParty(id)} />
            </div>
          ) : (
            <p className="lo-stage-note">Assembly seats are not available yet.</p>
          )}
          <p className="lo-speaker-label">
            Speaker&apos;s dais
            {snap.speaker ? `: ${snap.speaker.fullName}` : ": vacant"}
          </p>
          <div className="lo-stage-legend">
            {snap.parties.map((p) => (
              <button
                key={p.canonId}
                type="button"
                className="lo-legend-item"
                style={{
                  opacity: selectedParty && selectedParty !== p.short ? 0.45 : 1,
                  cursor: "pointer",
                  background: "transparent",
                  border: "none",
                  color: "inherit",
                }}
                onClick={() => setSelectedParty(selectedParty === p.short ? null : p.short)}
              >
                <span className="lo-party-dot" style={{ background: p.color }} />
                {p.short} <strong>{p.seats}</strong>
              </button>
            ))}
          </div>
          {selected ? (
            <p className="lo-stage-note">
              Highlighted: {selected.name} ({selected.seats} seats)
            </p>
          ) : null}
        </div>

        <aside className="lo-assembly-side">
          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Leadership</h2>
            <p className="lo-agenda-panel-lead">
              Speaker:{" "}
              {snap.speaker ? (
                <Link href={`/politicians/${snap.speaker.slug}`}>{snap.speaker.fullName}</Link>
              ) : (
                <em>vacant</em>
              )}
            </p>
            <p className="lo-agenda-meta">
              President:{" "}
              {snap.president ? (
                <Link href={`/politicians/${snap.president.slug}`}>{snap.president.fullName}</Link>
              ) : (
                <em>vacant</em>
              )}
            </p>
            {largest ? (
              <p className="lo-agenda-meta">
                Largest party: {largest.short} ({largest.seats})
                {largest.seats >= snap.majorityThreshold ? ", majority" : ""}
              </p>
            ) : null}
          </section>

          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Legislative business</h2>
            <p className="lo-agenda-meta">Open votes: {snap.openVotes}</p>
            <div className="lo-agenda-actions">
              <Link href="/assembly/bills" className="lo-btn lo-btn-primary">
                Bills and votes
              </Link>
              <Link href="/laws" className="lo-btn lo-btn-ghost">
                Current laws
              </Link>
            </div>
            <ul className="lo-agenda-list" style={{ marginTop: 12 }}>
              {snap.bills.map((b) => (
                <li key={b.id} className="lo-agenda-item">
                  <span className="lo-agenda-kind">{statusLabel(b.statusLabel)}</span>
                  <Link href={`/assembly/bills/${b.id}`} className="lo-agenda-title">
                    {b.title}
                  </Link>
                  <span className="lo-agenda-detail">{b.shortCode}</span>
                </li>
              ))}
              {snap.bills.length === 0 ? (
                <li className="lo-agenda-empty">No bills on the order paper.</li>
              ) : null}
            </ul>
          </section>
        </aside>
      </div>

      <section className="lo-card" style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: "1.05rem", marginBottom: 8 }}>Membership directory</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <label className="lo-field">
            <span>Search</span>
            <input
              className="lo-input"
              value={memberQ}
              onChange={(e) => setMemberQ(e.target.value)}
              aria-label="Search members by name"
            />
          </label>
          <label className="lo-field">
            <span>Party</span>
            <select
              className="lo-input"
              value={selectedParty ?? ""}
              onChange={(e) => setSelectedParty(e.target.value || null)}
            >
              <option value="">All parties</option>
              {snap.parties.map((p) => (
                <option key={p.short} value={p.short}>
                  {p.short} · {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="lo-field">
            <span>District</span>
            <input
              className="lo-input"
              value={constituencyFilter}
              onChange={(e) => setConstituencyFilter(e.target.value)}
              aria-label="Filter by district number or province"
            />
          </label>
        </div>
        <ul className="lo-agenda-list">
          {members.map((m) => (
            <li key={m.slug} className="lo-agenda-item" style={{ alignItems: "center" }}>
              <PoliticianIdentity
                fullName={m.fullName}
                initials={m.initials}
                slug={m.slug}
                partyShort={m.partyShort}
                partyColor={m.partyColor}
                portraitUrl={m.portraitUrl}
                size="sm"
                subtitle={m.constituencyLabel}
              />
            </li>
          ))}
          {members.length === 0 ? (
            <li className="lo-agenda-empty">No members matched.</li>
          ) : null}
        </ul>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
          <button
            type="button"
            className="lo-btn lo-btn-ghost"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            className="lo-btn lo-btn-ghost"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </section>
    </GameShell>
  );
}
