"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ABSOLUTE_MAJORITY } from "@lorsain/content/thresholds";

type Target = { politicianId: string; portfolioId: string; label: string };

export function CensureForm({ enabled, targets }: { enabled: boolean; targets: Target[] }) {
  const router = useRouter();
  const [targetKey, setTargetKey] = useState(
    targets[0] ? `${targets[0].politicianId}:${targets[0].portfolioId}` : "",
  );
  const [rationale, setRationale] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <p className="lo-agenda-meta">
        Only sitting Assembly members may table individual ministerial censure.
      </p>
    );
  }
  if (targets.length === 0) {
    return <p className="lo-agenda-meta">No sitting ministers to censure.</p>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const [targetPoliticianId, portfolioId] = targetKey.split(":");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/censure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "table",
          targetPoliticianId,
          portfolioId,
          rationale,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to table censure");
      setRationale("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to table censure");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <label className="lo-field">
        Minister
        <select value={targetKey} onChange={(e) => setTargetKey(e.target.value)} required>
          {targets.map((t) => (
            <option key={`${t.politicianId}:${t.portfolioId}`} value={`${t.politicianId}:${t.portfolioId}`}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label className="lo-field">
        Rationale
        <textarea value={rationale} onChange={(e) => setRationale(e.target.value)} rows={3} />
      </label>
      <button type="submit" className="lo-btn lo-btn-primary" disabled={busy}>
        Table censure
      </button>
    </form>
  );
}

export function ResolveCensureForm({ motionId }: { motionId: string }) {
  const router = useRouter();
  const [yes, setYes] = useState(ABSOLUTE_MAJORITY);
  const [no, setNo] = useState(0);
  const [abstain, setAbstain] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/censure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resolve", motionId, yes, no, abstain }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to resolve");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to resolve");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <div className="lo-form-row">
        <label className="lo-field">
          Aye
          <input type="number" min={0} value={yes} onChange={(e) => setYes(Number(e.target.value))} />
        </label>
        <label className="lo-field">
          No
          <input type="number" min={0} value={no} onChange={(e) => setNo(Number(e.target.value))} />
        </label>
      </div>
      <label className="lo-field">
        Abstain
        <input
          type="number"
          min={0}
          value={abstain}
          onChange={(e) => setAbstain(Number(e.target.value))}
        />
      </label>
      <button type="submit" className="lo-btn lo-btn-ghost" disabled={busy}>
        Record division
      </button>
    </form>
  );
}
