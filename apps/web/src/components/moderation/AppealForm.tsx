"use client";

import { useState } from "react";

export function AppealForm() {
  const [reason, setReason] = useState("");
  const [reportId, setReportId] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setError(null);
    setStatus(null);
    const res = await fetch("/api/appeals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reason,
        reportId: reportId.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Could not submit appeal");
      return;
    }
    setStatus("Appeal submitted");
    setReason("");
    setReportId("");
  }

  return (
    <div className="lo-card" style={{ maxWidth: 520 }}>
      <label className="lo-field">
        <span>Why should this decision be reviewed?</span>
        <textarea className="lo-input" rows={5} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="lo-field">
        <span>Related report ID (optional)</span>
        <input className="lo-input" value={reportId} onChange={(e) => setReportId(e.target.value)} />
      </label>
      <button type="button" className="lo-btn lo-btn-primary" disabled={pending || !reason.trim()} onClick={submit}>
        Submit appeal
      </button>
      {status ? <p style={{ color: "var(--color-text-muted)" }}>{status}</p> : null}
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
