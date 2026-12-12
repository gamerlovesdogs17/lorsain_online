"use client";

import { useCallback, useEffect, useState } from "react";
import { ReportButton } from "@/components/moderation/ReportButton";

type Msg = {
  id: string;
  senderPoliticianId: string;
  senderName: string;
  body: string;
  channel: string;
  sentAt: string;
  removedAt: string | null;
};

export function ThreadView({ threadId }: { threadId: string }) {
  const [title, setTitle] = useState("Thread");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [body, setBody] = useState("");
  const [channel, setChannel] = useState<"ic" | "ooc">("ic");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/threads/${threadId}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Unable to load thread");
      return;
    }
    const data = await res.json();
    setTitle(data.thread?.title ?? "Thread");
    setMessages(data.messages ?? data.thread?.messages ?? []);
  }, [threadId]);

  useEffect(() => {
    load().catch(() => null);
  }, [load]);

  async function send() {
    setError(null);
    const res = await fetch(`/api/threads/${threadId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "message", body, channel }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Send failed");
      return;
    }
    setBody("");
    await load();
  }

  async function leave() {
    await fetch(`/api/threads/${threadId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "leave" }),
    });
    window.location.href = "/messages/threads";
  }

  return (
    <div className="lo-card">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: "1.05rem", margin: 0 }}>{title}</h2>
        <button type="button" className="lo-btn lo-btn-ghost" onClick={leave}>
          Leave thread
        </button>
      </div>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="lo-thread-feed">
        {messages.map((m) => (
          <li key={m.id}>
            <div className="lo-thread-meta">
              <strong>{m.senderName}</strong> · {m.channel.toUpperCase()} ·{" "}
              {new Date(m.sentAt).toLocaleString()}
              <ReportButton targetType="thread_message" targetContentId={m.id} label="Report" />
            </div>
            <p className="lo-thread-body">{m.body}</p>
          </li>
        ))}
      </ul>
      <div className="lo-thread-compose">
        <label className="lo-field">
          <span>Channel</span>
          <select
            className="lo-input"
            value={channel}
            onChange={(e) => setChannel(e.target.value as "ic" | "ooc")}
          >
            <option value="ic">IC</option>
            <option value="ooc">OOC</option>
          </select>
        </label>
        <label className="lo-field">
          <span>Message</span>
          <textarea className="lo-input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <button type="button" className="lo-btn lo-btn-primary" disabled={!body.trim()} onClick={send}>
          Send
        </button>
      </div>
    </div>
  );
}
