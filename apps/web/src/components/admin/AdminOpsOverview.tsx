"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Snapshot = {
  timing: {
    lifecycleLabel: string;
    lifecycleStatus: string;
    gameDate: string;
    tickIndex: number;
    registrationMode: string;
    storedRegistrationMode: string | null;
    lastTickWorker: string | null;
    pauseReason: string | null;
  };
  accounts: {
    total: number;
    recent: Array<{
      id: string;
      username: string;
      email: string;
      role: string;
      emailVerified: boolean;
      createdAt: string;
      lastLoginAt: string | null;
    }>;
  };
  politicians: { total: number; human: number };
  billsByStatus: Record<string, number>;
  electionsByStatus: Record<string, number>;
  env: { authMode: string; nodeEnv: string };
};

type FoundAccount = {
  id: string;
  username: string;
  email: string;
  role: string;
  isBanned: boolean;
  suspendedUntil: string | null;
  createdAt: string;
  lastLoginAt: string | null;
};

function tally(map: Record<string, number>, keys: string[]): number {
  return keys.reduce((sum, k) => sum + (map[k] ?? 0), 0);
}

export function AdminOpsOverview() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FoundAccount[] | null>(null);
  const [health, setHealth] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/ops");
    if (!res.ok) {
      setError("Could not load operations snapshot");
      return;
    }
    setSnap((await res.json()) as Snapshot);
    setError(null);
  }, []);

  useEffect(() => {
    load().catch(() => null);
  }, [load]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/admin/ops?q=${encodeURIComponent(query)}`);
    if (!res.ok) {
      setError("Account search failed");
      return;
    }
    const data = await res.json();
    setFound(data.accounts ?? []);
  }

  async function pingHealth() {
    const res = await fetch("/api/health");
    const data = await res.json().catch(() => ({}));
    setHealth(res.ok ? `Web healthy · db ${data.db ?? "?"} · ${data.ms ?? "?"}ms` : "Health check failed");
  }

  if (!snap) {
    return (
      <div className="lo-card">
        <p style={{ margin: 0 }}>{error ?? "Loading operations…"}</p>
      </div>
    );
  }

  const activeBills = tally(snap.billsByStatus, [
    "introduced",
    "committee",
    "floor",
    "voting",
    "passed_assembly",
    "returned",
  ]);
  const enacted = snap.billsByStatus.enacted ?? 0;
  const openElections = tally(snap.electionsByStatus, [
    "upcoming",
    "filing",
    "campaign",
    "voting",
  ]);

  return (
    <div className="lo-card">
      <div className="lo-stat-row" style={{ marginBottom: 12 }}>
        <div>
          <p className="lo-stat-label">Lifecycle</p>
          <p className="lo-stat-value" style={{ fontSize: "1.05rem" }}>
            {snap.timing.lifecycleLabel}
          </p>
        </div>
        <div>
          <p className="lo-stat-label">Registration</p>
          <p className="lo-stat-value" style={{ fontSize: "1.05rem" }}>
            {snap.timing.registrationMode}
          </p>
        </div>
        <div>
          <p className="lo-stat-label">Accounts</p>
          <p className="lo-stat-value">{snap.accounts.total}</p>
        </div>
        <div>
          <p className="lo-stat-label">Human politicians</p>
          <p className="lo-stat-value">
            {snap.politicians.human}
            <span className="lo-stat-suffix"> / {snap.politicians.total}</span>
          </p>
        </div>
      </div>

      <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
        In-game {snap.timing.gameDate} · tick {snap.timing.tickIndex}
        {snap.timing.lastTickWorker ? ` · worker ${snap.timing.lastTickWorker}` : " · no worker tick yet"}
        {" · "}AUTH_MODE {snap.env.authMode}
        {snap.timing.storedRegistrationMode == null
          ? " · registration stored unset (env fallback may still force invites)"
          : ` · stored ${snap.timing.storedRegistrationMode}`}
      </p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <span style={{ fontSize: "0.85rem" }}>
          Active bills <strong>{activeBills}</strong>
        </span>
        <span style={{ fontSize: "0.85rem" }}>
          Enacted <strong>{enacted}</strong>
        </span>
        <span style={{ fontSize: "0.85rem" }}>
          Open elections <strong>{openElections}</strong>
        </span>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        <Link className="lo-btn lo-btn-ghost" href="/register" target="_blank">
          Check registration
        </Link>
        <Link className="lo-btn lo-btn-ghost" href="/assembly" target="_blank">
          Assembly
        </Link>
        <Link className="lo-btn lo-btn-ghost" href="/laws" target="_blank">
          Laws
        </Link>
        <Link className="lo-btn lo-btn-ghost" href="/elections" target="_blank">
          Elections
        </Link>
        <button type="button" className="lo-btn lo-btn-ghost" onClick={() => load()}>
          Refresh snapshot
        </button>
        <button type="button" className="lo-btn lo-btn-ghost" onClick={() => pingHealth()}>
          Ping health
        </button>
      </div>
      {health ? (
        <p style={{ margin: "0 0 12px", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
          {health}
        </p>
      ) : null}

      <h3 style={{ fontSize: "0.92rem", margin: "0 0 8px" }}>Find account</h3>
      <form onSubmit={search} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <input
          className="lo-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Username or email"
          style={{ minWidth: 220 }}
        />
        <button type="submit" className="lo-btn lo-btn-primary" disabled={query.trim().length < 2}>
          Search
        </button>
      </form>
      {found ? (
        found.length === 0 ? (
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>No matches.</p>
        ) : (
          <table className="lo-table" style={{ marginBottom: 12 }}>
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Flags</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {found.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.username}
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                      {a.email}
                    </div>
                  </td>
                  <td>{a.role}</td>
                  <td>
                    {[a.isBanned ? "banned" : null, a.suspendedUntil ? "suspended" : null]
                      .filter(Boolean)
                      .join(", ") || " - "}
                  </td>
                  <td>{a.createdAt.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}

      <h3 style={{ fontSize: "0.92rem", margin: "0 0 8px" }}>Recent accounts</h3>
      <table className="lo-table">
        <thead>
          <tr>
            <th>User</th>
            <th>Role</th>
            <th>Verified</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {snap.accounts.recent.map((a) => (
            <tr key={a.id}>
              <td>{a.username}</td>
              <td>{a.role}</td>
              <td>{a.emailVerified ? "yes" : "no"}</td>
              <td>{a.createdAt.slice(0, 10)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
