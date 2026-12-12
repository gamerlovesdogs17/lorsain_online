"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/shell/GameShell";
import { ReportButton } from "@/components/moderation/ReportButton";

type ThreadMsg = {
  id: string;
  body: string;
  channel: string;
  sentAt: string;
  senderId: string;
  subject: string | null;
};

export default function MessageThreadPage() {
  const params = useParams();
  const id = String(params.id ?? "");
  const [thread, setThread] = useState<ThreadMsg[]>([]);
  const [otherId, setOtherId] = useState<string | null>(null);
  const [meId, setMeId] = useState<string | null>(null);
  const [channel, setChannel] = useState("ic");
  const [title, setTitle] = useState("Conversation");
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/messages/${id}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed");
      return;
    }
    setThread(data.thread ?? []);
    setOtherId(data.otherPoliticianId ?? null);
    setMeId(data.meId ?? null);
    setChannel(data.message?.channel ?? "ic");
    setTitle(`${data.message?.senderName} ↔ ${data.message?.recipientName}`);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendReply() {
    if (!otherId || !reply.trim()) return;
    setPending(true);
    setError(null);
    const res = await fetch("/api/messages/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipientPoliticianId: otherId,
        body: reply,
        channel,
        subject: "Re: conversation",
      }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Reply failed");
      return;
    }
    setReply("");
    await load();
  }

  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Communications</p>
        <h1>Conversation</h1>
        <p className="lo-page-sub">
          {title} · {channel.toUpperCase()}
        </p>
      </div>

      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          {thread.map((m) => (
            <li
              key={m.id}
              style={{
                borderBottom: "1px solid var(--color-border-fine)",
                paddingBottom: 8,
                textAlign: m.senderId === meId ? "right" : "left",
              }}
            >
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                {m.channel.toUpperCase()} · {new Date(m.sentAt).toLocaleString()}
              </div>
              <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>{m.body}</p>
              <div style={{ marginTop: 6, display: "flex", justifyContent: m.senderId === meId ? "flex-end" : "flex-start" }}>
                <ReportButton
                  targetType="message"
                  targetContentId={m.id}
                  targetPoliticianId={m.senderId}
                  label="Report"
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="lo-card" style={{ maxWidth: 560 }}>
        <label className="lo-field">
          <span>Reply</span>
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={4} maxLength={4000} />
        </label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={sendReply}>
            {pending ? "Sending…" : "Send reply"}
          </button>
          {otherId ? (
            <button
              type="button"
              className="lo-btn lo-btn-ghost"
              onClick={async () => {
                await fetch("/api/commands/block-politician", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ politicianId: otherId, action: "block" }),
                });
              }}
            >
              Block
            </button>
          ) : null}
        </div>
      </div>

      <p style={{ marginTop: 16 }}>
        <Link href="/messages" className="lo-btn lo-btn-ghost">
          ← Inbox
        </Link>
      </p>
    </GameShell>
  );
}
