"use client";

import { useCallback, useEffect, useState } from "react";

type UxSettings = {
  portraitPublishMode: "require_approval" | "publish_immediate";
  relocationPenaltyEnabled: boolean;
};

export function AdminUxSettings() {
  const [settings, setSettings] = useState<UxSettings | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/ux-settings");
    if (!res.ok) return;
    const data = await res.json();
    setSettings(data.settings as UxSettings);
  }, []);

  useEffect(() => {
    load().catch(() => null);
  }, [load]);

  async function save(patch: Partial<UxSettings>) {
    if (!window.confirm("Confirm admin setting change?")) return;
    setPending(true);
    setError(null);
    setStatus(null);
    const res = await fetch("/api/admin/ux-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...patch, confirmPassword: password }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Update failed");
      return;
    }
    setSettings(data.settings as UxSettings);
    setStatus("Settings saved.");
  }

  if (!settings) {
    return <p style={{ color: "var(--color-text-muted)" }}>Loading UX settings…</p>;
  }

  return (
    <div className="lo-card">
      <p className="lo-field-hint" style={{ marginTop: 0 }}>
        Portrait moderation and relocation policy. Changes use locked world metadata updates so they
        survive worker heartbeats. Relocation penalty stays off unless explicitly enabled.
      </p>
      <label className="lo-field">
        <span>Confirm with your password</span>
        <input
          type="password"
          className="lo-input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </label>
      <label className="lo-field">
        <span>Portrait publish mode</span>
        <select
          value={settings.portraitPublishMode}
          onChange={(e) =>
            setSettings({
              ...settings,
              portraitPublishMode: e.target.value as UxSettings["portraitPublishMode"],
            })
          }
        >
          <option value="require_approval">Require staff approval before public</option>
          <option value="publish_immediate">Publish immediately (still reportable)</option>
        </select>
      </label>
      <label className="lo-field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <input
          type="checkbox"
          checked={settings.relocationPenaltyEnabled}
          onChange={(e) =>
            setSettings({ ...settings, relocationPenaltyEnabled: e.target.checked })
          }
        />
        <span style={{ fontWeight: 400 }}>
          Enable relocation electoral support penalty (temporary local penalty on next contest in the
          new home  -  currently documented only; engine hook remains off until this flag is on and
          sim wiring is confirmed)
        </span>
      </label>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={pending || !password}
          onClick={() => void save(settings)}
        >
          {pending ? "Saving…" : "Save UX settings"}
        </button>
      </div>
      {error ? <p className="lo-form-error">{error}</p> : null}
      {status ? <p className="lo-field-hint">{status}</p> : null}
    </div>
  );
}
