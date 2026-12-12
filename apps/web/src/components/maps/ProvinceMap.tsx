"use client";

import { useState } from "react";
import { PROVINCE_MAP_PATHS, PROVINCE_MAP_VIEWBOX } from "@lorsain/content/map-paths";

type Props = {
  title?: string;
};

export function ProvinceMap({ title = "Republic of Terena  -  provinces and Federal District" }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const selected = PROVINCE_MAP_PATHS.find((p) => p.id === active) ?? null;

  return (
    <div className="lo-map">
      <svg viewBox={PROVINCE_MAP_VIEWBOX} role="img" aria-label={title} className="lo-map-svg">
        {PROVINCE_MAP_PATHS.map((p) => (
          <path
            key={p.id}
            d={p.d}
            className={active === p.id ? "lo-map-path is-active" : "lo-map-path"}
            tabIndex={0}
            role="button"
            aria-label={p.name}
            aria-pressed={active === p.id}
            onClick={() => setActive(p.id === active ? null : p.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActive(p.id === active ? null : p.id);
              }
            }}
          />
        ))}
      </svg>
      <p className="lo-map-caption">
        {selected
          ? `${selected.name} (${selected.id})`
          : `${PROVINCE_MAP_PATHS.length} geographic units · select a province on the map`}
      </p>
    </div>
  );
}
