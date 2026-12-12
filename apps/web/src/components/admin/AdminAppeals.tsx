"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type AdminAppealRow = {
  id: string;
  reason: string;
  status: string;
  createdAt: string;
  username: string | null;
};

export function AdminAppeals({ appeals }: { appeals: AdminAppealRow[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function resolve(appealId: string, status: "accepted" | "rejected") {
    setBusy(appealId);
    setError(null);
    const res = await fetch("/api/admin/appeals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appealId, status }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Resolve failed");
      return;
    }
    router.refresh();
  }

  if (error) {
    return (
      <p className="lo-form-error" role="alert">
        {error}
      </p>
    );
  }

  if (appeals.length === 0) {
    return <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No open appeals.</p>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {appeals.map((a) => (
        <div key={a.id} className="lo-card">
          <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
            {a.username ?? "unknown"} · {a.createdAt.slice(0, 10)}
          </p>
          <p style={{ margin: "8px 0" }}>{a.reason}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="lo-btn lo-btn-ghost"
              disabled={busy === a.id}
              onClick={() => void resolve(a.id, "rejected")}
            >
              Reject
            </button>
            <button
              type="button"
              className="lo-btn lo-btn-primary"
              disabled={busy === a.id}
              onClick={() => void resolve(a.id, "accepted")}
            >
              Accept
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
