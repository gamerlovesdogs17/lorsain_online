"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PoliticianPicker, type PickedPolitician } from "@/components/politicians/PoliticianPicker";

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
  const [picked, setPicked] = useState<PickedPolitician[]>([]);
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
    const res = await fetch("/api/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        participantPoliticianIds: picked.map((p) => p.id),
        kind: "group",
      }),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Could not create thread");
      return;
    }
    setTitle("");
    setPicked([]);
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
              <Link href={`/messages/threads/${t.id}`}>{t.title}</Link> · {t.kind}
              {t.closedAt ? " · closed" : ""}
            </li>
          ))}
        </ul>
      )}

      <h2 style={{ fontSize: "1rem", margin: "1.25rem 0 8px" }}>Start a group conversation</h2>
      <label className="lo-field">
        <span>Title</span>
        <input className="lo-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </label>
      <PoliticianPicker selected={picked} onChange={setPicked} />
      <button
        type="button"
        className="lo-btn lo-btn-primary"
        disabled={pending || !title.trim() || picked.length === 0}
        onClick={create}
      >
        Create conversation
      </button>
      {error ? (
        <p className="lo-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
