"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type PartyOpt = { id: string; shortName: string; name: string };

export function CoalitionForm({
  enabled,
  parties,
}: {
  enabled: boolean;
  parties: PartyOpt[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [partyIds, setPartyIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <p className="lo-agenda-meta">
        Sitting Assembly members and the President may propose legislative cooperation agreements.
      </p>
    );
  }

  function toggle(id: string) {
    setPartyIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/coalition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "propose", title, body, partyIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Proposal failed");
      setTitle("");
      setBody("");
      setPartyIds([]);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Proposal failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <label className="lo-field">
        Title
        <input value={title} onChange={(e) => setTitle(e.target.value)} required />
      </label>
      <label className="lo-field">
        Terms
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          placeholder="Legislative cooperation  -  not investiture of the executive."
        />
      </label>
      <fieldset className="lo-field" style={{ border: 0, padding: 0 }}>
        <legend>Parliamentary groups</legend>
        {parties.map((p) => (
          <label key={p.id} style={{ display: "flex", gap: 8, fontWeight: 400, marginTop: 6 }}>
            <input
              type="checkbox"
              checked={partyIds.includes(p.id)}
              onChange={() => toggle(p.id)}
            />
            {p.shortName}  -  {p.name}
          </label>
        ))}
      </fieldset>
      <button
        type="submit"
        className="lo-btn lo-btn-primary"
        disabled={busy || !title.trim() || partyIds.length === 0}
      >
        Propose agreement
      </button>
    </form>
  );
}

export function RatifyCoalitionButton({ agreementId }: { agreementId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/coalition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ratify", agreementId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ratification failed");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ratification failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {error ? <p className="lo-form-error">{error}</p> : null}
      <button type="button" className="lo-btn lo-btn-ghost" onClick={run} disabled={busy}>
        Ratify
      </button>
    </div>
  );
}
