"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PoliticianPortrait } from "@/components/ui/PoliticianPortrait";

type Row = {
  id: string;
  subject: string | null;
  preview: string;
  channel: string;
  sentAt: string;
  direction: "in" | "out";
  unread: boolean;
  senderName: string;
  senderSlug: string;
  recipientName: string;
  recipientSlug: string;
  senderPortraitUrl?: string | null;
  recipientPortraitUrl?: string | null;
};

export function InboxClient() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (next?: string | null, append = false) => {
    setLoading(true);
    const q = next ? `?cursor=${encodeURIComponent(next)}` : "";
    const res = await fetch(`/api/messages/inbox${q}`);
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(typeof data.error === "string" ? data.error : "Could not load inbox");
      return;
    }
    setError(null);
    setRows((prev) => (append ? [...prev, ...(data.messages ?? [])] : data.messages ?? []));
    setCursor(data.nextCursor ?? null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      {rows.length === 0 && !loading ? (
        <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No messages yet.</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {rows.map((m) => {
            const otherName = m.direction === "in" ? m.senderName : m.recipientName;
            const otherSlug = m.direction === "in" ? m.senderSlug : m.recipientSlug;
            const portraitUrl =
              m.direction === "in" ? m.senderPortraitUrl : m.recipientPortraitUrl;
            const initials = otherName
              .split(/\s+/)
              .map((p) => p[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();
            return (
              <li key={m.id}>
                <Link
                  href={`/messages/${m.id}`}
                  style={{
                    display: "flex",
                    gap: 12,
                    alignItems: "flex-start",
                    textDecoration: "none",
                    color: "inherit",
                    opacity: m.unread ? 1 : 0.92,
                    padding: "10px 0",
                    borderBottom: "1px solid var(--color-border)",
                    borderLeft: m.unread ? "3px solid var(--color-accent)" : "3px solid transparent",
                    paddingLeft: 8,
                  }}
                >
                  <PoliticianPortrait
                    fullName={otherName}
                    initials={initials || "?"}
                    portraitUrl={portraitUrl ?? null}
                    size={36}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontFamily: "var(--font-serif)" }}>{otherName}</strong>
                      <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                        {m.channel.toUpperCase()} · {new Date(m.sentAt).toLocaleString()}
                      </span>
                    </div>
                    <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                      {m.subject ? `${m.subject} — ` : ""}
                      {m.preview}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {cursor ? (
        <button
          type="button"
          className="lo-btn lo-btn-ghost"
          style={{ marginTop: 12 }}
          disabled={loading}
          onClick={() => load(cursor, true)}
        >
          Load older
        </button>
      ) : null}
    </div>
  );
}
