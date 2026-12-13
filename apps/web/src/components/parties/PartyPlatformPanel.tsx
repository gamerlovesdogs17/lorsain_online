"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { StanceEditor } from "@/components/ideology/StanceEditor";
import { OrientationSummary } from "@/components/ideology/OrientationSummary";
import { PlatformTable } from "@/components/ideology/PlatformTable";
import { OrientationMeters } from "@/components/viz/OrientationMeters";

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
    async (next: Record<string, number | null>) => {
      setMsg(null);
      // Party platforms currently require a numeric position per issue; skip clears.
      const positions: Record<string, number> = {};
      for (const [issueId, v] of Object.entries(next)) {
        if (v == null || !Number.isFinite(v)) continue;
        positions[issueId] = v;
      }
      const res = await fetch(`/api/parties/${partyId}/platform`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ positions }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { ok: false as const, error: String(err.error ?? "Could not update the platform.") };
      }
      setPlatform((prev) => {
        const byId = new Map(prev.map((r) => [r.issueId, r]));
        for (const [issueId, position] of Object.entries(positions)) {
          byId.set(issueId, { issueId, position, summary: byId.get(issueId)?.summary ?? null });
        }
        return Array.from(byId.values());
      });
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
        <OrientationMeters positions={map} />
        <div style={{ marginTop: 14 }}>
          <OrientationSummary positions={map} compact />
        </div>
        <div style={{ marginTop: 14 }}>
          <PlatformTable positions={map} />
        </div>
        <p style={{ marginTop: 12, fontSize: "0.85rem" }}>
          <a href="/politics/compare">Compare with another party</a>
        </p>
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
