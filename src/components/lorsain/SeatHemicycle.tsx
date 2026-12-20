"use client";

import { useMemo, useState } from "react";

export type HemicycleParty = {
  id: string;
  label: string;
  color: string;
  seats: number;
};

const FALLBACK_COLORS = ["#c9a227", "#568be1", "#5fbf86", "#d9b471", "#e07070", "#9b8be1", "#5a7d8c"];

function buildSeats(parties: HemicycleParty[], totalSeats: number) {
  const occupied = parties.reduce((sum, party) => sum + Math.max(0, party.seats), 0);
  const vacant = Math.max(0, totalSeats - occupied);
  const order: Array<{ partyId: string; color: string }> = [];
  const sorted = [...parties].sort((a, b) => b.seats - a.seats);
  for (const party of sorted) {
    for (let i = 0; i < Math.max(0, party.seats); i += 1) {
      order.push({ partyId: party.id, color: party.color || "#568be1" });
    }
  }
  for (let i = 0; i < vacant; i += 1) order.push({ partyId: "vacant", color: "#2a3a4e" });

  const rows = 9;
  const inner = 108;
  const outer = 244;
  const rowSeats = Array.from({ length: rows }, (_, row) =>
    Math.max(1, Math.round(((row + 1) / rows) * totalSeats / rows * 1.75))
  );
  // Normalise row counts so they sum exactly to totalSeats.
  let sum = rowSeats.reduce((acc, value) => acc + value, 0);
  let cursor = rows - 1;
  while (sum !== totalSeats && cursor >= 0) {
    const diff = totalSeats - sum;
    rowSeats[cursor] += diff > 0 ? 1 : -1;
    sum += diff > 0 ? 1 : -1;
    for (let k = 0; k < Math.abs(totalSeats - sum) && sum !== totalSeats; k += 1) {
      rowSeats[cursor] += totalSeats - sum > 0 ? 1 : -1;
      sum += totalSeats - sum > 0 ? 1 : -1;
    }
    cursor -= 1;
  }

  const dots: Array<{ x: number; y: number; r: number; color: string; partyId: string }> = [];
  let seatIndex = 0;
  for (let row = 0; row < rows; row += 1) {
    const radius = inner + ((outer - inner) * row) / (rows - 1);
    const count = rowSeats[row];
    for (let i = 0; i < count && seatIndex < order.length; i += 1) {
      const angle = Math.PI - (Math.PI * (i + 0.5)) / count;
      const seat = order[seatIndex];
      dots.push({
        x: 320 + Math.cos(angle) * radius,
        y: 305 - Math.sin(angle) * radius,
        r: 4.4,
        color: seat.color,
        partyId: seat.partyId,
      });
      seatIndex += 1;
    }
  }
  return dots;
}

export function SeatHemicycle({
  parties,
  totalSeats = 420,
  height = 360,
  label = "National Assembly hemicycle",
}: {
  parties: HemicycleParty[];
  totalSeats?: number;
  height?: number;
  label?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const dots = useMemo(
    () =>
      buildSeats(
        parties.length > 0
          ? parties
          : [{ id: "empty", label: "Seats", color: FALLBACK_COLORS[0], seats: 0 }],
        totalSeats
      ),
    [parties, totalSeats]
  );
  const occupied = parties.reduce((sum, party) => sum + party.seats, 0);

  return (
    <svg
      viewBox="0 0 640 320"
      style={{ width: "100%", height: "auto", maxHeight: height }}
      role="img"
      aria-label={`${label}: ${occupied} of ${totalSeats} seats shown`}
      className="lr-hemicycle"
    >
      <path d="M54 305 A266 266 0 0 1 586 305" fill="none" stroke="rgba(150,185,227,0.18)" strokeWidth="1.5" />
      {dots.map((dot, index) => {
        const dim = active !== null && active !== dot.partyId;
        return (
          <circle
            key={index}
            cx={dot.x}
            cy={dot.y}
            r={dot.r}
            fill={dot.color}
            opacity={dim ? 0.22 : 1}
            style={{ cursor: dot.partyId === "vacant" ? "default" : "pointer" }}
            onMouseEnter={() => dot.partyId !== "vacant" && setActive(dot.partyId)}
            onMouseLeave={() => setActive(null)}
            onClick={() => dot.partyId !== "vacant" && setActive(active === dot.partyId ? null : dot.partyId)}
          />
        );
      })}
    </svg>
  );
}
