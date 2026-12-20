"use client";

import { useMemo, useState } from "react";

export type HemicycleParty = {
  id: string;
  label: string;
  color: string;
  seats: number;
};

const ROWS = 9;
const INNER_RADIUS = 112;
const OUTER_RADIUS = 246;
const CENTER_X = 320;
const CENTER_Y = 304;
const VACANT_COLOR = "var(--lr-vacant, #c9c7bf)";

function seatsPerRow(totalSeats: number): number[] {
  const radii = Array.from(
    { length: ROWS },
    (_, row) => INNER_RADIUS + ((OUTER_RADIUS - INNER_RADIUS) * row) / (ROWS - 1)
  );
  const weight = radii.reduce((sum, radius) => sum + radius, 0);
  const counts = radii.map((radius) => Math.floor((totalSeats * radius) / weight));
  let remainder = totalSeats - counts.reduce((sum, count) => sum + count, 0);
  // Give leftover seats to the outer rows, where a dot has more arc room.
  let index = ROWS - 1;
  while (remainder > 0 && index >= 0) {
    counts[index] += 1;
    remainder -= 1;
    index = index === 0 ? ROWS - 1 : index - 1;
  }
  return counts;
}

function buildSeats(parties: HemicycleParty[], totalSeats: number) {
  const safeTotal = Math.max(0, Math.floor(totalSeats));
  const sorted = [...parties].filter((party) => party.seats > 0).sort((a, b) => b.seats - a.seats);
  const occupied = sorted.reduce((sum, party) => sum + Math.floor(party.seats), 0);
  const scaled =
    occupied > safeTotal && safeTotal > 0
      ? sorted.map((party) => ({
          ...party,
          seats: Math.floor((party.seats / occupied) * safeTotal),
        }))
      : sorted.map((party) => ({ ...party, seats: Math.floor(party.seats) }));

  const order: Array<{ partyId: string; label: string; color: string }> = [];
  for (const party of scaled) {
    for (let i = 0; i < party.seats && order.length < safeTotal; i += 1) {
      order.push({
        partyId: party.id,
        label: party.label,
        color: party.color || "var(--lr-muted)",
      });
    }
  }
  const vacantCount = Math.max(0, safeTotal - order.length);
  for (let i = 0; i < vacantCount; i += 1) {
    order.push({ partyId: "vacant", label: "Vacant", color: VACANT_COLOR });
  }

  const counts = seatsPerRow(safeTotal);
  const dots: Array<{ x: number; y: number; color: string; partyId: string; label: string }> = [];
  let seatIndex = 0;
  for (let row = 0; row < ROWS; row += 1) {
    const radius = INNER_RADIUS + ((OUTER_RADIUS - INNER_RADIUS) * row) / (ROWS - 1);
    const count = counts[row];
    for (let i = 0; i < count && seatIndex < order.length; i += 1) {
      const angle = Math.PI - (Math.PI * (i + 0.5)) / count;
      const seat = order[seatIndex];
      dots.push({
        x: CENTER_X + Math.cos(angle) * radius,
        y: CENTER_Y - Math.sin(angle) * radius,
        color: seat.color,
        partyId: seat.partyId,
        label: seat.label,
      });
      seatIndex += 1;
    }
  }
  return { dots, vacantCount };
}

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
  const [active, setActive] = useState<string | null>(null);
  const { dots, vacantCount } = useMemo(
    () => buildSeats(parties, totalSeats),
    [parties, totalSeats]
  );
  const occupied = Math.max(0, Math.min(totalSeats, dots.length - vacantCount));
  const partySummary = parties
    .filter((party) => party.seats > 0)
    .map((party) => `${party.label}: ${party.seats}`)
    .join(", ");

  return (
    <svg
      viewBox="0 0 640 320"
      style={{ width: "100%", height: "auto", maxHeight: height }}
      role="img"
      aria-label={`${label}. ${occupied} of ${totalSeats} seats filled${vacantCount ? `, ${vacantCount} vacant` : ""}. ${partySummary}`}
      className="lr-hemicycle"
    >
      <path
        d="M58 304 A262 262 0 0 1 582 304"
        fill="none"
        stroke="var(--lr-divider, #d7d6d0)"
        strokeWidth="1"
      />
      {dots.map((dot, index) => {
        const dim = active !== null && active !== dot.partyId;
        const isVacant = dot.partyId === "vacant";
        return (
          <circle
            key={index}
            cx={Math.round(dot.x * 100) / 100}
            cy={Math.round(dot.y * 100) / 100}
            r={4.3}
            fill={dot.color}
            opacity={dim ? 0.2 : 1}
            style={{ cursor: isVacant ? "default" : "pointer" }}
            onMouseEnter={() => !isVacant && setActive(dot.partyId)}
            onMouseLeave={() => setActive(null)}
            onClick={() => !isVacant && setActive(active === dot.partyId ? null : dot.partyId)}
          />
        );
      })}
      <text x={CENTER_X} y={286} textAnchor="middle" fontSize="12" fill="var(--lr-muted, #62645e)">
        {occupied} of {totalSeats} seats
      </text>
    </svg>
  );
}
