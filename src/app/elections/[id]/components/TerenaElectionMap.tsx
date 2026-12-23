"use client";

import React, { useEffect, useMemo, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { TER_ATLAS } from "@/lib/countries/ter/atlas";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";

const W = 660;
const H = 626;
const PAD = 18;

type GeoFeature = {
  type: "Feature";
  id?: string;
  properties?: { id?: string };
  geometry: unknown;
};
type GeoCollection = { type: "FeatureCollection"; features: GeoFeature[] };

interface TerenaElectionMapProps {
  electionType: string;
  /** Province id or constituency id that the race belongs to, when any. */
  state?: string | null;
  regionName?: string | null;
}

function featureId(f: GeoFeature): string {
  return String(f.properties?.id ?? f.id ?? "");
}

/**
 * Neutral map for a Terena election. Official province and constituency
 * boundaries only: it never paints a region with results the race does not
 * record. Presidential contests are one national ranked ballot, so no
 * provincial totals exist to shade.
 */
export function TerenaElectionMap({ electionType, state, regionName }: TerenaElectionMapProps) {
  const wantsConstituencies =
    electionType === "terAssembly" || electionType === "special_terAssembly";
  const [provinces, setProvinces] = useState<GeoCollection | null>(null);
  const [constituencies, setConstituencies] = useState<GeoCollection | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/maps/ter-provinces.json", { cache: "force-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("provinces"))))
      .then((g: GeoCollection) => live && setProvinces(g))
      .catch(() => live && setFailed(true));
    if (wantsConstituencies) {
      fetch("/maps/ter-constituencies.json", { cache: "force-cache" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("constituencies"))))
        .then((g: GeoCollection) => live && setConstituencies(g))
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [wantsConstituencies]);

  const view = useMemo(() => {
    if (!provinces?.features?.length) return null;
    const projection = geoMercator().fitExtent(
      [
        [PAD, PAD],
        [W - PAD, H - PAD],
      ],
      provinces as never
    );
    const path = geoPath(projection);
    const provinceShapes = provinces.features.map((f) => {
      const id = featureId(f);
      return {
        id,
        name: TER_ATLAS.provinces.find((p) => p.id === id)?.name ?? id,
        d: path(f as never) ?? "",
      };
    });
    const constituencyShapes = (constituencies?.features ?? []).map((f) => {
      const id = featureId(f);
      return {
        id,
        name: TER_ATLAS.constituencies.find((c) => c.id === id)?.name ?? id,
        d: path(f as never) ?? "",
      };
    });
    return { provinceShapes, constituencyShapes };
  }, [provinces, constituencies]);

  if (failed) return null;
  if (!view) {
    return (
      <div
        className="rounded-xl border border-card-border bg-card p-4 text-body-sm text-muted"
        aria-busy="true"
      >
        Loading Terena map…
      </div>
    );
  }

  const isNationalPresident =
    electionType === "presidential" ||
    electionType === "president" ||
    electionType === "special_president";
  const isGovernor = electionType === "governor";
  const selectedProvince = isGovernor ? (state ?? null) : null;
  const selectedConstituency = wantsConstituencies ? (state ?? null) : null;

  let note: string;
  if (isNationalPresident) {
    note =
      "Terena presidential contests use one national ranked ballot. This map shows the 21 provinces; no provincial vote totals are recorded.";
  } else if (wantsConstituencies) {
    note = selectedConstituency
      ? `48 constituencies elect the 420-member National Assembly. Showing ${regionName ?? "the constituency"} and all constituency boundaries. No district-level polling is recorded for this contest.`
      : "48 constituencies elect the 420-member National Assembly. No district-level polling is recorded for this contest.";
  } else if (isGovernor) {
    note =
      "Provincial governors are elected by ranked-choice vote in a single province. This map shows the province and its neighbours; no provincial sub-region totals are recorded.";
  } else {
    note = "Official Terena boundaries. No regional vote totals are recorded for this contest.";
  }

  return (
    <section
      className="rounded-xl border border-card-border bg-card p-4"
      aria-label="Terena election map"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-body font-semibold text-foreground">
          {wantsConstituencies
            ? "Terena constituencies"
            : selectedProvince
              ? `Province of ${regionName ?? selectedProvince}`
              : "Terena provinces"}
        </h2>
        {selectedProvince && regionName && (
          <span className="text-body-sm text-muted">{regionName}</span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto h-auto w-full max-w-[520px]"
        role="img"
        aria-label="Map of Terena"
      >
        {view.provinceShapes.map((p) => {
          const selected = selectedProvince === p.id;
          return (
            <path
              key={p.id}
              d={p.d}
              fill={
                selected
                  ? "var(--primary, #2563eb)"
                  : isNationalPresident || selectedProvince
                    ? "var(--card-elevated, #e5e7eb)"
                    : "var(--card-elevated, #e5e7eb)"
              }
              fillOpacity={selected ? 0.4 : 0.85}
              stroke="var(--card-border, #9ca3af)"
              strokeWidth={selected ? 1.6 : 0.7}
              vectorEffect="non-scaling-stroke"
            >
              <title>{p.name}</title>
            </path>
          );
        })}
        {wantsConstituencies &&
          view.constituencyShapes.map((c) => {
            const selected = selectedConstituency === c.id;
            return (
              <path
                key={c.id}
                d={c.d}
                fill={selected ? "var(--primary, #2563eb)" : "transparent"}
                fillOpacity={selected ? 0.45 : 0}
                stroke={selected ? "var(--primary, #2563eb)" : "var(--card-border, #6b7280)"}
                strokeWidth={selected ? 1.8 : 0.7}
                vectorEffect="non-scaling-stroke"
                pointerEvents="all"
              >
                <title>{c.name}</title>
              </path>
            );
          })}
      </svg>
      <p className="mt-2 text-body-sm text-muted">{note}</p>
    </section>
  );
}

export function isTerenaElectionCountry(countryId: string | null | undefined): boolean {
  return isTerenaCountry(countryId);
}
