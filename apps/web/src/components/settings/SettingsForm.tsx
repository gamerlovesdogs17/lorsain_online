"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_PLAYER_TIMEZONE,
  PLAYER_TIMEZONE_OPTIONS,
  normalizePlayerTimezone,
} from "@/lib/player-time";

export function SettingsForm({
  username,
  initial,
  isAdmin = false,
  adminPath = "/admin",
}: {
  username: string;
  initial: Record<string, unknown>;
  isAdmin?: boolean;
  adminPath?: string;
}) {
  const [emailNotifications, setEmailNotifications] = useState(Boolean(initial.emailNotifications));
  const [tickSummaryEmail, setTickSummaryEmail] = useState(Boolean(initial.tickSummaryEmail));
  const [messageEmail, setMessageEmail] = useState(Boolean(initial.messageEmail));
  const [dataSaving, setDataSaving] = useState(Boolean(initial.dataSaving));
  const [showAdminControls, setShowAdminControls] = useState(
    initial.showAdminControls === false ? false : true,
  );
  const [timezone, setTimezone] = useState(
    normalizePlayerTimezone(initial.timezone ?? DEFAULT_PLAYER_TIMEZONE),
  );
  const [tzQuery, setTzQuery] = useState("");
  const [confirmUsername, setConfirmUsername] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const zones = useMemo(() => {
    const q = tzQuery.trim().toLowerCase();
    if (!q) return PLAYER_TIMEZONE_OPTIONS;
    return PLAYER_TIMEZONE_OPTIONS.filter(
      (z) => z.label.toLowerCase().includes(q) || z.id.toLowerCase().includes(q),
    );
  }, [tzQuery]);

  async function save() {
    setError(null);
    setStatus(null);
    const res = await fetch("/api/account/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        emailNotifications,
        tickSummaryEmail,
        messageEmail,
        dataSaving,
        timezone,
        ...(isAdmin ? { showAdminControls } : {}),
      }),
    });
    if (!res.ok) {
      setError("Could not save settings");
      return;
    }
    setStatus("Saved");
  }

  async function deleteAccount() {
    setError(null);
    if (
      !window.confirm(
        "Permanently delete this account? Your character will be retired, not converted to an NPC.",
      )
    ) {
      return;
    }
    const res = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmUsername }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Deletion failed");
      return;
    }
    window.location.href = "/";
  }

  return (
    <div className="lo-card" style={{ maxWidth: 520 }}>
      <h2 style={{ fontSize: "1rem" }}>Timezone</h2>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Deadlines and message times use your preference. Simulation timing stays on UTC and is not
        affected. Default is Central Time (America/Chicago), including CST/CDT.
      </p>
      <label className="lo-field">
        <span>Search timezones</span>
        <input
          className="lo-input"
          value={tzQuery}
          onChange={(e) => setTzQuery(e.target.value)}
          placeholder="Chicago, London, Tokyo…"
        />
      </label>
      <label className="lo-field">
        <span>Display timezone</span>
        <select
          className="lo-input"
          value={timezone}
          onChange={(e) => setTimezone(normalizePlayerTimezone(e.target.value))}
        >
          {zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.label}
            </option>
          ))}
          {!zones.some((z) => z.id === timezone) ? (
            <option value={timezone}>{timezone}</option>
          ) : null}
        </select>
      </label>

      <h2 style={{ fontSize: "1rem", marginTop: "1.25rem" }}>Notifications</h2>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Email delivery depends on host configuration. Preferences are stored and apply when outbound
        email is enabled.
      </p>
      <label className="lo-check">
        <input
          type="checkbox"
          checked={emailNotifications}
          onChange={(e) => setEmailNotifications(e.target.checked)}
        />
        Enable email notifications
      </label>
      <label className="lo-check">
        <input
          type="checkbox"
          checked={tickSummaryEmail}
          onChange={(e) => setTickSummaryEmail(e.target.checked)}
        />
        Monthly summary emails
      </label>
      <label className="lo-check">
        <input
          type="checkbox"
          checked={messageEmail}
          onChange={(e) => setMessageEmail(e.target.checked)}
        />
        Message emails
      </label>

      <h2 style={{ fontSize: "1rem", marginTop: "1.25rem" }}>Bandwidth</h2>
      <label className="lo-check">
        <input type="checkbox" checked={dataSaving} onChange={(e) => setDataSaving(e.target.checked)} />
        Data-saving mode (skip portrait fetches)
      </label>

      {isAdmin ? (
        <>
          <h2 style={{ fontSize: "1rem", marginTop: "1.25rem" }}>Administrator interface</h2>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            Presentation only — your permissions are unchanged. When disabled, contextual admin
            controls are hidden on ordinary gameplay pages so you can play like an ordinary player.
          </p>
          <label className="lo-check">
            <input
              type="checkbox"
              checked={showAdminControls}
              onChange={(e) => setShowAdminControls(e.target.checked)}
            />
            Show administrator controls
          </label>
          <p style={{ fontSize: "0.82rem", marginTop: 8 }}>
            <Link href={adminPath}>Open administration</Link>
          </p>
        </>
      ) : null}

      <button type="button" className="lo-btn lo-btn-primary" style={{ marginTop: 12 }} onClick={save}>
        Save preferences
      </button>
      {status ? <p style={{ color: "var(--color-text-muted)" }}>{status}</p> : null}

      <p style={{ marginTop: 16 }}>
        <Link href="/appeals">File a moderation appeal</Link>
      </p>

      <h2 style={{ fontSize: "1rem", marginTop: "1.75rem", color: "var(--color-danger, #8b3a3a)" }}>
        Delete account
      </h2>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Type <strong>{username}</strong> to confirm. Offices vacate constitutionally; a reserve NPC
        may return to the stage without inheriting your identity.
      </p>
      <input
        className="lo-input"
        value={confirmUsername}
        onChange={(e) => setConfirmUsername(e.target.value)}
        placeholder={username}
      />
      <button
        type="button"
        className="lo-btn lo-btn-ghost"
        style={{ marginTop: 8 }}
        disabled={confirmUsername !== username}
        onClick={deleteAccount}
      >
        Delete my account
      </button>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
