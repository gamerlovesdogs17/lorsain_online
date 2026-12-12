"use client";

import { useEffect, useState } from "react";
import { CANON_ISSUES } from "@lorsain/content/issues";

type Row = { issueId: string; position: number; summary: string | null };

export function PartyPlatformPanel({
  partyId,
  canEdit,
}: {
  partyId: string;
  canEdit: boolean;
}) {
  const [platform, setPlatform] = useState<Row[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/parties/${partyId}/platform`)
      .then((r) => r.json())
      .then((d: { platform?: Row[] }) => setPlatform(d.platform ?? []))
      .catch(() => setPlatform([]));
  }, [partyId]);

  async function save(issueId: string, position: number) {
    setMsg(null);
    const res = await fetch(`/api/parties/${partyId}/platform`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ issueId, position }),
    });
    if (!res.ok) {
      setMsg("Could not update the platform.");
      return;
    }
    const data = (await res.json()) as { position: number };
    setPlatform((prev) => {
      const rest = prev.filter((p) => p.issueId !== issueId);
      return [...rest, { issueId, position: data.position, summary: null }];
    });
    setMsg("Platform updated.");
  }

  return (
    <section className="lo-card">
      <h2>Party platform</h2>
      <p className="lo-muted">
        Official positions on the national issue catalogue. Leadership may revise them; members and
        voters notice large shifts.
      </p>
      {msg ? <p className="lo-muted">{msg}</p> : null}
      <ul className="lo-stack">
        {CANON_ISSUES.map((issue) => {
          const row = platform.find((p) => p.issueId === issue.id);
          const pos = row?.position ?? 0;
          return (
            <li key={issue.id}>
              <strong>{issue.name}</strong>
              <div className="lo-muted">
                {issue.low} / {issue.high}
                {!canEdit ? ` · stance ${pos.toFixed(1)}` : ""}
              </div>
              {canEdit ? (
                <label>
                  Stance{" "}
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.1}
                    defaultValue={pos}
                    onMouseUp={(e) => save(issue.id, Number((e.target as HTMLInputElement).value))}
                    onTouchEnd={(e) => save(issue.id, Number((e.target as HTMLInputElement).value))}
                  />
                </label>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
