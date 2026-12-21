"use client";

import { useEffect, useMemo, useState } from "react";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { fetchMapJson, reportMapLoadFailure } from "@/lib/maps/mapLoad";
import { layoutMapLabels } from "@/lib/maps/mapLabels";
import type { MapBounds } from "@/lib/maps/mapViewport";
import { MapZoomControls } from "@/components/maps/MapZoomControls";
import { useMapViewport } from "@/components/maps/useMapViewport";

import { geoMercator, geoPath, type GeoProjection } from "d3-geo";

export interface RegionMapData {
  color: string;
  label?: string;
  tooltip?: string[];
}

export interface RegionMapPathsProps {
  /** URL of a GeoJSON FeatureCollection where each feature's `id` is a region key. */
  geoUrl: string;
  /** SVG viewBox width. */
  width: number;
  /** SVG viewBox height. */
  height: number;
  /** Region color/label/tooltip data, keyed by feature id. */
  regionData: Record<string, RegionMapData>;
  onRegionClick?: (regionId: string) => void;
  /** Currently selected region; highlighted along its geographic boundary. */
  selectedId?: string | null;
  /** Optional short overlay labels per region id. */
  labels?: Record<string, string>;
  /** Region ids that should render a smaller label (tiny polygons). */
  smallLabelIds?: ReadonlySet<string>;
  /** Hide labels on shapes smaller than this projected area (square px) until zoomed or active. */
  minLabelArea?: number;
  ariaLabel?: string;
  /** Enable shared wheel, drag, touch and pinch zoom/pan plus zoom controls. */
  zoomable?: boolean;
  minZoom?: number;
  maxZoom?: number;
  /** When set, the map fits this region. Null resets the view. */
  focusRegionId?: string | null;
  focusPadding?: number;
  focusMaxZoom?: number;
  showZoomControls?: boolean;
  onRegionHoverChange?: (regionId: string | null) => void;
}

interface Shape {
  id: string;
  pathD: string;
  centroid: [number, number];
  area: number;
  bounds: MapBounds;
}

function getFeatureId(feature: Feature): string | null {
  const raw = feature.id ?? (feature.properties as { id?: string })?.id;
  return raw != null && raw !== "" ? String(raw).toUpperCase() : null;
}

function collectCoords(coords: unknown, out: [number, number][]): void {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === "number") {
    out.push([coords[0] as number, coords[1] as number]);
    return;
  }
  for (const inner of coords) collectCoords(inner, out);
}

function labelCenter(
  feature: Feature,
  proj: GeoProjection,
  fallback: [number, number]
): [number, number] {
  const geom = feature.geometry;
  if (!geom || !("coordinates" in geom)) return fallback;
  const pts: [number, number][] = [];
  collectCoords(geom.coordinates, pts);
  if (pts.length === 0) return fallback;
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const lonLat: [number, number] = [(minX + maxX) / 2, (minY + maxY) / 2];
  const projected = (proj as unknown as (p: [number, number]) => [number, number] | null)(lonLat);
  if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) {
    return fallback;
  }
  return projected;
}

