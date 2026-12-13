"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GameShell } from "@/components/shell/GameShell";

type NotificationRow = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  readAt: string | null;
};

function groupKey(type: string): string {
  if (type.includes("message") || type.includes("thread")) return "Messages";
  if (type.includes("election") || type.includes("candidacy") || type.includes("ballot"))
    return "Elections";
  if (type.includes("leadership") || type.includes("party")) return "Party";
  if (type.includes("bill") || type.includes("legislat") || type.includes("vote"))
    return "Assembly";
  if (type.includes("moderat") || type.includes("portrait") || type.includes("report"))
    return "Moderation";
  return "Other";
}

function payloadSummary(payload: Record<string, unknown>): string {
  const keys = ["title", "summary", "message", "note", "from", "partyName", "electionTitle"];
  for (const k of keys) {
    const v = payload[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  const href = payload.href;
  if (typeof href === "string") return href;
  return "";
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications?limit=80");
    if (!res.ok) {
      setError("Could not load notifications.");
      return;
    }
    const data = await res.json();
    setItems(data.notifications ?? []);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    await load();
  }

  const visible = useMemo(
    () => (filter === "unread" ? items.filter((n) => !n.readAt) : items),
    [items, filter],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, NotificationRow[]>();
    for (const n of visible) {
      const g = groupKey(n.type);
      const cur = map.get(g) ?? [];
      cur.push(n);
      map.set(g, cur);
    }
    return [...map.entries()];
  }, [visible]);

  return (
    <GameShell>
      <div className="lo-inst-banner">
        <div>
          <p className="lo-eyebrow">Workspace</p>
          <h1>Notifications</h1>
          <p className="lo-page-sub" style={{ margin: 0 }}>
            Organized by political context. Mark items read when you have dealt with them.
          </p>
        </div>
        <div className="lo-inst-banner-meta">
          <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" onClick={() => void markAllRead()}>
            Mark all read
          </button>
          <Link href="/messages/threads" className="lo-btn lo-btn-ghost lo-btn-compact">
            Messages
          </Link>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          className={filter === "all" ? "lo-btn lo-btn-compact" : "lo-btn lo-btn-ghost lo-btn-compact"}
          onClick={() => setFilter("all")}
        >
          All
        </button>
        <button
          type="button"
          className={filter === "unread" ? "lo-btn lo-btn-compact" : "lo-btn lo-btn-ghost lo-btn-compact"}
          onClick={() => setFilter("unread")}
        >
          Unread
        </button>
      </div>

      {error ? <p className="lo-form-error">{error}</p> : null}

      {visible.length === 0 ? (
        <section className="lo-card">
          <p className="lo-muted" style={{ margin: 0 }}>
            {filter === "unread" ? "No unread notifications." : "No notifications yet."}
          </p>
        </section>
      ) : (
        grouped.map(([group, rows]) => (
          <section key={group} className="lo-card" style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: "1rem", marginTop: 0 }}>{group}</h2>
            <ul className="lo-qol-list">
              {rows.map((n) => {
                const summary = payloadSummary(n.payload);
                const href = typeof n.payload.href === "string" ? n.payload.href : null;
                return (
                  <li key={n.id} style={{ opacity: n.readAt ? 0.7 : 1 }}>
                    <strong>{n.type.replace(/_/g, " ")}</strong>
                    {summary ? <div className="lo-muted">{summary}</div> : null}
                    <div className="lo-muted" style={{ fontSize: "0.78rem" }}>
                      {new Date(n.createdAt).toLocaleString()}
                      {n.readAt ? " · read" : " · unread"}
                    </div>
                    {href ? (
                      <div style={{ marginTop: 4 }}>
                        <Link href={href}>Open</Link>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </GameShell>
  );
}
