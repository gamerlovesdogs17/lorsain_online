"use client";

import { useState } from "react";

const CATEGORIES = [
  { id: "inappropriate", label: "Inappropriate" },
  { id: "impersonation", label: "Impersonation" },
  { id: "hate", label: "Hate / harassment" },
  { id: "spam", label: "Spam" },
  { id: "other", label: "Other" },
] as const;

type Props = { politicianId: string };

export function ReportPortraitButton({ politicianId }: Props) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>(CATEGORIES[0].id);
  const [details, setDetails] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setMsg(null);
    const res = await fetch("/api/moderation/report-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ politicianId, category, details: details || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setMsg(typeof data.error === "string" ? data.error : "Report failed");
      return;
    }
    setMsg("Report submitted.");
    setOpen(false);
  }

  return (
    <div>
      <button type="button" className="lo-btn lo-btn-ghost" onClick={() => setOpen((v) => !v)}>
        Report portrait
      </button>
      {msg ? (
        <p style={{ margin: "8px 0 0", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>{msg}</p>
      ) : null}
      {open ? (
        <div className="lo-card" style={{ marginTop: 10 }}>
          <label className="lo-field">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="lo-field" style={{ marginTop: 10 }}>
            <span>Details (optional)</span>
            <textarea rows={2} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
          </label>
          <button
            type="button"
            className="lo-btn lo-btn-primary"
            style={{ marginTop: 10 }}
            disabled={pending}
            onClick={submit}
          >
            {pending ? "Sending…" : "Submit report"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
