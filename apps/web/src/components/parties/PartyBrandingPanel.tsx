"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  partyId: string;
  colorHex: string;
  description: string | null;
  canEdit: boolean;
};

export function PartyBrandingPanel({ partyId, colorHex, description, canEdit }: Props) {
  const router = useRouter();
  const [color, setColor] = useState(colorHex);
  const [desc, setDesc] = useState(description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!canEdit) return null;

  async function saveMeta() {
    setPending(true);
    setError(null);
    setStatus(null);
    const res = await fetch(`/api/parties/${partyId}/branding`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ colorHex: color, description: desc }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Could not save branding");
      return;
    }
    setStatus("Colour and description saved.");
    router.refresh();
  }

  async function upload(kind: "logo" | "banner", file: File | null) {
    if (!file) return;
    setPending(true);
    setError(null);
    setStatus(null);
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("file", file);
    const res = await fetch(`/api/parties/${partyId}/branding`, { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Upload failed");
      return;
    }
    setStatus(kind === "logo" ? "Logo updated." : "Banner updated.");
    router.refresh();
  }

  return (
    <div className="lo-card" style={{ marginBottom: 16 }}>
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Party appearance</h2>
      <p style={{ margin: "0 0 12px", fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
        Leaders and deputies can set colour, logo, and banner. Site administrators may also edit
        these fields.
      </p>
      <div className="lo-form-row" style={{ marginBottom: 10 }}>
        <label className="lo-field">
          <span>Party colour</span>
          <input
            className="lo-input"
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#5a7d8c"}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <label className="lo-field">
          <span>Hex</span>
          <input
            className="lo-input"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            maxLength={7}
          />
        </label>
      </div>
      <label className="lo-field" style={{ marginBottom: 10 }}>
        <span>Public description</span>
        <textarea
          className="lo-input"
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          maxLength={2000}
          rows={3}
        />
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button
          type="button"
          className="lo-btn lo-btn-primary"
          disabled={pending}
          onClick={() => saveMeta()}
        >
          Save colour and description
        </button>
      </div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <label className="lo-field">
          <span>Logo image</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={pending}
            onChange={(e) => upload("logo", e.target.files?.[0] ?? null)}
          />
        </label>
        <label className="lo-field">
          <span>Banner image</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={pending}
            onChange={(e) => upload("banner", e.target.files?.[0] ?? null)}
          />
        </label>
      </div>
      {status ? (
        <p style={{ marginTop: 10, fontSize: "0.82rem" }}>{status}</p>
      ) : null}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
