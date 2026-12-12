"use client";

import { useCallback, useEffect, useState } from "react";

type Timing = {
  gameDate: string;
  tickIndex: number;
  paused: boolean;
  pauseReason: string | null;
  officialStartedAt: string | null;
  nextTickDueAt: string | null;
  registrationMode: "open" | "invite" | "closed";
};

export function AdminWorldTiming() {
  const [timing, setTiming] = useState<Timing | null>(null);
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"open" | "invite" | "closed">("open");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/world-timing");
    if (!res.ok) return;
    const data = await res.json();
    setTiming(data.timing);
    if (data.timing?.registrationMode) setMode(data.timing.registrationMode);
  }, []);

  useEffect(() => {
    load().catch(() => null);
  }, [load]);

  async function run(action: string, extra: Record<string, string> = {}) {
    setError(null);
    setStatus(null);
    const res = await fetch("/api/admin/world-timing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason, confirmPassword: password, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed");
      return;
    }
    setStatus(JSON.stringify(data));
    setPassword("");
    await load();
  }

  return (
    <div className="lo-card">
      <h2 style={{ fontSize: "1rem" }}>World timing</h2>
      {timing ? (
        <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Date {timing.gameDate} · tick {timing.tickIndex} ·{" "}
          {timing.paused ? `Paused (${timing.pauseReason ?? "no reason"})` : "Running"}
          {timing.officialStartedAt ? ` · started ${timing.officialStartedAt}` : " · not officially started"}
          {timing.nextTickDueAt ? ` · next month ${timing.nextTickDueAt}` : ""}
          · registration {timing.registrationMode}
        </p>
      ) : (
        <p>Loading…</p>
      )}
      <label className="lo-field">
        <span>Reason (audited)</span>
        <input className="lo-input" value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="lo-field">
        <span>Your password</span>
        <input
          className="lo-input"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={!reason.trim() || !password}
          onClick={() => run("pause")}
        >
          Pause world
        </button>
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={!reason.trim() || !password}
          onClick={() => run("resume")}
        >
          Resume / official start
        </button>
        <button
          type="button"
          className="lo-btn lo-btn-ghost"
          onClick={async () => {
            setError(null);
            setStatus(null);
            const res = await fetch("/api/admin/world-timing?preview=seed_npc_bills");
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              setError(data.error ?? "Preview failed");
              return;
            }
            const preview = data.preview as {
              matched: number;
              scannedNpcNonEnacted: number;
              bills: Array<{ id: string; title: string; status: string }>;
            };
            setStatus(
              `Preview: ${preview.matched} of ${preview.scannedNpcNonEnacted} NPC non-enacted bills match seed cleanup.\n` +
                preview.bills.map((b) => `- [${b.status}] ${b.title} (${b.id})`).join("\n"),
            );
          }}
        >
          Preview seed NPC bills
        </button>
        <button
          type="button"
          className="lo-btn lo-btn-ghost"
          disabled={!password}
          onClick={() => run("clear_placeholder_bills", { reason: reason || "clear seed NPC bills" })}
        >
          Clear seed NPC bills
        </button>
      </div>
      <p style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginTop: 8 }}>
        Preview lists matching records without deleting. Clear removes only non-enacted bills
        sponsored by NPCs that match seed provenance markers. Enacted laws and player bills are
        never removed. Prefer <code>pnpm ops:pause-world</code> for maintenance; rewind requires
        stakeholder approval and <code>ALLOW_WORLD_REWIND=YES</code>.
      </p>
      <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
        <label className="lo-field">
          <span>Registration mode</span>
          <select className="lo-input" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="open">Open</option>
            <option value="invite">Invite-only</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <button
          type="button"
          className="lo-btn lo-btn-ghost"
          disabled={!reason.trim() || !password}
          onClick={() => run("registration_mode", { mode })}
        >
          Save registration mode
        </button>
      </div>
      {status ? <p style={{ fontSize: "0.8rem" }}>{status}</p> : null}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