export function RegionMapPaths({
  geoUrl,
  width,
  height,
  regionData,
  onRegionClick,
  selectedId,
  labels,
  smallLabelIds,
  minLabelArea,
  ariaLabel,
  zoomable = false,
  minZoom = 1,
  maxZoom = 6,
  focusRegionId,
  focusPadding,
  focusMaxZoom,
  showZoomControls = true,
  onRegionHoverChange,
}: RegionMapPathsProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [tooltipContent, setTooltipContent] = useState<string[]>([]);
  const [tooltipPos, setTooltipPos] = useState<{
    x: number;
    y: number;
    yRatio: number;
  } | null>(null);
  const [geo, setGeo] = useState<FeatureCollection<Geometry> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const map = useMapViewport({ width, height, enabled: zoomable, minZoom, maxZoom });
  const { resetView, focusBounds, viewport, handlers, svgRef } = map;

  useEffect(() => {
    let cancelled = false;
    fetchMapJson<FeatureCollection<Geometry>>(geoUrl, undefined, "region-map")
      .then((data) => {
        if (cancelled) return;
        if (data?.features?.length) setGeo(data);
        else {
          reportMapLoadFailure("region-map-empty", geoUrl, new Error("Region map has no features"));
          setFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [geoUrl, attempt]);

  const shapes = useMemo<Shape[]>(() => {
    if (!geo?.features?.length) return [];
    const features = geo.features.map((f) => ({ id: getFeatureId(f), feature: f }));
    const fc: FeatureCollection = { type: "FeatureCollection", features: geo.features };
    const projection = geoMercator().fitSize([width, height], fc);
    const path = geoPath(projection);
    const fallback: [number, number] = [width / 2, height / 2];
    const out: Shape[] = [];
    for (const { id, feature } of features) {
      if (!id) continue;
      const d = path(feature);
      if (!d) continue;
      const bounds = path.bounds(feature) as MapBounds;
      out.push({
        id,
        pathD: d,
        centroid: labelCenter(feature, projection, fallback),
        area: Math.max(0, bounds[1][0] - bounds[0][0]) * Math.max(0, bounds[1][1] - bounds[0][1]),
        bounds,
      });
    }
    return out;
  }, [geo, width, height]);

  const focusKey =
    focusRegionId === undefined ? undefined : focusRegionId ? focusRegionId.toUpperCase() : "";
  useEffect(() => {
    if (focusKey === undefined) return;
    if (focusKey === "") {
      resetView();
      return;
    }
    const target = shapes.find((shape) => shape.id === focusKey);
    if (!target) return;
    focusBounds(target.bounds, {
      padding: focusPadding ?? 40,
      maxZoom: focusMaxZoom,
    });
  }, [focusKey, shapes, focusPadding, focusMaxZoom, focusBounds, resetView]);

  const selectedUpper = selectedId ? selectedId.toUpperCase() : null;

  const labelPlacements = useMemo(() => {
    const candidates = shapes
      .filter((shape) => Boolean(regionData[shape.id]))
      .map((shape) => {
        const data = regionData[shape.id];
        const text = labels?.[shape.id] ?? data?.label ?? "";
        return {
          id: shape.id,
          x: shape.centroid[0],
          y: shape.centroid[1],
          area: shape.area,
          text,
          small: smallLabelIds?.has(shape.id),
          priority: shape.id === hovered || shape.id === focusedId || shape.id === selectedUpper,
          priorityRank:
            shape.id === selectedUpper
              ? 0
              : shape.id === focusedId
                ? 1
                : shape.id === hovered
                  ? 2
                  : undefined,
        };
      })
      .filter((row) => row.text.length > 0);
    return layoutMapLabels(candidates, {
      viewport,
      minArea: minLabelArea ?? 0,
      baseFontSize: 10.5,
      smallFontSize: 7.5,
      padding: 2,
    });
  }, [
    shapes,
    regionData,
    labels,
    smallLabelIds,
    hovered,
    focusedId,
    selectedUpper,
    viewport,
    minLabelArea,
  ]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const svg = (e.currentTarget as SVGElement).closest("svg");
    const rect = svg?.getBoundingClientRect();
    if (rect) {
      const y = e.clientY - rect.top;
      setTooltipPos({
        x: e.clientX - rect.left,
        y,
        yRatio: rect.height > 0 ? y / rect.height : 0,
      });
    }
  };

  const clearHover = () => {
    setHovered(null);
    setTooltipContent([]);
    setTooltipPos(null);
    onRegionHoverChange?.(null);
  };

  const flipTooltip = tooltipPos ? tooltipPos.yRatio > 0.5 : false;

  if (shapes.length === 0) {
    if (failed || (geo && geo.features?.length)) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-muted text-body">
          <span>The map could not be loaded.</span>
          <button
            type="button"
            className="underline hover:text-foreground"
            onClick={() => {
              setGeo(null);
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="w-full h-full flex items-center justify-center text-muted text-body">
        Loading map…
      </div>
    );
  }

  const activeIds = new Set<string>();
  if (selectedUpper) activeIds.add(selectedUpper);
  if (focusedId) activeIds.add(focusedId);
  if (hovered) activeIds.add(hovered);

  return (
    <div className="relative w-full h-full min-w-0 flex items-center justify-center">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-full max-w-full max-h-full object-contain"
        aria-label={ariaLabel}
        style={{
          touchAction: zoomable ? "none" : undefined,
          cursor: zoomable ? (map.dragging ? "grabbing" : "grab") : undefined,
        }}
        {...(zoomable ? handlers : {})}
      >
        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
          {shapes.map(({ id, pathD }) => {
            const data = regionData[id];
            const isHov = hovered === id;
            const hasData = !!data;
            const fill = data?.color ?? "var(--lr-surface-muted, #eeece6)";
            const displayName = labels?.[id] ?? data?.label ?? id;
            return (
              <path
                key={id}
                d={pathD}
                fill={fill}
                fillOpacity={isHov ? 1.0 : hasData ? 1 : 0.6}
                stroke="var(--lr-map-stroke, #121a33)"
                strokeWidth={isHov ? 1 : 0.6}
                vectorEffect="non-scaling-stroke"
                style={{
                  cursor: hasData && onRegionClick ? "pointer" : undefined,
                  transition: "fill-opacity 0.15s",
                  outline: "none",
                }}
                onMouseEnter={(event) => {
                  setHovered(id);
                  onRegionHoverChange?.(id);
                  if (data) {
                    setTooltipContent(data.tooltip ?? [data.label ?? displayName]);
                    handleMouseMove(event);
                  }
                }}
                onMouseLeave={clearHover}
                onMouseMove={hasData ? handleMouseMove : undefined}
                onFocus={() => setFocusedId(id)}
                onBlur={() => setFocusedId((current) => (current === id ? null : current))}
                onClick={() => {
                  if (map.wasDrag()) return;
                  if (hasData) onRegionClick?.(id);
                }}
                role={hasData && onRegionClick ? "button" : undefined}
                tabIndex={hasData && onRegionClick ? 0 : undefined}
                aria-label={displayName}
                aria-pressed={hasData && onRegionClick ? selectedUpper === id : undefined}
                onKeyDown={(event) => {
                  if (hasData && onRegionClick && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    onRegionClick(id);
                  }
                }}
              >
                <title>{displayName}</title>
              </path>
            );
          })}
          {shapes
            .filter((shape) => activeIds.has(shape.id))
            .map((shape) => {
              const isSelected = shape.id === selectedUpper;
              const isFocused = shape.id === focusedId;
              return (
                <path
                  key={`highlight-${shape.id}`}
                  d={shape.pathD}
                  fill="none"
                  stroke="var(--lr-accent-ink, #6ea8fe)"
                  strokeWidth={isSelected ? 2.6 : isFocused ? 2.2 : 1.8}
                  strokeDasharray={isFocused && !isSelected ? "5 3" : undefined}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                  style={{ outline: "none" }}
                />
              );
            })}
          {labelPlacements
            .filter((placement) => placement.show)
            .map((placement) => {
              const isSmall = smallLabelIds?.has(placement.id);
              const scale = viewport.scale;
              return (
                <text
                  key={`label-${placement.id}`}
                  x={placement.x}
                  y={placement.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={placement.fontSize / scale}
                  fontWeight={isSmall ? 650 : 700}
                  fill="var(--lr-map-label, #ffffff)"
                  stroke="var(--lr-map-label-halo, #0b1930)"
                  strokeWidth={2.4 / scale}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  style={{ pointerEvents: "none", userSelect: "none", outline: "none" }}
                >
                  {placement.text}
                </text>
              );
            })}
        </g>
      </svg>

      {zoomable && showZoomControls ? (
        <div className="pointer-events-none absolute right-3 top-3 z-10">
          <MapZoomControls
            scale={map.scale}
            minZoom={minZoom}
            maxZoom={maxZoom}
            onZoomIn={map.zoomIn}
            onZoomOut={map.zoomOut}
            onReset={map.resetView}
          />
        </div>
      ) : null}

      {tooltipPos && tooltipContent.length > 0 && (
        <div
          className="pointer-events-none absolute z-50 rounded-lg border border-card-border bg-background/95 px-3 py-2 text-body-sm shadow-lg backdrop-blur-sm"
          style={{
            left: tooltipPos.x + 12,
            top: tooltipPos.y + (flipTooltip ? -12 : -8),
            transform: flipTooltip ? "translateY(-100%)" : undefined,
          }}
        >
          {tooltipContent.map((line, i) => (
            <div key={i} className={i === 0 ? "font-semibold text-foreground" : "text-muted"}>
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
