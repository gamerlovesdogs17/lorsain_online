"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { GameShell } from "@/components/shell/GameShell";
import { ReportButton } from "@/components/moderation/ReportButton";

type ThreadRow = {
  id: string;
  kind: string;
  title: string;
  createdAt: string;
  closedAt: string | null;
};

type ThreadMessage = {
  id: string;
  senderPoliticianId: string;
  senderName: string;
  body: string;
  channel: string;
  sentAt: string;
};

export default function GroupThreadsPage() {
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [title, setTitle] = useState("");
  const [participantIds, setParticipantIds] = useState("");
  const [reply, setReply] = useState("");
  const [channel, setChannel] = useState<"ic" | "ooc">("ic");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const loadThreads = useCallback(async () => {
    const res = await fetch("/api/threads");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed to load threads");
      return;
    }
    setThreads(data.threads ?? []);
    setError(null);
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  async function openThread(id: string) {
    setSelectedId(id);
    setInfo(null);
    const res = await fetch(`/api/threads/${id}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Failed to open thread");
      return;
    }
    setMessages(data.messages ?? []);
  }

  async function createThread() {
    setPending(true);
    setError(null);
    setInfo(null);
    const ids = participantIds
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch("/api/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "group",
        title,
        participantPoliticianIds: ids,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Create failed");
      return;
    }
    setTitle("");
    setParticipantIds("");
    setInfo("Thread created.");
    await loadThreads();
    if (data.threadId) await openThread(data.threadId);
  }

  async function sendReply() {
    if (!selectedId || !reply.trim()) return;
    setPending(true);
    setError(null);
    const res = await fetch(`/api/threads/${selectedId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "message", body: reply, channel }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Send failed");
      return;
    }
    setReply("");
    await openThread(selectedId);
  }

  async function leaveSelected() {
    if (!selectedId) return;
    setPending(true);
    const res = await fetch(`/api/threads/${selectedId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "leave" }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Leave failed");
      return;
    }
    setSelectedId(null);
    setMessages([]);
    await loadThreads();
  }

  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Communications</p>
        <h1>Group threads</h1>
        <p className="lo-page-sub">
          Party, coalition, and ad-hoc group conversations. Max 20 participants. No file attachments.
        </p>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <Link href="/messages" className="lo-btn lo-btn-ghost">
          ← Private messages
        </Link>
        <Link href="/settings" className="lo-btn lo-btn-ghost">
          Settings
        </Link>
      </div>

      {error ? <p className="lo-form-error">{error}</p> : null}
      {info ? <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }}>{info}</p> : null}

      <div className="lo-form-row" style={{ alignItems: "start", marginTop: 12 }}>
        <section className="lo-card">
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Your threads</h2>
          {threads.length === 0 ? (
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }}>No open group threads.</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {threads.map((t) => (
                <li key={t.id} style={{ borderBottom: "1px solid var(--color-border-fine)", padding: "8px 0" }}>
                  <button
                    type="button"
                    className="lo-btn lo-btn-ghost"
                    style={{ padding: "4px 0", border: "none" }}
                    onClick={() => void openThread(t.id)}
                  >
                    <span style={{ fontWeight: 600 }}>{t.title}</span>
                    <span style={{ color: "var(--color-text-muted)", marginLeft: 8, fontSize: "0.78rem" }}>
                      {t.kind}
                      {t.closedAt ? " · closed" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h2 style={{ fontSize: "1.05rem", marginTop: 24 }}>Create group</h2>
          <div className="lo-form">
            <label className="lo-field">
              <span>Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            </label>
            <label className="lo-field">
              <span>Participant politician IDs</span>
              <textarea
                rows={2}
                value={participantIds}
                onChange={(e) => setParticipantIds(e.target.value)}
                placeholder="uuid, uuid…"
              />
              <span className="lo-field-hint">Comma or space separated. You are included automatically. Max 20 total.</span>
            </label>
            <button type="button" className="lo-btn lo-btn-primary" disabled={pending || !title.trim()} onClick={createThread}>
              {pending ? "Creating…" : "Create thread"}
            </button>
          </div>
        </section>

        <section className="lo-card">
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>
            {selectedId ? "Conversation" : "Select a thread"}
          </h2>
          {!selectedId ? (
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem" }}>
              Open a thread from the list to read and reply.
            </p>
          ) : (
            <>
              <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                <button type="button" className="lo-btn lo-btn-ghost" disabled={pending} onClick={leaveSelected}>
                  Leave thread
                </button>
              </div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 360, overflowY: "auto" }}>
                {messages.map((m) => (
                  <li key={m.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--color-border-fine)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "0.85rem" }}>{m.senderName}</strong>
                      <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>
                        {m.channel.toUpperCase()} · {new Date(m.sentAt).toLocaleString()}
                      </span>
                    </div>
                    <p style={{ margin: "6px 0", fontSize: "0.9rem", whiteSpace: "pre-wrap" }}>{m.body}</p>
                    <ReportButton
                      targetType="thread_message"
                      targetContentId={m.id}
                      targetPoliticianId={m.senderPoliticianId}
                      label="Report message"
                    />
                  </li>
                ))}
              </ul>
              <div className="lo-form" style={{ marginTop: 16 }}>
                <label className="lo-field">
                  <span>Channel</span>
                  <select value={channel} onChange={(e) => setChannel(e.target.value as "ic" | "ooc")}>
                    <option value="ic">In-character</option>
                    <option value="ooc">Out-of-character</option>
                  </select>
                </label>
                <label className="lo-field">
                  <span>Reply</span>
                  <textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={4000} />
                </label>
                <button type="button" className="lo-btn lo-btn-primary" disabled={pending || !reply.trim()} onClick={sendReply}>
                  {pending ? "Sending…" : "Send"}
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </GameShell>
  );
}
