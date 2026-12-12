"use client";

import { useCallback, useEffect, useState } from "react";

type Note = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  readAt: string | null;
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    const res = await fetch("/api/notifications");
    if (!res.ok) return;
    const data = await res.json();
    setItems(data.notifications ?? []);
    setUnread(data.unread ?? 0);
  }, []);

  useEffect(() => {
    load().catch(() => null);
    const t = setInterval(() => load().catch(() => null), 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function markAll() {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    await load();
  }

  return (
    <div className="lo-notify">
      <button
        type="button"
        className="lo-notify-bell"
        aria-expanded={open}
        aria-label={unread ? `${unread} unread notifications` : "Notifications"}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
          <path
            d="M9 2.5c-2.2 0-4 1.7-4 3.8V9L3.5 12h11L13 9V6.3C13 4.2 11.2 2.5 9 2.5Z"
            stroke="currentColor"
            strokeWidth="1.3"
          />
          <path d="M7.2 13.2a1.8 1.8 0 0 0 3.6 0" stroke="currentColor" strokeWidth="1.3" />
        </svg>
        {unread > 0 ? <span className="lo-notify-badge">{unread > 9 ? "9+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="lo-notify-drawer" role="dialog" aria-label="Notifications">
          <div className="lo-notify-head">
            <strong>Notifications</strong>
            <button type="button" className="lo-btn lo-btn-ghost lo-btn-compact" onClick={markAll}>
              Mark all read
            </button>
          </div>
          {items.length === 0 ? (
            <p className="lo-notify-empty">No notifications yet.</p>
          ) : (
            <ul className="lo-notify-list">
              {items.map((n) => (
                <li key={n.id} className={n.readAt ? undefined : "is-unread"}>
                  <span className="lo-notify-type">{n.type.replace(/_/g, " ")}</span>
                  <span className="lo-notify-time">{new Date(n.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
