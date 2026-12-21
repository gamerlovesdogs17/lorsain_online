"use client";

import { TER_MAP_ASSET_VERSION } from "@/lib/countries/ter/geographyFacts";
import { useEffect, useMemo, useState } from "react";
import { MapZoomControls } from "@/components/maps/MapZoomControls";
import { useMapViewport } from "@/components/maps/useMapViewport";
import { layoutMapLabels, type MapLabelCandidate } from "@/lib/maps/mapLabels";
import { geoMercator, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, GeoJsonProperties, Geometry } from "geojson";
import { fetchMapJson } from "@/lib/maps/mapLoad";
import type {
  TerenaAssemblyConstituency,
  TerenaAssemblyProvince,
} from "@/lib/countries/ter/assemblyRead";

const MAP_WIDTH = 660;
const MAP_HEIGHT = 626;

/** Neutral fills for places with no single leading party or no sitting member. */
export const POLITICAL_FILL_COLORS = {
  tie: "var(--lr-tie, #64748b)",
  vacant: "var(--lr-vacant, #3f4a5a)",
  unavailable: "var(--lr-surface-muted, #2b3035)",
} as const;

export type PoliticalState = "party" | "tie" | "vacant" | "unavailable";

export type PoliticalFill = {
  state: PoliticalState;
  color: string;
  label: string;
  detail: string;
};

type Shape = {
  id: string;
  d: string;
  bounds: [[number, number], [number, number]];
  centroid: [number, number];
  area: number;
};

type MapProps = {
  provinces: TerenaAssemblyProvince[];
  constituencies: TerenaAssemblyConstituency[];
  selectedProvinceId: string | null;
  selectedConstituencyId: string | null;
  memberSeatsByConstituency: Map<string, number>;
  provincePolitical: Map<string, PoliticalFill>;
  districtPolitical: Map<string, PoliticalFill>;
  onSelectProvince: (provinceId: string) => void;
  onSelectConstituency: (constituencyId: string) => void;
  onBackToRegion: () => void;
  onBackToNation: () => void;
};

function featureId(feature: Feature<Geometry, GeoJsonProperties>): string | null {
  const raw = feature.id ?? feature.properties?.id;
  if (raw == null || raw === "") return null;
  return String(raw).toUpperCase();
}

function mapLabel(provinceId: string, name: string): string {
  if (provinceId === "FDV") return "Valen";
  return name;
}

function politicalSentence(political: PoliticalFill | undefined): string | null {
  if (!political) return null;
  if (political.state === "party") {
    return `Leading: ${political.label} (${political.detail})`;
  }
  if (political.state === "tie") return `No single leading party (${political.detail})`;
  if (political.state === "vacant") return "No sitting member";
  return "Representation unavailable";
}

function buildShapes(
  collection: FeatureCollection<Geometry, GeoJsonProperties> | null,
  projection: ReturnType<typeof geoMercator>
): Shape[] {
  if (!collection?.features?.length) return [];
  const path = geoPath(projection);
  const shapes: Shape[] = [];
  for (const feature of collection.features) {
    const id = featureId(feature);
    if (!id) continue;
    const d = path(feature);
    if (!d) continue;
    const bounds = path.bounds(feature);
    const centroid = path.centroid(feature);
    if (
      !Number.isFinite(centroid[0]) ||
      !Number.isFinite(centroid[1]) ||
      !Number.isFinite(bounds[0][0]) ||
      !Number.isFinite(bounds[1][1])
    ) {
      continue;
    }
    shapes.push({
      id,
      d,
      bounds,
      centroid,
      area: Math.max(0, bounds[1][0] - bounds[0][0]) * Math.max(0, bounds[1][1] - bounds[0][1]),
    });
  }
  return shapes;
}

