"use client";

import { useMemo, useState } from "react";
import { buildSeatDots, type HemicycleParty } from "@lorsain/sim-core";

type Props = {
  parties: HemicycleParty[];
  width?: number;
  height?: number;
  label?: string;
  onSelectParty?: (partyId: string | null) => void;
};

/** Concept D chamber SVG — proportions from chamber.js; radial party wedges. */
export function Hemicycle({
  parties,
  width = 700,
  height = 390,
  label = "National Assembly hemicycle",
  onSelectParty,
}: Props) {
  const dotR = width > 500 ? 4.5 : 3.2;
  const { dots, floorPath, totalSeats } = useMemo(
    () => buildSeatDots(parties, { width, height, dotR }),
    [parties, width, height, dotR],
  );
  const [active, setActive] = useState<string | null>(null);
  const occupied = parties.reduce((s, p) => s + p.seats, 0);

  return (
    <svg
      className="lo-hemicycle"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      <title>{`${totalSeats} markers · ${occupied} occupied`}</title>
      <path d={floorPath} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />

      {dots.map((dot) => {
        const isEmpty = dot.partyId === "empty";
        const highlighted = active == null || active === dot.partyId;
        return (
          <circle
            key={dot.seatIndex}
            cx={dot.x}
            cy={dot.y}
            r={dotR}
            fill={isEmpty ? "#ddd" : dot.color}
            opacity={isEmpty ? 0.25 : highlighted ? 1 : 0.28}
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
