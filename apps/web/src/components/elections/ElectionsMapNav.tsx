"use client";

import { useRouter } from "next/navigation";
import { ElectoralMap } from "@/components/maps/ElectoralMap";

type LegendItem = { color: string; label: string };

/** Client bridge: map selection jumps to the open race for that constituency when known. */
export function ElectionsMapNav({
  raceByConstituency,
  fillById,
  legend = [],
}: {
  raceByConstituency: Record<string, string>;
  fillById?: Record<string, string>;
  legend?: LegendItem[];
}) {
  const router = useRouter();
  return (
    <div>
      <ElectoralMap
        initialMode="constituencies"
        fillById={fillById}
        onSelect={(id, mode) => {
          if (mode !== "constituencies") {
            router.push(`/elections?province=${encodeURIComponent(id)}`);
            return;
          }
          const raceId = raceByConstituency[id];
          if (raceId) router.push(`/campaign/${raceId}`);
          else router.push(`/elections?constituency=${encodeURIComponent(id)}`);
        }}
      />
      {legend.length ? (
        <div className="lo-map-legend" aria-label="Map legend">
          {legend.map((item) => (
            <span key={item.label}>
              <span className="lo-map-legend-swatch" style={{ background: item.color }} />
              {item.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
