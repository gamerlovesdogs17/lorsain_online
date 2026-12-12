"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type PortfolioOpt = { id: string; name: string; filled?: boolean };
type PersonOpt = { id: string; fullName: string };
type LiveOpt = { portfolioId: string; portfolioName: string; politicianName: string };

export function AppointMinisterForm({
  portfolios,
  people,
}: {
  portfolios: PortfolioOpt[];
  people: PersonOpt[];
}) {
  const router = useRouter();
  const [portfolioId, setPortfolioId] = useState(portfolios[0]?.id ?? "");
  const [appointeeId, setAppointeeId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/appoint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portfolioId, appointeeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Appointment failed");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Appointment failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <label className="lo-field">
        Portfolio
        <select value={portfolioId} onChange={(e) => setPortfolioId(e.target.value)} required>
          {portfolios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.filled ? " · occupied" : " · vacant"}
            </option>
          ))}
        </select>
      </label>
      <label className="lo-field">
        Appointee
        <select value={appointeeId} onChange={(e) => setAppointeeId(e.target.value)} required>
          <option value="">Select a politician</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="lo-btn lo-btn-primary" disabled={busy || !appointeeId}>
        Appoint minister
      </button>
    </form>
  );
}

export function DismissMinisterForm({ live }: { live: LiveOpt[] }) {
  const router = useRouter();
  const [portfolioId, setPortfolioId] = useState(live[0]?.portfolioId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (live.length === 0) {
    return <p className="lo-agenda-meta">No sitting ministers to dismiss.</p>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/executive/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portfolioId, reason: "dismissal" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Dismissal failed");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dismissal failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lo-form">
      {error ? <p className="lo-form-error">{error}</p> : null}
      <label className="lo-field">
        Sitting minister
        <select value={portfolioId} onChange={(e) => setPortfolioId(e.target.value)} required>
          {live.map((p) => (
            <option key={p.portfolioId} value={p.portfolioId}>
              {p.portfolioName}  -  {p.politicianName}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="lo-btn lo-btn-ghost" disabled={busy}>
        Dismiss
      </button>
    </form>
  );
}
