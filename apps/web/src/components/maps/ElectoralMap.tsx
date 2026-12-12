"use client";

import { useMemo, useState } from "react";
import {
  CONSTITUENCY_MAP_PATHS,
  CONSTITUENCY_MAP_VIEWBOX,
  PROVINCE_MAP_PATHS,
  PROVINCE_MAP_VIEWBOX,
} from "@lorsain/content/map-paths";
import {
  constituencyDisplayName,
  provinceDisplayName,
} from "@lorsain/content/geographic-names";

type Mode = "provinces" | "constituencies";

type Props = {
  initialMode?: Mode;
  /** Pre-select a constituency/province id (e.g. campaign focus). */
  selectedId?: string;
};

export function ElectoralMap({ initialMode = "provinces", selectedId }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [active, setActive] = useState<string | null>(selectedId ?? null);

  const provinceSelected = useMemo(
    () => PROVINCE_MAP_PATHS.find((p) => p.id === active) ?? null,
    [active],
  );
  const constituencySelected = useMemo(
    () => CONSTITUENCY_MAP_PATHS.find((c) => c.id === active) ?? null,
    [active],
  );

  return (
    <div className="lo-map">
      <div className="lo-map-toolbar" role="tablist" aria-label="Map layer">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "provinces"}
          className={mode === "provinces" ? "lo-btn lo-btn-primary" : "lo-btn lo-btn-ghost"}
          onClick={() => {
            setMode("provinces");
            setActive(null);
          }}
        >
          Provinces ({PROVINCE_MAP_PATHS.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "constituencies"}
          className={mode === "constituencies" ? "lo-btn lo-btn-primary" : "lo-btn lo-btn-ghost"}
          onClick={() => {
            setMode("constituencies");
            setActive(null);
          }}
        >
          Constituencies ({CONSTITUENCY_MAP_PATHS.length})
        </button>
      </div>

      {mode === "provinces" ? (
        <svg viewBox={PROVINCE_MAP_VIEWBOX} role="img" aria-label="Province map" className="lo-map-svg">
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
      ) : (
        <svg
          viewBox={CONSTITUENCY_MAP_VIEWBOX}
          role="img"
          aria-label="STV constituency map"
          className="lo-map-svg"
        >
          {CONSTITUENCY_MAP_PATHS.map((c) => (
            <path
              key={c.id}
              d={c.d}
              className={
                active === c.id
                  ? "lo-map-path lo-map-path-const is-active"
                  : "lo-map-path lo-map-path-const"
              }
              tabIndex={0}
              role="button"
              aria-label={`${constituencyDisplayName(c.id)}, ${c.seats} seats`}
              aria-pressed={active === c.id}
              onClick={() => setActive(c.id === active ? null : c.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActive(c.id === active ? null : c.id);
                }
              }}
            />
          ))}
        </svg>
      )}

      <div className="lo-map-caption" aria-live="polite">
        {mode === "provinces" &&
          (provinceSelected
            ? provinceDisplayName(provinceSelected.id)
            : `${PROVINCE_MAP_PATHS.length} geographic units · select a province`)}
        {mode === "constituencies" &&
          (constituencySelected
            ? `${constituencyDisplayName(constituencySelected.id)} · ${constituencySelected.seats} seats · ${constituencySelected.pluralityProvinceName}${
                constituencySelected.crossesProvinceBoundaries ? " · crosses provinces" : ""
              } · pop. ${constituencySelected.population.toLocaleString()}`
            : `${CONSTITUENCY_MAP_PATHS.length} STV constituencies · select a district`)}
      </div>
    </div>
  );
}
