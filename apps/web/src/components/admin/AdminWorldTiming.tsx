"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Timing = {
  gameDate: string;
  tickIndex: number;
  paused: boolean;
  pauseReason: string | null;
  officialStartedAt: string | null;
  nextTickDueAt: string | null;
  registrationMode: "open" | "invite" | "closed";
  storedRegistrationMode: "open" | "invite" | "closed" | null;
  lifecycleStatus: "awaiting_launch" | "paused" | "running" | "unverified";
  lastTickWorker: string | null;
};

function lifecycleLabel(status: Timing["lifecycleStatus"]): string {
  switch (status) {
    case "awaiting_launch":
      return "Awaiting official launch";
    case "paused":
      return "World paused";
    case "running":
      return "World running";
    case "unverified":
      return "Status unverified";
  }
}

function modeLabel(mode: "open" | "invite" | "closed"): string {
  if (mode === "open") return "Open";
  if (mode === "invite") return "Invite-only";
  return "Closed";
}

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
    const t = data.timing as Timing;
    setTiming(t);
    if (t?.storedRegistrationMode) setMode(t.storedRegistrationMode);
    else if (t?.registrationMode) setMode(t.registrationMode);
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
      setError(typeof data.error === "string" ? data.error : "Failed");
      return;
    }
    if (action === "registration_mode") {
      const effective = data.registrationMode ?? data.timing?.registrationMode;
      const stored = data.storedRegistrationMode ?? data.timing?.storedRegistrationMode;
      setStatus(
        `Registration saved. Stored: ${modeLabel(stored ?? mode)}. Players experience: ${modeLabel(effective ?? mode)}.`,
      );
    } else {
      setStatus(typeof data.ok === "boolean" ? "Done." : JSON.stringify(data));
    }
    setPassword("");
    await load();
  }

  const envFallback =
    timing &&
    timing.storedRegistrationMode == null &&
    timing.registrationMode === "invite";

  return (
    <div className="lo-card">
      {timing ? (
        <div style={{ marginBottom: 12 }}>
          <p style={{ margin: "0 0 6px", fontSize: "0.95rem" }}>
            <strong>{lifecycleLabel(timing.lifecycleStatus)}</strong>
            {" · "}
            In-game {timing.gameDate} · month index {timing.tickIndex}
          </p>
          <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
            {timing.lifecycleStatus === "awaiting_launch"
              ? "Not officially started. Resume / official start begins the calendar."
              : timing.lifecycleStatus === "paused"
                ? `Paused${timing.pauseReason ? `: ${timing.pauseReason}` : ""}. Deadlines frozen.`
                : timing.lifecycleStatus === "running"
                  ? `Next monthly boundary due ${timing.nextTickDueAt ?? "unscheduled"} (processing runs hourly while active).`
                  : "Timing could not be verified. Do not treat the world as running."}
            {timing.lastTickWorker ? ` · last worker ${timing.lastTickWorker}` : ""}
          </p>
          <p style={{ margin: "6px 0 0", fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
            Manual worker command <code>advance_tick</code> advances{" "}
            <strong>one in-game month</strong>, not one processing hour.
          </p>
          <p style={{ margin: "8px 0 0", fontSize: "0.82rem" }}>
            Players experience registration:{" "}
            <strong>{modeLabel(timing.registrationMode)}</strong>
            {timing.storedRegistrationMode == null
              ? " (no database setting  -  using environment fallback)"
              : ` (stored as ${modeLabel(timing.storedRegistrationMode)})`}
          </p>
          {envFallback ? (
            <p className="lo-form-error" style={{ marginTop: 8 }} role="status">
              Registration still requires invites until you save Open below. The panel used to show
              Open by default even when players still needed tokens.
            </p>
          ) : null}
          <p style={{ margin: "6px 0 0", fontSize: "0.78rem" }}>
            <Link href="/register" target="_blank">
              Open /register
            </Link>{" "}
            to verify what ordinary players see.
          </p>
        </div>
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

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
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
      </div>

      <div
        style={{
          marginTop: 16,
          paddingTop: 12,
          borderTop: "1px solid var(--color-border-fine)",
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          alignItems: "end",
        }}
      >
        <label className="lo-field">
          <span>Registration mode</span>
          <select
            className="lo-input"
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
          >
            <option value="open">Open (no invite)</option>
            <option value="invite">Invite-only</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={!reason.trim() || !password}
          onClick={() => run("registration_mode", { mode })}
        >
          Save registration mode
        </button>
      </div>

      <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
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
        Preview lists matching records without deleting. Clear removes only non-enacted NPC seed
        bills. Enacted laws and player bills are never removed.
      </p>

      {status ? (
        <pre
          style={{
            marginTop: 10,
            fontSize: "0.78rem",
            whiteSpace: "pre-wrap",
            color: "var(--color-text-secondary, #2e2e36)",
          }}
        >
          {status}
        </pre>
      ) : null}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