export function AssemblyRosterMap({
  provinces,
  constituencies,
  selectedProvinceId,
  selectedConstituencyId,
  memberSeatsByConstituency,
  provincePolitical,
  districtPolitical,
  onSelectProvince,
  onSelectConstituency,
  onBackToRegion,
  onBackToNation,
}: MapProps) {
  const [provinceGeo, setProvinceGeo] = useState<FeatureCollection<
    Geometry,
    GeoJsonProperties
  > | null>(null);
  const [constituencyGeo, setConstituencyGeo] = useState<FeatureCollection<
    Geometry,
    GeoJsonProperties
  > | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [hovered, setHovered] = useState<{ kind: "province" | "constituency"; id: string } | null>(
    null
  );
  const map = useMapViewport({
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    enabled: true,
    minZoom: 1,
    maxZoom: 7,
  });
  const { viewport, resetView, focusBounds, handlers, svgRef } = map;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchMapJson<FeatureCollection<Geometry, GeoJsonProperties>>(
        `/maps/ter-provinces.json?v=${TER_MAP_ASSET_VERSION}`,
        undefined,
        "assembly-roster-map"
      ),
      fetchMapJson<FeatureCollection<Geometry, GeoJsonProperties>>(
        `/maps/ter-constituencies.json?v=${TER_MAP_ASSET_VERSION}`,
        undefined,
        "assembly-roster-map"
      ),
    ])
      .then(([provinceData, constituencyData]) => {
        if (cancelled) return;
        if (!provinceData?.features?.length || !constituencyData?.features?.length) {
          setFailed(true);
          return;
        }
        setProvinceGeo(provinceData);
        setConstituencyGeo(constituencyData);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const projection = useMemo(() => {
    if (!provinceGeo?.features?.length) return null;
    return geoMercator().fitExtent(
      [
        [20, 20],
        [MAP_WIDTH - 20, MAP_HEIGHT - 20],
      ],
      provinceGeo
    );
  }, [provinceGeo]);

  const provinceShapes = useMemo(
    () => (projection ? buildShapes(provinceGeo, projection) : []),
    [provinceGeo, projection]
  );
  const constituencyShapes = useMemo(
    () => (projection ? buildShapes(constituencyGeo, projection) : []),
    [constituencyGeo, projection]
  );

  const provinceName = useMemo(
    () => new Map(provinces.map((row) => [row.id.toUpperCase(), row.name] as const)),
    [provinces]
  );
  const constituencyMeta = useMemo(
    () => new Map(constituencies.map((row) => [row.id.toUpperCase(), row] as const)),
    [constituencies]
  );
  const associatedIds = useMemo(() => {
    if (!selectedProvinceId) return new Set<string>();
    return new Set(
      constituencies
        .filter((row) =>
          row.provinceIds.some((id) => id.toUpperCase() === selectedProvinceId.toUpperCase())
        )
        .map((row) => row.id.toUpperCase())
    );
  }, [constituencies, selectedProvinceId]);

  const selectedProvinceShape = selectedProvinceId
    ? provinceShapes.find((shape) => shape.id === selectedProvinceId.toUpperCase())
    : undefined;
  const selectedConstituencyShape = selectedConstituencyId
    ? constituencyShapes.find((shape) => shape.id === selectedConstituencyId.toUpperCase())
    : undefined;

  useEffect(() => {
    if (!provinceGeo || !constituencyGeo) return;
    const target = selectedConstituencyShape?.bounds ?? selectedProvinceShape?.bounds;
    if (!target) {
      resetView();
      return;
    }
    focusBounds(target, {
      padding: selectedConstituencyId ? 50 : 28,
      maxZoom: selectedConstituencyId ? 7 : 4.5,
    });
  }, [
    provinceGeo,
    constituencyGeo,
    selectedConstituencyId,
    selectedProvinceId,
    selectedConstituencyShape,
    selectedProvinceShape,
    focusBounds,
    resetView,
  ]);

  const hoveredText = useMemo(() => {
    if (!hovered) return null;
    if (hovered.kind === "province") {
      const name = provinceName.get(hovered.id) ?? "Region";
      const sentence = politicalSentence(provincePolitical.get(hovered.id));
      return sentence ? `${name} · ${sentence}` : name;
    }
    const row = constituencyMeta.get(hovered.id);
    if (!row) return "District";
    const filled = memberSeatsByConstituency.get(row.id) ?? 0;
    const seatsText = `${filled} of ${row.seats} seats filled`;
    const sentence = politicalSentence(districtPolitical.get(row.id));
    return sentence ? `${row.name}: ${seatsText} · ${sentence}` : `${row.name}: ${seatsText}`;
  }, [
    constituencyMeta,
    districtPolitical,
    hovered,
    memberSeatsByConstituency,
    provinceName,
    provincePolitical,
  ]);

  const isZoomed = Boolean(selectedProvinceId) || map.scale > 1.01;
  const interactiveConstituencies = Boolean(selectedProvinceId);

  const provinceLabels = useMemo(
    () =>
      selectedProvinceId
        ? []
        : layoutMapLabels(
            provinceShapes.map((shape) => ({
              id: shape.id,
              x: shape.centroid[0],
              y: shape.centroid[1],
              area: shape.area,
              text: mapLabel(shape.id, provinceName.get(shape.id) ?? shape.id),
              small: shape.id === "FDV" || shape.id === "P19" || shape.id === "P20",
              priority: hovered?.kind === "province" && hovered.id === shape.id,
              priorityRank: hovered?.kind === "province" && hovered.id === shape.id ? 2 : undefined,
            })),
            { viewport, baseFontSize: 11, smallFontSize: 9, padding: 2 }
          ),
    [hovered, provinceName, provinceShapes, selectedProvinceId, viewport]
  );

  const districtLabelShapes = useMemo(
    () =>
      !selectedProvinceId
        ? []
        : constituencyShapes.filter(
            (shape) =>
              associatedIds.has(shape.id) || shape.id === selectedConstituencyId?.toUpperCase()
          ),
    [associatedIds, constituencyShapes, selectedConstituencyId, selectedProvinceId]
  );

  const districtLabels = useMemo(() => {
    if (!selectedProvinceId) return [];
    const candidates = districtLabelShapes
      .map((shape): MapLabelCandidate | null => {
        const row = constituencyMeta.get(shape.id);
        if (!row) return null;
        return {
          id: shape.id,
          x: shape.centroid[0],
          y: shape.centroid[1],
          area: shape.area,
          text: row.name,
          priority:
            shape.id === selectedConstituencyId?.toUpperCase() ||
            (hovered?.kind === "constituency" && hovered.id === shape.id),
          priorityRank:
            shape.id === selectedConstituencyId?.toUpperCase()
              ? 0
              : hovered?.kind === "constituency" && hovered.id === shape.id
                ? 2
                : undefined,
        };
      })
      .filter((row): row is MapLabelCandidate => row != null);
    return layoutMapLabels(candidates, {
      viewport,
      baseFontSize: 10,
      smallFontSize: 8.5,
      padding: 2,
    });
  }, [
    constituencyMeta,
    districtLabelShapes,
    hovered,
    selectedConstituencyId,
    selectedProvinceId,
    viewport,
  ]);

  function handleResetView() {
    const target = selectedConstituencyShape?.bounds ?? selectedProvinceShape?.bounds;
    if (selectedProvinceId && target) {
      focusBounds(target, {
        padding: selectedConstituencyId ? 50 : 28,
        maxZoom: selectedConstituencyId ? 7 : 4.5,
      });
      return;
    }
    resetView();
  }

  function handleProvinceKey(event: React.KeyboardEvent<SVGPathElement>, id: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectProvince(id);
    }
  }

  function handleConstituencyKey(event: React.KeyboardEvent<SVGPathElement>, id: string) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectConstituency(id);
    }
  }

  if (failed) {
    return (
      <div className="flex h-[420px] w-full flex-col items-center justify-center gap-3 rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-map-bg)] p-6 text-center text-sm text-[var(--lr-muted)] lg:h-[590px]">
        <p>The Assembly map could not be loaded.</p>
        <button
          type="button"
          className="lr-btn lr-btn-sm"
          onClick={() => {
            setFailed(false);
            setProvinceGeo(null);
            setConstituencyGeo(null);
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!provinceGeo || !constituencyGeo || !projection) {
    return (
      <div
        className="flex h-[420px] w-full items-center justify-center rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-map-bg)] text-sm text-[var(--lr-muted)] lg:h-[590px]"
        aria-busy="true"
      >
        Loading the Assembly map
      </div>
    );
  }

  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-map-bg)] sm:h-[500px] lg:h-[590px]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        className="h-full w-full"
        preserveAspectRatio="xMidYMid meet"
        style={{ touchAction: "none", cursor: map.dragging ? "grabbing" : "grab" }}
        aria-label={
          selectedConstituencyId
            ? "Map focused on the selected Assembly district"
            : selectedProvinceId
              ? "Map focused on the selected region and its districts"
              : "Map of the 21 regions of Terena coloured by leading Assembly party"
        }
        {...handlers}
      >
        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
          {provinceShapes.map((shape) => {
            const isSelected = shape.id === selectedProvinceId?.toUpperCase();
            const isHovered =
              hovered?.kind === "province" && hovered.id === shape.id && !selectedProvinceId;
            const political = provincePolitical.get(shape.id);
            const fill = political?.color ?? "var(--lr-surface-subtle)";
            const sentence = politicalSentence(political);
            return (
              <path
                key={`province-${shape.id}`}
                d={shape.d}
                fill={fill}
                fillOpacity={selectedProvinceId && !isSelected ? 0.3 : isHovered ? 0.96 : 0.88}
                stroke={
                  isSelected || isHovered
                    ? "var(--lr-accent-ink)"
                    : "var(--lr-map-stroke, var(--lr-card-border))"
                }
                strokeWidth={isSelected ? 2.4 : isHovered ? 1.6 : 0.8}
                strokeOpacity={selectedProvinceId && !isSelected ? 0.45 : 1}
                vectorEffect="non-scaling-stroke"
                style={{
                  cursor: "pointer",
                  outline: "none",
                  transition: "fill-opacity 160ms ease",
                }}
                role="button"
                tabIndex={0}
                aria-label={`Region: ${provinceName.get(shape.id) ?? shape.id}${sentence ? `. ${sentence}` : ""}. Select region.`}
                onMouseEnter={() => setHovered({ kind: "province", id: shape.id })}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered({ kind: "province", id: shape.id })}
                onBlur={() => setHovered(null)}
                onClick={() => {
                  if (map.wasDrag()) return;
                  setHovered(null);
                  onSelectProvince(shape.id);
                }}
                onKeyDown={(event) => handleProvinceKey(event, shape.id)}
              />
            );
          })}

          {interactiveConstituencies
            ? constituencyShapes
                .filter(
                  (shape) =>
                    associatedIds.has(shape.id) ||
                    shape.id === selectedConstituencyId?.toUpperCase()
                )
                .map((shape) => {
                  const row = constituencyMeta.get(shape.id);
                  if (!row) return null;
                  const isSelected = shape.id === selectedConstituencyId?.toUpperCase();
                  const isHovered = hovered?.kind === "constituency" && hovered.id === shape.id;
                  const filled = memberSeatsByConstituency.get(row.id) ?? 0;
                  const political = districtPolitical.get(row.id);
                  const fill = political?.color ?? "var(--lr-surface)";
                  const sentence = politicalSentence(political);
                  return (
                    <path
                      key={`district-${shape.id}`}
                      d={shape.d}
                      fill={fill}
                      fillOpacity={
                        selectedConstituencyId && !isSelected
                          ? 0.4
                          : isSelected
                            ? 1
                            : isHovered
                              ? 0.96
                              : 0.86
                      }
                      stroke={
                        isSelected || isHovered
                          ? "var(--lr-accent-ink)"
                          : "var(--lr-map-stroke, #121a33)"
                      }
                      strokeWidth={isSelected ? 2.8 : isHovered ? 1.8 : 0.9}
                      strokeOpacity={selectedConstituencyId && !isSelected ? 0.55 : 0.95}
                      vectorEffect="non-scaling-stroke"
                      style={{
                        cursor: "pointer",
                        outline: "none",
                        transition: "fill-opacity 160ms ease",
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`District: ${row.name}. ${filled} of ${row.seats} seats filled.${sentence ? ` ${sentence}.` : ""} Select district.`}
                      onMouseEnter={() => setHovered({ kind: "constituency", id: shape.id })}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered({ kind: "constituency", id: shape.id })}
                      onBlur={() => setHovered(null)}
                      onClick={() => {
                        if (map.wasDrag()) return;
                        setHovered(null);
                        onSelectConstituency(row.id);
                      }}
                      onKeyDown={(event) => handleConstituencyKey(event, row.id)}
                    />
                  );
                })
            : null}

          {provinceLabels
            .filter((placement) => placement.show)
            .map((placement) => (
              <text
                key={`label-${placement.id}`}
                x={placement.x}
                y={placement.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={placement.fontSize / viewport.scale}
                fontWeight={650}
                fill="var(--lr-map-label, #ffffff)"
                stroke="var(--lr-map-label-halo, #0b1930)"
                strokeWidth={2.4 / viewport.scale}
                paintOrder="stroke"
                style={{ pointerEvents: "none", userSelect: "none", outline: "none" }}
              >
                {placement.text}
              </text>
            ))}

          {districtLabels
            .filter((placement) => placement.show)
            .map((placement) => (
              <text
                key={`district-label-${placement.id}`}
                x={placement.x}
                y={placement.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={placement.fontSize / viewport.scale}
                fontWeight={650}
                fill="var(--lr-map-label, #ffffff)"
                stroke="var(--lr-map-label-halo, #0b1930)"
                strokeWidth={2.2 / viewport.scale}
                paintOrder="stroke"
                style={{ pointerEvents: "none", userSelect: "none", outline: "none" }}
              >
                {placement.text}
              </text>
            ))}
        </g>
      </svg>

      <div className="pointer-events-none absolute left-3 top-3 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-2">
        {selectedProvinceId ? (
          <button
            type="button"
            className="lr-btn lr-btn-sm pointer-events-auto"
            onClick={selectedConstituencyId ? onBackToRegion : onBackToNation}
          >
            {selectedConstituencyId ? "Back to region" : "National view"}
          </button>
        ) : null}
      </div>

      <div className="pointer-events-none absolute right-3 top-3 z-10">
        <MapZoomControls
          scale={map.scale}
          minZoom={1}
          maxZoom={7}
          onZoomIn={map.zoomIn}
          onZoomOut={map.zoomOut}
          onReset={handleResetView}
        />
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className="rounded-full border border-[var(--lr-card-border)] bg-[var(--lr-card)]/90 px-3 py-1 font-medium text-[var(--lr-ink)] shadow-sm backdrop-blur-sm"
          aria-live="polite"
        >
          {hoveredText ??
            (selectedConstituencyId
              ? "Selected district outlined"
              : selectedProvinceId
                ? "Select a district inside the region"
                : "Select a region to open its districts")}
        </span>
        {isZoomed ? (
          <span className="rounded-full border border-[var(--lr-card-border)] bg-[var(--lr-card)]/90 px-2.5 py-1 font-medium text-[var(--lr-muted)] shadow-sm backdrop-blur-sm">
            {selectedConstituencyId
              ? "District focus"
              : selectedProvinceId
                ? "Region focus"
                : "Zoomed view"}
          </span>
        ) : null}
      </div>
    </div>
  );
}
