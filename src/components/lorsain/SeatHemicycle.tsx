"use client";

import { useMemo, useState } from "react";
import { assignHemicycleSeats, hemicycleChartGeometry } from "@/lib/charts/seatingLayouts";

export type HemicycleParty = {
  id: string;
  label: string;
  color: string;
  seats: number;
  /** Left-to-right ideological order; lower values sit further left. */
  order?: number;
};

const VACANT_ID = "vacant";
const VACANT_COLOR = "var(--lr-vacant, #c9c7bf)";

export function SeatHemicycle({
  parties,
  totalSeats = 420,
  height = 340,
  label = "National Assembly hemicycle",
}: {
  parties: HemicycleParty[];
  totalSeats?: number;
  height?: number;
  label?: string;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const active = hovered ?? pinned;
  const safeTotal = Math.max(0, Math.floor(totalSeats));
  const ordered = useMemo(
    () =>
      parties
        .map((party, index) => ({ party, index }))
        .sort(
          (a, b) =>
            (a.party.order ?? Number.MAX_SAFE_INTEGER) -
              (b.party.order ?? Number.MAX_SAFE_INTEGER) || a.index - b.index
        )
        .map((entry) => entry.party),
    [parties]
  );
  const geometry = useMemo(() => hemicycleChartGeometry(safeTotal), [safeTotal]);
  const { assignments, received, vacant } = useMemo(
    () =>
      assignHemicycleSeats(
        safeTotal,
        ordered
          .filter((party) => party.seats > 0)
          .map((party) => ({
            id: party.id,
            seats: party.seats,
          }))
      ),
    [ordered, safeTotal]
  );
  const partyById = useMemo(() => new Map(ordered.map((party) => [party.id, party])), [ordered]);
  const occupied = assignments.length;
  const partySummary = ordered
    .filter((party) => (received[party.id] ?? 0) > 0)
    .map((party) => `${party.label}: ${received[party.id]}`)
    .join(", ");
  return (
    <svg
      viewBox={geometry.vb.join(" ")}
      style={{ width: "100%", height: "auto", maxHeight: height, overflow: "visible" }}
      role="img"
      aria-label={`${label}. ${occupied} occupied${vacant ? `, ${vacant} vacant` : ""} of ${safeTotal} seats. ${partySummary}`}
      className="lr-hemicycle"
    >
      <path
        d="M -1.06 0 A 1.06 1.06 0 0 1 1.06 0"
        fill="none"
        stroke="var(--lr-divider, #d7d6d0)"
        strokeWidth={0.006}
      />
      {geometry.pts.map((point, index) => {
        const partyId = assignments[index] ?? VACANT_ID;
        const isVacant = partyId === VACANT_ID;
        const party = partyById.get(partyId);
        const dim = active !== null && active !== partyId;
        return (
          <circle
            key={index}
            cx={Math.round(point.x * 1000) / 1000}
            cy={Math.round(point.y * 1000) / 1000}
            r={geometry.seatR}
            fill={isVacant ? VACANT_COLOR : party?.color || "var(--lr-muted, #62645e)"}
            opacity={dim ? 0.2 : 1}
            style={{ cursor: isVacant ? "default" : "pointer", transition: "opacity 120ms ease" }}
            onMouseEnter={() => !isVacant && setHovered(partyId)}
            onMouseLeave={() => setHovered(null)}
            onClick={() => !isVacant && setPinned((prev) => (prev === partyId ? null : partyId))}
          >
            {!isVacant && party ? (
              <title>{`${party.label}: ${received[party.id] ?? 0}`}</title>
            ) : null}
          </circle>
        );
      })}
    </svg>
  );
}
