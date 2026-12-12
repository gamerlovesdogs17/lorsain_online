"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Thread = {
  id: string;
  kind: string;
  title: string;
  createdAt: string;
  closedAt: string | null;
};

export function ThreadsClient() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [title, setTitle] = useState("");
  const [participants, setParticipants] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/threads");
    if (!res.ok) return;
    const data = await res.json();
    setThreads(data.threads ?? []);
  }, []);

  useEffect(() => {
    load().catch(() => null);
  }, [load]);

  async function create() {
    setPending(true);
    setError(null);
    const ids = participants
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch("/api/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, participantPoliticianIds: ids, kind: "group" }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Could not create thread");
      return;
    }
    setTitle("");
    setParticipants("");
    await load();
  }

  return (
    <div className="lo-card">
      <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Your threads</h2>
      {threads.length === 0 ? (
        <p style={{ color: "var(--color-text-muted)", marginTop: 0 }}>No group threads yet.</p>
      ) : (
        <ul style={{ paddingLeft: 18 }}>
          {threads.map((t) => (
            <li key={t.id} style={{ marginBottom: 6 }}>
              <Link href={`/messages/threads/${t.id}`}>
                {t.title}
              </Link>{" "}
              · {t.kind}
              {t.closedAt ? " · closed" : ""}
            </li>
          ))}
        </ul>
      )}

      <h2 style={{ fontSize: "1rem", margin: "1.25rem 0 8px" }}>Start a group thread</h2>
      <label className="lo-field">
        <span>Title</span>
        <input className="lo-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </label>
      <label className="lo-field">
        <span>Participant politician IDs (comma-separated UUIDs)</span>
        <input
          className="lo-input"
          value={participants}
          onChange={(e) => setParticipants(e.target.value)}
          placeholder="uuid, uuid"
        />
      </label>
      <button type="button" className="lo-btn lo-btn-primary" disabled={pending || !title.trim()} onClick={create}>
        Create thread
      </button>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
