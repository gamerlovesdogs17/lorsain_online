"use client";

import { useState } from "react";

type Props = {
  targetType: "message" | "thread_message" | "statement" | "statement_reply" | "bio" | "portrait";
  targetContentId?: string;
  targetPoliticianId?: string;
  targetPortraitVariantId?: string;
  label?: string;
};

export function ReportButton({
  targetType,
  targetContentId,
  targetPoliticianId,
  targetPortraitVariantId,
  label = "Report",
}: Props) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("inappropriate");
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setStatus(null);
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType,
        category,
        details: details || undefined,
        targetContentId,
        targetPoliticianId,
        targetPortraitVariantId,
      }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setStatus(data.error ?? "Could not file report");
      return;
    }
    setStatus("Report filed");
    setOpen(false);
  }

  return (
    <span className="lo-report">
      <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" onClick={() => setOpen((v) => !v)}>
        {label}
      </button>
      {status ? <span className="lo-report-status">{status}</span> : null}
      {open ? (
        <div className="lo-report-panel" role="dialog" aria-label="Report content">
          <label className="lo-field">
            <span>Reason</span>
            <select className="lo-input" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="inappropriate">Inappropriate</option>
              <option value="impersonation">Impersonation</option>
              <option value="hate">Hate</option>
              <option value="spam">Spam</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="lo-field">
            <span>Details (optional)</span>
            <textarea
              className="lo-input"
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={500}
            />
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={submit}>
              Submit report
            </button>
            <button type="button" className="lo-btn lo-btn-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </span>
  );
}
