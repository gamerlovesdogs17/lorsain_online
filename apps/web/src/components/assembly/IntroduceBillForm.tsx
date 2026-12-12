"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { POLICY_LEVERS } from "@lorsain/db/schema";

export function IntroduceBillForm({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [lever, setLever] = useState<string>(POLICY_LEVERS[0]!);
  const [delta, setDelta] = useState(0.1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <p className="lo-agenda-meta">
        Only sitting Assembly members may introduce legislation. Win a seat or hold office first.
      </p>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/assembly/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          summary,
          body,
          provisions: [{ lever, delta }],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      router.push(`/assembly/bills/${data.bill.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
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
        Purpose
        <input value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      <label className="lo-field">
        Legislative text (narrative  -  not mechanical)
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} />
      </label>
      <div className="lo-form-row">
        <label className="lo-field">
          Policy lever
          <select value={lever} onChange={(e) => setLever(e.target.value)}>
            {POLICY_LEVERS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="lo-field">
          Delta (−1…1)
          <input
            type="number"
            step="0.05"
            min={-1}
            max={1}
            value={delta}
            onChange={(e) => setDelta(Number(e.target.value))}
          />
        </label>
      </div>
      <button type="submit" className="lo-btn lo-btn-primary" disabled={busy || !title.trim()}>
        Introduce bill
      </button>
    </form>
  );
}
