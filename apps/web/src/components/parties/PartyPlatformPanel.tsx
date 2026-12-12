"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { StanceEditor } from "@/components/ideology/StanceEditor";
import { OrientationSummary } from "@/components/ideology/OrientationSummary";
import { PlatformTable } from "@/components/ideology/PlatformTable";

type Row = { issueId: string; position: number; summary: string | null };

export function PartyPlatformPanel({
  partyId,
  canEdit,
}: {
  partyId: string;
  canEdit: boolean;
}) {
  const [platform, setPlatform] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/parties/${partyId}/platform`)
      .then((r) => r.json())
      .then((d: { platform?: Row[] }) => {
        setPlatform(d.platform ?? []);
        setReady(true);
      })
      .catch(() => {
        setPlatform([]);
        setReady(true);
      });
  }, [partyId]);

  const map = useMemo(() => {
    const out: Record<string, number> = {};
    for (const row of platform) out[row.issueId] = Number(row.position);
    return out;
  }, [platform]);

  const onSave = useCallback(
    async (next: Record<string, number>) => {
      setMsg(null);
      const res = await fetch(`/api/parties/${partyId}/platform`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ positions: next }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { ok: false as const, error: String(err.error ?? "Could not update the platform.") };
      }
      setPlatform(Object.entries(next).map(([issueId, position]) => ({ issueId, position, summary: null })));
      setMsg("Official platform updated.");
      return { ok: true as const };
    },
    [partyId],
  );

  if (!ready) return <p className="lo-muted">Loading platform…</p>;

  if (!canEdit) {
    return (
      <section className="lo-card">
        <h2 style={{ marginTop: 0 }}>Official party platform</h2>
        <p className="lo-muted">
          Live positions published by party leadership. Canonical templates are initialization defaults
          only.
        </p>
        <OrientationSummary positions={map} compact />
        <div style={{ marginTop: 14 }}>
          <PlatformTable positions={map} />
        </div>
      </section>
    );
  }

  return (
    <div>
      {msg ? <p className="lo-stance-msg">{msg}</p> : null}
      <StanceEditor
        initialPositions={map}
        onSave={onSave}
        title="Official party platform"
        description="Leadership revisions become the party’s public platform. Members may keep different personal positions."
      />
    </div>
  );
}
