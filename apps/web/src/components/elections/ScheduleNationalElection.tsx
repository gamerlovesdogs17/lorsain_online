"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ScheduleNationalElection() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [lastCycle, setLastCycle] = useState<string | null>(null);

  async function schedule() {
    setPending(true);
    setError(null);
    const res = await fetch("/api/elections/national-assembly", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await res.json().catch(() => ({}));
    setPending(false);
    if (!res.ok) {
      setError(data.error ?? "Failed to schedule national election");
      return;
    }
    setLastCycle(data.cycleId ?? null);
    router.refresh();
  }

  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <button type="button" className="lo-btn lo-btn-primary" disabled={pending} onClick={schedule}>
        Schedule national Assembly cycle
      </button>
      {lastCycle ? (
        <span style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Opened {lastCycle}
        </span>
      ) : null}
      {error ? (
        <span className="lo-form-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
