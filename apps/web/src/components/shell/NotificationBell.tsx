"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type NotificationRow = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  readAt: string | null;
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications?limit=12");
    if (!res.ok) {
      setError("Unable to load");
      return;
    }
    const data = await res.json();
    setItems(data.notifications ?? []);
    setUnreadCount(Number(data.unread ?? data.unreadCount ?? 0));
    setError(null);
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    await load();
  }

  return (
    <div className="lo-notify" style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        className="lo-btn lo-btn-ghost"
        aria-expanded={open}
        aria-label={unreadCount ? `${unreadCount} unread notifications` : "Notifications"}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load();
        }}
        style={{ padding: "6px 10px", position: "relative" }}
      >
        Alerts
        {unreadCount > 0 ? (
          <span
            aria-hidden
            style={{
              marginLeft: 6,
              minWidth: 18,
              height: 18,
              borderRadius: 9,
              background: "var(--color-accent)",
              color: "#fff",
              fontSize: "0.68rem",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 5px",
            }}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          className="lo-card"
          role="dialog"
          aria-label="Notifications"
          style={{
            position: "absolute",
            right: 0,
            top: "calc(100% + 6px)",
            width: "min(320px, 86vw)",
            zIndex: 250,
            maxHeight: 360,
            overflowY: "auto",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
            <strong style={{ fontFamily: "var(--font-serif)" }}>Notifications</strong>
            <button type="button" className="lo-btn lo-btn-ghost" style={{ padding: "2px 8px" }} onClick={markAllRead}>
              Mark read
            </button>
          </div>
          {error ? <p className="lo-form-error">{error}</p> : null}
          {items.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>No notifications.</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {items.map((n) => (
                <li
                  key={n.id}
                  style={{
                    padding: "8px 0",
                    borderBottom: "1px solid var(--color-border-fine)",
                    fontSize: "0.82rem",
                    opacity: n.readAt ? 0.65 : 1,
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{n.type.replace(/_/g, " ")}</div>
                  <div style={{ color: "var(--color-text-muted)" }}>
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link href="/notifications" className="lo-btn lo-btn-ghost" onClick={() => setOpen(false)}>
              All alerts
            </Link>
            <Link href="/messages/threads" className="lo-btn lo-btn-ghost" onClick={() => setOpen(false)}>
              Threads
            </Link>
            <Link href="/bookmarks" className="lo-btn lo-btn-ghost" onClick={() => setOpen(false)}>
              Bookmarks
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
