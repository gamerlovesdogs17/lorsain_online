"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { StanceEditor } from "@/components/ideology/StanceEditor";
import { OrientationSummary } from "@/components/ideology/OrientationSummary";
import { PlatformTable } from "@/components/ideology/PlatformTable";

type Row = { issueId: string; position: number; summary: string | null };

export function CaucusPlatformPanel({
  factionId,
  factionName,
  canEdit,
  partyPlatform,
}: {
  factionId: string;
  factionName: string;
  canEdit: boolean;
  partyPlatform?: Record<string, number> | null;
}) {
  const [platform, setPlatform] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/factions/${factionId}/platform`)
      .then(async (r) => {
        if (!r.ok) return { platform: [] as Row[] };
        return (await r.json()) as { platform?: Row[] };
      })
      .then((d) => {
        if (cancelled) return;
        setPlatform(d.platform ?? []);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setPlatform([]);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [factionId]);

  const map = useMemo(() => {
    const out: Record<string, number> = {};
    for (const row of platform) out[row.issueId] = Number(row.position);
    return out;
  }, [platform]);

  const onSave = useCallback(
    async (next: Record<string, number | null>) => {
      setMsg(null);
      const positions: Record<string, number> = {};
      for (const [issueId, v] of Object.entries(next)) {
        if (v == null || !Number.isFinite(v)) continue;
        positions[issueId] = v;
      }
      const res = await fetch(`/api/factions/${factionId}/platform`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ positions }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { ok: false as const, error: String(err.error ?? "Could not update caucus platform.") };
      }
      setPlatform((prev) => {
        const byId = new Map(prev.map((r) => [r.issueId, r]));
        for (const [issueId, position] of Object.entries(positions)) {
          byId.set(issueId, { issueId, position, summary: byId.get(issueId)?.summary ?? null });
        }
        return Array.from(byId.values());
      });
      setMsg("Caucus platform updated — soft-biases affiliated NPC legislators on matching issues.");
      return { ok: true as const };
    },
    [factionId],
  );

  if (!ready) return <p className="lo-muted">Loading caucus platform…</p>;

  if (Object.keys(map).length === 0 && !canEdit) {
    return (
      <p className="lo-muted" style={{ marginTop: 8 }}>
        No official caucus platform published yet for {factionName}.
      </p>
    );
  }

  return (
    <section className="lo-caucus-platform" style={{ marginTop: 12 }}>
      <h3 style={{ fontSize: "1rem", marginBottom: 4 }}>{factionName} — official caucus positions</h3>
      <p className="lo-muted" style={{ marginTop: 0 }}>
        Distinct from the parent party platform and from any derived member average. Informational
        only in Phase 6.1.
      </p>
      {msg ? <p className="lo-stance-msg">{msg}</p> : null}
      <OrientationSummary positions={map} compact />
      {partyPlatform && Object.keys(partyPlatform).length > 0 ? (
        <details style={{ marginTop: 8 }}>
          <summary className="lo-muted">Compare with parent party platform</summary>
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
            <div>
              <strong style={{ fontSize: "0.85rem" }}>Caucus</strong>
              <PlatformTable positions={map} />
            </div>
            <div>
              <strong style={{ fontSize: "0.85rem" }}>Party</strong>
              <PlatformTable positions={partyPlatform} />
            </div>
          </div>
        </details>
      ) : (
        <div style={{ marginTop: 8 }}>
          <PlatformTable positions={map} />
        </div>
      )}
      {canEdit ? (
        <div style={{ marginTop: 12 }}>
          <StanceEditor
            initialPositions={map}
            onSave={onSave}
            partyPreset={partyPlatform ?? null}
            title={`Edit ${factionName} platform`}
            description="Authorized leadership may publish official caucus positions. These do not feed electorate simulation."
          />
        </div>
      ) : null}
    </section>
  );
}
