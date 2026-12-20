"use client";

import { useState } from "react";
import { SeatHemicycle, type HemicycleParty } from "@/components/lorsain/SeatHemicycle";

/**
 * Hemicycle and seat list with linked hover. Hovering either the chamber or
 * a list row highlights that party and dims every other party.
 */
export function HemicycleWithLegend({
  parties,
  totalSeats = 420,
  height = 320,
  label = "National Assembly hemicycle",
}: {
  parties: HemicycleParty[];
  totalSeats?: number;
  height?: number;
  label?: string;
}) {
  const [hoveredParty, setHoveredParty] = useState<string | null>(null);
  const ordered = [...parties].sort(
    (a, b) =>
      (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) ||
      a.label.localeCompare(b.label)
  );

  return (
    <>
      <div className="mt-4" onMouseLeave={() => setHoveredParty(null)}>
        <SeatHemicycle
          parties={ordered}
          totalSeats={totalSeats}
          height={height}
          label={label}
          highlightedPartyId={hoveredParty}
          onHighlightParty={setHoveredParty}
        />
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-2 border-t border-[var(--lr-divider)] pt-4 sm:grid-cols-2">
        {ordered.map((party) => {
          const dimmed = hoveredParty !== null && hoveredParty !== party.id;
          return (
            <li
              key={party.id}
              className="flex items-center justify-between gap-3 rounded px-1 text-sm transition-opacity"
              style={{ opacity: dimmed ? 0.4 : 1 }}
              onMouseEnter={() => setHoveredParty(party.id)}
              onMouseLeave={() => setHoveredParty(null)}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: party.color }}
                />
                <span className="truncate">{party.label}</span>
              </span>
              <span className="tabular-nums text-[var(--lr-muted)]">{party.seats}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
