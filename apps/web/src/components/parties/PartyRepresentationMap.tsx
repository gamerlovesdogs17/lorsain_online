"use client";

import { useMemo, useState } from "react";
import { constituencyDisplayName } from "@lorsain/content/geographic-names";
import { ElectoralMap } from "@/components/maps/ElectoralMap";

type Props = {
  partyName: string;
  partyColor: string;
  /** Seat counts by constituency id for this party only. */
  seatsByConstituency: Record<string, number>;
  totalSeats: number;
};

function shade(hex: string, seats: number, maxSeats: number): string {
  const t = Math.min(1, Math.max(0.28, seats / Math.max(1, maxSeats)));
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const n = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return hex;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${0.35 + t * 0.55})`;
}

export function PartyRepresentationMap({
  partyName,
  partyColor,
  seatsByConstituency,
  totalSeats,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const maxSeats = useMemo(
    () => Math.max(1, ...Object.values(seatsByConstituency), 1),
    [seatsByConstituency],
  );
  const fillById = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [id, seats] of Object.entries(seatsByConstituency)) {
      if (seats > 0) out[id] = shade(partyColor, seats, maxSeats);
    }
    return out;
  }, [seatsByConstituency, partyColor, maxSeats]);

  const selectedSeats = selectedId ? seatsByConstituency[selectedId] ?? 0 : 0;

  return (
    <div>
      <ElectoralMap
        initialMode="constituencies"
        lockMode="constituencies"
        selectedId={selectedId}
        fillById={fillById}
        legend={`Assembly seats held by ${partyName} (current chamber). Darker fill = more seats in that constituency. Total: ${totalSeats}. Not vote share or polling.`}
        onSelect={(id) => setSelectedId(id)}
      />
      {selectedId ? (
        <p className="lo-muted" style={{ marginTop: 8 }}>
          <strong>{constituencyDisplayName(selectedId)}</strong>
          {selectedSeats > 0
            ? ` — ${selectedSeats} seat${selectedSeats === 1 ? "" : "s"} held by ${partyName}`
            : ` — ${partyName} holds no Assembly seats here`}
        </p>
      ) : null}
    </div>
  );
}
