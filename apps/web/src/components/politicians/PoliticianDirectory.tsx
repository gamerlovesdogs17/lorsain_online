"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PoliticianIdentity } from "@/components/ui/PoliticianIdentity";

type Row = {
  id: string;
  fullName: string;
  slug: string;
  control: string;
  constituencyId: string | null;
  constituencyLabel: string | null;
  party: { name: string; short: string | null; color: string | null } | null;
  portraitUrl?: string | null;
  officeLabel?: string | null;
  href: string;
};

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

const DISCOVERY = [
  { id: "", label: "All active" },
  { id: "leadership", label: "National leadership" },
  { id: "cabinet", label: "Cabinet" },
  { id: "assembly", label: "Assembly members" },
  { id: "candidates", label: "Active candidates" },
  { id: "human", label: "Player-controlled" },
] as const;

export function PoliticianDirectory() {
  const [q, setQ] = useState("");
  const [party, setParty] = useState("");
  const [control, setControl] = useState("all");
  const [office, setOffice] = useState("");
  const [discovery, setDiscovery] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const handle = setTimeout(async () => {
      setPending(true);
      const params = new URLSearchParams({
        q,
        party,
        control: discovery === "human" ? "human" : control,
        office: discovery === "cabinet" ? "minister" : discovery === "leadership" ? "president" : office,
        discovery,
        page: String(page),
        pageSize: "25",
      });
      if (discovery === "assembly") params.set("office", "assembly");
      if (discovery === "candidates") params.set("discovery", "candidates");
      const res = await fetch(`/api/politicians/search?${params}`);
      const data = await res.json().catch(() => ({ results: [], total: 0 }));
      setRows(data.results ?? []);
      setTotal(Number(data.total ?? 0));
      setPending(false);
    }, 200);
    return () => clearTimeout(handle);
  }, [q, party, control, office, discovery, page]);

  const pageCount = Math.max(1, Math.ceil(total / 25));

  return (
    <div>
      <div className="lo-discovery-chips" role="tablist" aria-label="Political discovery">
        {DISCOVERY.map((d) => (
          <button
            key={d.id || "all"}
            type="button"
            role="tab"
            aria-selected={discovery === d.id}
            className={`lo-discovery-chip${discovery === d.id ? " is-active" : ""}`}
            onClick={() => {
              setPage(1);
              setDiscovery(d.id);
              if (d.id === "human") setControl("human");
              else if (control === "human" && d.id !== "human") setControl("all");
            }}
          >
            {d.label}
          </button>
        ))}
      </div>

      <div
        style={{
          display: "grid",
          gap: 10,
          gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
          marginBottom: 16,
        }}
      >
        <label className="lo-field">
          <span>Name</span>
          <input
            className="lo-input"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
          />
        </label>
        <label className="lo-field">
          <span>Party</span>
          <input
            className="lo-input"
            value={party}
            onChange={(e) => {
              setPage(1);
              setParty(e.target.value);
            }}
          />
        </label>
        <label className="lo-field">
          <span>Office</span>
          <input
            className="lo-input"
            value={office}
            onChange={(e) => {
              setPage(1);
              setOffice(e.target.value);
            }}
            placeholder="e.g. Finance"
          />
        </label>
        <label className="lo-field">
          <span>Control</span>
          <select
            className="lo-input"
            value={control}
            onChange={(e) => {
              setPage(1);
              setControl(e.target.value);
            }}
          >
            <option value="all">All</option>
            <option value="human">Player-controlled</option>
            <option value="npc">Computer-controlled</option>
          </select>
        </label>
      </div>

      <div className="lo-politician-list" aria-busy={pending}>
        {pending ? <p className="lo-muted">Loading…</p> : null}
        <ul className="lo-politician-rows">
          {rows.map((r) => (
            <li key={r.id} className="lo-politician-row">
              <PoliticianIdentity
                fullName={r.fullName}
                initials={initialsOf(r.fullName)}
                slug={r.slug}
                partyColor={r.party?.color}
                partyShort={r.party?.short ?? r.party?.name}
                portraitUrl={r.portraitUrl}
                size="md"
                subtitle={[r.officeLabel, r.constituencyLabel].filter(Boolean).join(" · ") || null}
              />
              <span className="lo-politician-row-meta">
                {r.control === "human" ? "Player" : "NPC"}
              </span>
            </li>
          ))}
        </ul>
        {rows.length === 0 && !pending ? (
          <p className="lo-muted">No matching politicians.</p>
        ) : null}
      </div>

      {/* Compact table fallback for dense desktop review */}
      <details className="lo-directory-table-details">
        <summary>Table view</summary>
        <div className="lo-card" style={{ overflowX: "auto", marginTop: 8 }}>
          <table className="lo-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Party</th>
                <th>Constituency</th>
                <th>Control</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`t-${r.id}`}>
                  <td>
                    <Link href={r.href}>{r.fullName}</Link>
                  </td>
                  <td>{r.party?.short ?? r.party?.name ?? "Independent"}</td>
                  <td>{r.constituencyLabel ?? "None listed"}</td>
                  <td>{r.control === "human" ? "Player" : "Computer"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>
        <button
          type="button"
          className="lo-btn lo-btn-ghost"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </button>
        <span style={{ fontSize: "0.9rem" }}>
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
    </div>
  );
}
