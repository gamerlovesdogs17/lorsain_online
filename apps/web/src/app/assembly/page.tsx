"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";
import { Hemicycle } from "@/components/assembly/Hemicycle";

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

function statusLabel(raw: string): string {
  return raw.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function AssemblyPage() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [selectedParty, setSelectedParty] = useState<string | null>(null);
  const [memberQ, setMemberQ] = useState("");
  const [members, setMembers] = useState<
    { fullName: string; slug: string; constituencyId: string | null; partyShort: string | null }[]
  >([]);

  useEffect(() => {
    fetch("/api/assembly/snapshot")
      .then((r) => r.json())
      .then((d) => setSnap(d))
      .catch(() => setSnap(null));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({
      q: memberQ,
      pageSize: "30",
      office: "Assembly",
    });
    if (selectedParty) params.set("party", selectedParty);
    fetch(`/api/politicians/search?${params}`)
      .then((r) => r.json())
      .then((d) => {
        setMembers(
          (d.results ?? []).map((r: {
            fullName: string;
            slug: string;
            constituencyId: string | null;
            party: { short: string | null } | null;
          }) => ({
            fullName: r.fullName,
            slug: r.slug,
            constituencyId: r.constituencyId,
            partyShort: r.party?.short ?? null,
          })),
        );
      })
      .catch(() => setMembers([]));
  }, [memberQ, selectedParty]);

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

  return (
    <GameShell gameDateLabel={snap.gameDateLabel}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">National Assembly of Terena</p>
        <h1>The Chamber</h1>
        <p className="lo-page-sub">
          {snap.occupiedSeats}/{snap.totalSeats} seated · Majority {snap.majorityThreshold}
          {snap.vacantSeats > 0 ? ` · ${snap.vacantSeats} vacant` : ""}
        </p>
      </div>

      <div className="lo-assembly-layout">
        <div className="lo-stage">
          <div className="lo-stage-header">
            <span>National Assembly</span>
            <span>{snap.gameDateLabel}</span>
          </div>
          {hemicycleParties.length > 0 ? (
            <div className="lo-hemicycle-container">
              <Hemicycle
                parties={hemicycleParties}
                onSelectParty={(id) => setSelectedParty(id)}
              />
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
                    {b.shortCode}
                  </Link>
                  <span className="lo-agenda-detail">{b.title}</span>
                </li>
              ))}
              {snap.bills.length === 0 ? (
                <li className="lo-agenda-empty">No bills on the order paper.</li>
              ) : null}
            </ul>
          </section>

          <section className="lo-agenda-panel">
            <h2 className="lo-agenda-heading">Members</h2>
            <label className="lo-field">
              <span>Search</span>
              <input
                className="lo-input"
                value={memberQ}
                onChange={(e) => setMemberQ(e.target.value)}
                aria-label="Search members by name"
              />
            </label>
            <ul className="lo-agenda-list">
              {members.map((m) => (
                <li key={m.slug} className="lo-agenda-item">
                  <Link href={`/politicians/${m.slug}`} className="lo-agenda-title">
                    {m.fullName}
                  </Link>
                  <span className="lo-agenda-detail">
                    {[m.partyShort, m.constituencyId].filter(Boolean).join(" · ") || "Independent"}
                  </span>
                </li>
              ))}
              {members.length === 0 ? (
                <li className="lo-agenda-empty">No members matched.</li>
              ) : null}
            </ul>
          </section>
        </aside>
      </div>
    </GameShell>
  );
}
