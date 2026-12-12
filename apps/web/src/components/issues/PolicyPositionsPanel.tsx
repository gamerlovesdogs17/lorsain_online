"use client";

import { useCallback, useEffect, useState } from "react";
import { StanceEditor } from "@/components/ideology/StanceEditor";

type Position = { issueId: string; position: number };

export function PolicyPositionsPanel() {
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [partyPreset, setPartyPreset] = useState<Record<string, number> | null>(null);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [penaltyEnabled, setPenaltyEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/politicians/me/positions");
        if (!res.ok) {
          if (!cancelled) setBlocked(true);
          return;
        }
        const data = (await res.json()) as { positions?: Position[] };
        const map: Record<string, number> = {};
        for (const p of data.positions ?? []) map[p.issueId] = p.position;
        if (!cancelled) {
          setPositions(map);
          setReady(true);
        }

        const me = await fetch("/api/auth/me").then((r) => r.json()).catch(() => null);
        const partyId = me?.shellPlayer?.partyId as string | undefined;
        if (partyId) {
          const plat = await fetch(`/api/parties/${partyId}/platform`).then((r) => r.json());
          const preset: Record<string, number> = {};
          for (const row of plat.platform ?? []) {
            preset[row.issueId] = Number(row.position);
          }
          if (!cancelled) setPartyPreset(Object.keys(preset).length ? preset : null);
        }

        // World UX flags (public read via world state if exposed; else default false)
        const world = await fetch("/api/world/ux-flags")
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (!cancelled && world?.personalIdeologyChangePenaltyEnabled === true) {
          setPenaltyEnabled(true);
        }
      } catch {
        if (!cancelled) setBlocked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onSave = useCallback(async (next: Record<string, number | null>) => {
    const res = await fetch("/api/politicians/me/positions", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ positions: next }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return { ok: false as const, error: String(err.error ?? "Save failed") };
    }
    setPositions((prev) => {
      const merged = { ...prev };
      for (const [id, v] of Object.entries(next)) {
        if (v == null) delete merged[id];
        else merged[id] = v;
      }
      return merged;
    });
    return { ok: true as const };
  }, []);

  if (blocked) {
    return (
      <p className="lo-muted">
        Sign in with a politician to set personal political positions.
      </p>
    );
  }
  if (!ready) return <p className="lo-muted">Loading positions…</p>;

  return (
    <StanceEditor
      initialPositions={positions}
      onSave={onSave}
      partyPreset={partyPreset}
      personalChangePenaltyEnabled={penaltyEnabled}
      title="Your political positions"
      description="These are your personal public positions. They may differ from your party’s official platform. Missing issues stay unset until you choose them. Only positions you change are saved."
    />
  );
}
