"use client";

import { useState } from "react";
import Link from "next/link";

export function SettingsForm({
  username,
  initial,
}: {
  username: string;
  initial: Record<string, unknown>;
}) {
  const [emailNotifications, setEmailNotifications] = useState(Boolean(initial.emailNotifications));
  const [tickSummaryEmail, setTickSummaryEmail] = useState(Boolean(initial.tickSummaryEmail));
  const [messageEmail, setMessageEmail] = useState(Boolean(initial.messageEmail));
  const [dataSaving, setDataSaving] = useState(Boolean(initial.dataSaving));
  const [confirmUsername, setConfirmUsername] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const res = await fetch("/api/account/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailNotifications, tickSummaryEmail, messageEmail, dataSaving }),
    });
    if (!res.ok) {
      setError("Could not save settings");
      return;
    }
    setStatus("Saved");
  }

  async function deleteAccount() {
    setError(null);
    if (!window.confirm("Permanently delete this account? Your character will be retired, not converted to an NPC.")) {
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
      <h2 style={{ fontSize: "1rem" }}>Notifications</h2>
      <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
        Email delivery depends on host configuration. Preferences are stored and apply when outbound
        email is enabled.
      </p>
      <label className="lo-check">
        <input type="checkbox" checked={emailNotifications} onChange={(e) => setEmailNotifications(e.target.checked)} />
        Enable email notifications
      </label>
      <label className="lo-check">
        <input type="checkbox" checked={tickSummaryEmail} onChange={(e) => setTickSummaryEmail(e.target.checked)} />
        Monthly summary emails
      </label>
      <label className="lo-check">
        <input type="checkbox" checked={messageEmail} onChange={(e) => setMessageEmail(e.target.checked)} />
        Message emails
      </label>

      <h2 style={{ fontSize: "1rem", marginTop: "1.25rem" }}>Bandwidth</h2>
      <label className="lo-check">
        <input type="checkbox" checked={dataSaving} onChange={(e) => setDataSaving(e.target.checked)} />
        Data-saving mode (skip portrait fetches)
      </label>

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
