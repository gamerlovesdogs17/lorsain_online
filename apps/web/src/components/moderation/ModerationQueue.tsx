"use client";

import { useCallback, useEffect, useState } from "react";

type Report = {
  id: string;
  category: string;
  details: string | null;
  status: string;
  createdAt: string;
  politicianId: string | null;
  politicianName: string | null;
  politicianSlug: string | null;
  portraitKey: string | null;
  reporterUsername: string | null;
};

export function ModerationQueue() {
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/moderation/queue");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Could not load queue");
      return;
    }
    setReports(data.reports ?? []);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(reportId: string, action: "dismiss" | "remove_portrait") {
    setBusy(reportId);
    const res = await fetch("/api/moderation/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId, action }),
    });
    setBusy(null);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(typeof data.error === "string" ? data.error : "Resolve failed");
      return;
    }
    await load();
  }

  async function approve(politicianId: string, reportId: string) {
    setBusy(reportId);
    const res = await fetch("/api/moderation/approve-portrait", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ politicianId }),
    });
    if (res.ok) {
      await resolve(reportId, "dismiss");
    } else {
      setBusy(null);
      const data = await res.json().catch(() => ({}));
      setError(typeof data.error === "string" ? data.error : "Approve failed");
    }
  }

  if (error) {
    return (
      <div className="lo-card">
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="lo-card">
        <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No open portrait reports.</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {reports.map((r) => (
        <div key={r.id} className="lo-card">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <strong style={{ fontFamily: "var(--font-serif)" }}>
                {r.politicianName ?? "Unknown politician"}
              </strong>
              <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                Reported as <em>{r.category}</em> by {r.reporterUsername ?? "unknown"}
                {r.details ? `  -  ${r.details}` : ""}
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {r.politicianId ? (
                <button
                  type="button"
                  className="lo-btn lo-btn-ghost"
                  disabled={busy === r.id}
                  onClick={() => approve(r.politicianId!, r.id)}
                >
                  Approve portrait
                </button>
              ) : null}
              <button
                type="button"
                className="lo-btn lo-btn-ghost"
                disabled={busy === r.id}
                onClick={() => resolve(r.id, "dismiss")}
              >
                Dismiss
              </button>
              <button
                type="button"
                className="lo-btn lo-btn-primary"
                disabled={busy === r.id}
                onClick={() => resolve(r.id, "remove_portrait")}
              >
                Remove portrait
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
