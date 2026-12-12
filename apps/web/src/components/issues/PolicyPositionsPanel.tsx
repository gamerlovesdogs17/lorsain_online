"use client";

import { useEffect, useState } from "react";
import { CANON_ISSUES } from "@lorsain/content/issues";

type Position = { issueId: string; position: number };

export function PolicyPositionsPanel() {
  const [positions, setPositions] = useState<Position[]>([]);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/politicians/me/positions")
      .then(async (r) => {
        if (!r.ok) {
          setReady(false);
          return;
        }
        const data = (await r.json()) as { positions?: Position[] };
        setPositions(data.positions ?? []);
        setReady(true);
      })
      .catch(() => setReady(false));
  }, []);

  if (!ready) return null;

  async function save(issueId: string, position: number) {
    setMessage(null);
    const res = await fetch("/api/politicians/me/positions", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ issueId, position }),
    });
    if (!res.ok) {
      setMessage("Could not save that position.");
      return;
    }
    const data = (await res.json()) as { position: number };
    setPositions((prev) => {
      const rest = prev.filter((p) => p.issueId !== issueId);
      return [...rest, { issueId, position: data.position }];
    });
    setMessage("Position saved.");
  }

  return (
    <section className="lo-card">
      <h2>Your positions</h2>
      <p className="lo-muted">
        Set public stances for your politician. Sharp reverses can cost credibility with colleagues
        and voters over time.
      </p>
      {message ? <p className="lo-muted">{message}</p> : null}
      <ul className="lo-stack">
        {CANON_ISSUES.map((issue) => {
          const current = positions.find((p) => p.issueId === issue.id)?.position ?? 0;
          return (
            <li key={issue.id}>
              <strong>{issue.name}</strong>
              <div className="lo-muted">
                {issue.low} / {issue.high}
              </div>
              <label>
                Stance{" "}
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.1}
                  defaultValue={current}
                  onMouseUp={(e) => save(issue.id, Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => save(issue.id, Number((e.target as HTMLInputElement).value))}
                />
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
