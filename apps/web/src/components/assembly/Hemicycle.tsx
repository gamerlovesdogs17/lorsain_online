"use client";

import { useMemo, useState } from "react";
import { buildSeatDots, type HemicycleParty } from "@lorsain/sim-core";

type Props = {
  parties: HemicycleParty[];
  width?: number;
  height?: number;
  label?: string;
  /** Occupied seat count for the center label (defaults to sum of party seats). */
  totalLabel?: number;
  onSelectParty?: (partyId: string | null) => void;
};

export function Hemicycle({
  parties,
  width = 720,
  height = 420,
  label = "National Assembly hemicycle",
  totalLabel,
  onSelectParty,
}: Props) {
  const dotR = width > 500 ? 4.2 : 3.0;
  const { dots, floorPath, center, totalSeats } = useMemo(
    () => buildSeatDots(parties, { width, height, dotR }),
    [parties, width, height, dotR],
  );
  const [active, setActive] = useState<string | null>(null);
  const occupied = totalLabel ?? parties.reduce((s, p) => s + p.seats, 0);

  return (
    <svg
      className="lo-hemicycle"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      style={{ display: "block", width: "100%", height: "auto", maxWidth: width }}
    >
      <path d={floorPath} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />

      <text
        x={center.x}
        y={center.y}
        textAnchor="middle"
        fill="rgba(255,255,255,0.92)"
        style={{ fontFamily: "var(--font-serif, Georgia, serif)", fontSize: width > 500 ? 42 : 28, fontWeight: 700 }}
      >
        {occupied}
      </text>
      <text
        x={center.x}
        y={center.y + (width > 500 ? 22 : 16)}
        textAnchor="middle"
        fill="rgba(255,255,255,0.55)"
        style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)", fontSize: width > 500 ? 12 : 10, letterSpacing: "0.04em" }}
      >
        Assembly seats
      </text>
      <title>{`${totalSeats} markers · ${occupied} occupied`}</title>

      {dots.map((dot) => {
        const isEmpty = dot.partyId === "empty";
        const highlighted = active == null || active === dot.partyId;
        return (
          <circle
            key={dot.seatIndex}
            cx={dot.x}
            cy={dot.y}
            r={dotR}
            fill={isEmpty ? "#8a8a94" : dot.color}
            opacity={isEmpty ? 0.35 : highlighted ? 1 : 0.28}
            style={{ cursor: isEmpty ? "default" : "pointer" }}
            onClick={() => {
              if (isEmpty) return;
              const next = active === dot.partyId ? null : dot.partyId;
              setActive(next);
              onSelectParty?.(next);
            }}
          >
            <title>{isEmpty ? "Vacant seat" : `${dot.partyId} seat`}</title>
          </circle>
        );
      })}
    </svg>
  );
}
