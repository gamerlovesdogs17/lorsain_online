"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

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

/** Cast a personal ballot on an open institutional censure vote  -  no invented tallies. */
export function CensureBallotForm({
  voteId,
  enabled,
}: {
  voteId: string;
  enabled: boolean;
}) {
  const router = useRouter();
  const [ballot, setBallot] = useState<"yes" | "no" | "abstain">("yes");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <p className="lo-agenda-meta">Only sitting Assembly members may vote on censure.</p>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/censure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ballot", voteId, ballot }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to cast ballot");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to cast ballot");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <p className="lo-agenda-meta">
        Tallies are counted from ballots after the vote window closes. Officers cannot invent results.
      </p>
      <label className="lo-field">
        Your vote
        <select value={ballot} onChange={(e) => setBallot(e.target.value as typeof ballot)}>
          <option value="yes">Aye  -  censure</option>
          <option value="no">No</option>
          <option value="abstain">Abstain</option>
        </select>
      </label>
      <button type="submit" className="lo-btn lo-btn-primary" disabled={busy}>
        Cast ballot
      </button>
    </form>
  );
}

/** @deprecated Manual division recording removed  -  use CensureBallotForm. */
export function ResolveCensureForm({ motionId: _motionId }: { motionId: string }) {
  return (
    <p className="lo-agenda-meta">
      Manual division tallies are forbidden. Members cast ballots; the simulation resolves the vote
      when the window closes.
    </p>
  );
}
