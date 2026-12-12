"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Row = {
  id: string;
  fullName: string;
  slug: string;
  control: string;
  constituencyId: string | null;
  party: { name: string; short: string | null; color: string | null } | null;
  href: string;
};

export function PoliticianDirectory() {
  const [q, setQ] = useState("");
  const [party, setParty] = useState("");
  const [control, setControl] = useState("all");
  const [office, setOffice] = useState("");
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
        control,
        office,
        page: String(page),
        pageSize: "25",
      });
      const res = await fetch(`/api/politicians/search?${params}`);
      const data = await res.json().catch(() => ({ results: [], total: 0 }));
      setRows(data.results ?? []);
      setTotal(Number(data.total ?? 0));
      setPending(false);
    }, 200);
    return () => clearTimeout(handle);
  }, [q, party, control, office, page]);

  const pageCount = Math.max(1, Math.ceil(total / 25));

  return (
    <div>
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", marginBottom: 16 }}>
        <label className="lo-field">
          <span>Name</span>
          <input className="lo-input" value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} />
        </label>
        <label className="lo-field">
          <span>Party</span>
          <input className="lo-input" value={party} onChange={(e) => { setPage(1); setParty(e.target.value); }} />
        </label>
        <label className="lo-field">
          <span>Office</span>
          <input className="lo-input" value={office} onChange={(e) => { setPage(1); setOffice(e.target.value); }} />
        </label>
        <label className="lo-field">
          <span>Control</span>
          <select className="lo-input" value={control} onChange={(e) => { setPage(1); setControl(e.target.value); }}>
            <option value="all">All</option>
            <option value="human">Player-controlled</option>
            <option value="npc">Computer-controlled</option>
          </select>
        </label>
      </div>

      <div className="lo-card" style={{ overflowX: "auto" }}>
        {pending ? <p>Loading…</p> : null}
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
              <tr key={r.id}>
                <td>
                  <Link href={r.href}>{r.fullName}</Link>
                </td>
                <td>{r.party?.short ?? r.party?.name ?? "Independent"}</td>
                <td>{r.constituencyId ?? "None listed"}</td>
                <td>{r.control === "human" ? "Player" : "Computer"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && !pending ? (
          <p style={{ color: "var(--color-text-muted)" }}>No matching politicians.</p>
        ) : null}
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center" }}>
        <button type="button" className="lo-btn lo-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous
        </button>
        <span style={{ fontSize: "0.85rem" }}>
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
