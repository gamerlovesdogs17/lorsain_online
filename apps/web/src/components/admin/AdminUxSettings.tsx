"use client";

import { useCallback, useEffect, useState } from "react";

type UxSettings = {
  portraitPublishMode: "require_approval" | "publish_immediate";
  relocationPenaltyEnabled: boolean;
  relocationPenaltyStrength: number;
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

  async function save(patch: UxSettings) {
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

  const strengthPct = Math.round((settings.relocationPenaltyStrength ?? 0.12) * 100);

  return (
    <div className="lo-card">
      <p className="lo-field-hint" style={{ marginTop: 0 }}>
        Portrait moderation and relocation policy. Changes use locked world metadata so they survive
        worker heartbeats. Relocation penalty stays off unless explicitly enabled.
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
          Enable relocation electoral support penalty (temporary local haircut in the new home until
          that constituency race resolves)
        </span>
      </label>
      <label className="lo-field">
        <span>Penalty strength ({strengthPct}% haircut, safe range 5–25%)</span>
        <input
          type="range"
          min={5}
          max={25}
          step={1}
          value={strengthPct}
          disabled={!settings.relocationPenaltyEnabled}
          onChange={(e) =>
            setSettings({
              ...settings,
              relocationPenaltyStrength: Number(e.target.value) / 100,
            })
          }
        />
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
