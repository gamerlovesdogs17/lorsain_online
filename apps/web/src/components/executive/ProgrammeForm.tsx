"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ProgrammeForm({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <p className="lo-agenda-meta">
        Only the sitting President or a minister may add items to the government programme.
      </p>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/programme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, notes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to add item");
      setTitle("");
      setNotes("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add item");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <label className="lo-field">
        Commitment
        <input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </label>
      <label className="lo-field">
        Note
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
      </label>
      <button type="submit" className="lo-btn lo-btn-primary" disabled={busy || !title.trim()}>
        Add to programme
      </button>
    </form>
  );
}
