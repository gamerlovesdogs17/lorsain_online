"use client";

import { useEffect, useMemo, useState } from "react";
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
import { fittedNationalViewBox, paddedViewBox, pathApproxBounds } from "@/lib/map-bounds";

type Mode = "provinces" | "constituencies";

type Props = {
  initialMode?: Mode;
  /** Controlled selection (constituency or province id). */
  selectedId?: string | null;
  /** Lock to one layer (e.g. create/relocate constituency picker). */
  lockMode?: Mode;
  /** Called when the player selects a region. */
  onSelect?: (id: string, mode: Mode) => void;
  /** Hover callback for rich previews. */
  onHover?: (id: string | null, mode: Mode) => void;
  /** Optional choropleth fills (public data only). */
  fillById?: Record<string, string>;
  /** Optional legend lines describing fillById metric. */
  legend?: string | null;
  /** Hide toolbar when locked. */
  compact?: boolean;
  className?: string;
  /**
   * When set with constituency mode, zoom the viewBox to that constituency.
   * Use for individual campaign desks — not national/presidential contests.
   */
  focusConstituencyId?: string | null;
};

const PROVINCE_FIT_VB =
  fittedNationalViewBox(PROVINCE_MAP_PATHS, 0.08, 1.4) ?? PROVINCE_MAP_VIEWBOX;
const CONSTITUENCY_FIT_VB =
  fittedNationalViewBox(CONSTITUENCY_MAP_PATHS, 0.08, 1.4) ?? CONSTITUENCY_MAP_VIEWBOX;

export function ElectoralMap({
  initialMode = "provinces",
  selectedId = null,
  lockMode,
  onSelect,
  onHover,
  fillById,
  legend = null,
  compact = false,
  className,
  focusConstituencyId = null,
}: Props) {
  const [mode, setMode] = useState<Mode>(lockMode ?? initialMode);
  const [active, setActive] = useState<string | null>(selectedId ?? null);
  const [hover, setHover] = useState<string | null>(null);
  const [nationalView, setNationalView] = useState(false);

  useEffect(() => {
    if (lockMode) setMode(lockMode);
  }, [lockMode]);

  useEffect(() => {
    setActive(selectedId ?? null);
  }, [selectedId]);

  useEffect(() => {
    setNationalView(false);
  }, [focusConstituencyId]);

  const provinceSelected = useMemo(
    () => PROVINCE_MAP_PATHS.find((p) => p.id === (hover || active)) ?? null,
    [active, hover],
  );
  const constituencySelected = useMemo(
    () => CONSTITUENCY_MAP_PATHS.find((c) => c.id === (hover || active)) ?? null,
    [active, hover],
  );

  const focusedConstituency = useMemo(() => {
    if (!focusConstituencyId || nationalView) return null;
    return CONSTITUENCY_MAP_PATHS.find((c) => c.id === focusConstituencyId) ?? null;
  }, [focusConstituencyId, nationalView]);

  const constituencyViewBox = useMemo(() => {
    if (!focusedConstituency) return CONSTITUENCY_FIT_VB;
    const bounds = pathApproxBounds(focusedConstituency.d);
    if (!bounds) return CONSTITUENCY_FIT_VB;
    return paddedViewBox(bounds, 0.22, { aspectRatio: 1.25 });
  }, [focusedConstituency]);

  function pick(id: string, layer: Mode) {
    const next = id === active ? null : id;
    setActive(next);
    if (next) onSelect?.(next, layer);
  }

  function hoverId(id: string | null, layer: Mode) {
    setHover(id);
    onHover?.(id, layer);
  }

  return (
    <div className={`lo-map${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}>
      {!lockMode ? (
        <div className="lo-map-toolbar" role="tablist" aria-label="Map layer">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "provinces"}
            className={mode === "provinces" ? "lo-btn lo-btn-primary" : "lo-btn lo-btn-ghost"}
            onClick={() => {
              setMode("provinces");
              setActive(null);
              setHover(null);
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
              setHover(null);
            }}
          >
            Constituencies ({CONSTITUENCY_MAP_PATHS.length})
          </button>
        </div>
      ) : null}

      {focusConstituencyId ? (
        <div className="lo-map-focus-bar">
          <span>
            {nationalView
              ? "National constituency map"
              : `Focused: ${constituencyDisplayName(focusConstituencyId)}`}
          </span>
          <button
            type="button"
            className="lo-btn lo-btn-ghost lo-btn-compact"
            onClick={() => setNationalView((v) => !v)}
          >
            {nationalView ? "Focus constituency" : "View national map"}
          </button>
        </div>
      ) : null}

      {mode === "provinces" ? (
        <svg viewBox={PROVINCE_FIT_VB} role="img" aria-label="Province map" className="lo-map-svg">
          {PROVINCE_MAP_PATHS.map((p) => (
            <path
              key={p.id}
              d={p.d}
              className={
                active === p.id
                  ? "lo-map-path is-active"
                  : hover === p.id
                    ? "lo-map-path is-hover"
                    : "lo-map-path"
              }
              style={fillById?.[p.id] ? { fill: fillById[p.id] } : undefined}
              tabIndex={0}
              role="button"
              aria-label={p.name}
              aria-pressed={active === p.id}
              onMouseEnter={() => hoverId(p.id, "provinces")}
              onMouseLeave={() => hoverId(null, "provinces")}
              onFocus={() => hoverId(p.id, "provinces")}
              onBlur={() => hoverId(null, "provinces")}
              onClick={() => pick(p.id, "provinces")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick(p.id, "provinces");
                }
              }}
            />
          ))}
        </svg>
      ) : (
        <svg
          viewBox={constituencyViewBox}
          role="img"
          aria-label="STV constituency map"
          className="lo-map-svg"
        >
          {CONSTITUENCY_MAP_PATHS.map((c) => (
            <path
              key={c.id}
              d={c.d}
              className={
                focusConstituencyId === c.id || active === c.id
                  ? "lo-map-path lo-map-path-const is-active"
                  : hover === c.id
                    ? "lo-map-path lo-map-path-const is-hover"
                    : "lo-map-path lo-map-path-const"
              }
              style={fillById?.[c.id] ? { fill: fillById[c.id] } : undefined}
              tabIndex={0}
              role="button"
              aria-label={`${constituencyDisplayName(c.id)}, ${c.seats} seats`}
              aria-pressed={active === c.id}
              onMouseEnter={() => hoverId(c.id, "constituencies")}
              onMouseLeave={() => hoverId(null, "constituencies")}
              onFocus={() => hoverId(c.id, "constituencies")}
              onBlur={() => hoverId(null, "constituencies")}
              onClick={() => pick(c.id, "constituencies")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick(c.id, "constituencies");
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
      {legend ? <p className="lo-map-legend">{legend}</p> : null}
    </div>
  );
}
