"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DirectiveForm({
  portfolioId,
  levers,
  enabled,
}: {
  portfolioId: string;
  levers: string[];
  enabled: boolean;
}) {
  const router = useRouter();
  const [lever, setLever] = useState(levers[0] ?? "");
  const [delta, setDelta] = useState(1);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <p className="lo-agenda-meta">Only the sitting minister for this portfolio may issue directives.</p>
    );
  }
  if (levers.length === 0) {
    return <p className="lo-agenda-meta">No policy levers are attached to this portfolio.</p>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/directive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portfolioId, lever, delta, title, note: note || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Directive failed");
      setTitle("");
      setNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Directive failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <label className="lo-field">
        Lever
        <select value={lever} onChange={(e) => setLever(e.target.value)} required>
          {levers.map((l) => (
            <option key={l} value={l}>
              {l.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </label>
      <label className="lo-field">
        Adjustment (−3…+3, not zero)
        <input
          type="number"
          min={-3}
          max={3}
          value={delta}
          onChange={(e) => setDelta(Number(e.target.value))}
          required
        />
      </label>
      <label className="lo-field">
        Directive title
        <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
      </label>
      <label className="lo-field">
        Note
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </label>
      <button type="submit" className="lo-btn lo-btn-primary" disabled={busy || delta === 0}>
        Issue directive
      </button>
    </form>
  );
}
