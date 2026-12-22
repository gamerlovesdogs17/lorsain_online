"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RegionMapPaths, type RegionMapData } from "@/components/RegionMapPaths";
import type { ReferenceAtlas } from "@/lib/maps/rules/referenceAtlas";
import {
  formatLorsainCompact,
  formatLorsainNumber,
  formatLorsainPercent,
} from "@/lib/currency/lorsainCurrency";
import { ECONOMY_LEGEND_GRADIENT, economyColor } from "@/lib/maps/economyColor";

export type AtlasPartySeat = {
  partyId: string;
  partyName: string;
  partyColor: string;
  seats: number;
};

export type AtlasOverlayData = {
  partyColors: Record<string, string>;
  partyNames: Record<string, string>;
  constituencyPartySeats: Record<string, Record<string, number>>;
  provincePartySeats: Record<string, Record<string, number>>;
  provinceEconomy: Record<
    string,
    {
      conditions?: number;
      employment?: number;
      housing?: number;
      character?: string;
      outputTrn?: number;
    }
  >;
  districtEconomy: Record<
    string,
    {
      status: "estimate" | "direct" | "unavailable";
      outputTrn: number | null;
      conditionsIndex: number | null;
      employmentIndex: number | null;
      housingIndex: number | null;
      unavailableReason?: string;
    }
  >;
  economyReference: {
    nationalOutputTrn: number;
    outputReferenceDate: string;
    live?: boolean;
    liveTurn?: number | null;
  };
  nationalPartyTotals: AtlasPartySeat[];
  provenance: {
    worldLabel: string | null;
    turn: number | null;
    assemblyLive: boolean;
    assemblySeats: number;
    electionDate: string;
    economyAsOf: string;
    economyLive?: boolean;
    economyLiveTurn?: number | null;
    geographyReferenceDate: string;
  };
};

type Layer = "provinces" | "constituencies";
type Overlay = "political" | "strength" | "population" | "economy";

const OVERLAYS: Array<{ id: Overlay; label: string; help: string; source: string }> = [
  {
    id: "political",
    label: "Party strength",
    help: "Leading party in each district or region",
    source: "Opening 2026 Assembly election district results (historical reference layer)",
  },
  {
    id: "strength",
    label: "Representation",
    help: "Seats held by the leading party",
    source: "Opening 2026 Assembly election district results (historical reference layer)",
  },
  {
    id: "population",
    label: "Population",
    help: "Resident population",
    source: "Terena geography reference population",
  },
  {
    id: "economy",
    label: "Economy",
    help: "2028 reference conditions; district values are estimates from regional data",
    source: "Historical reference conditions, not live",
  },
];

function partyColor(overlay: AtlasOverlayData, id: string): string {
  return overlay.partyColors[id] ?? "#777777";
}

function partyName(overlay: AtlasOverlayData, id: string): string {
  return overlay.partyNames[id] ?? id.replace("PARTY_", "");
}

function leadingParty(
  seats: Record<string, number> | undefined
): { id: string; seats: number; total: number } | null {
  if (!seats) return null;
  let bestId = "";
  let bestSeats = 0;
  let total = 0;
  for (const [id, value] of Object.entries(seats)) {
    total += value;
    if (value > bestSeats) {
      bestSeats = value;
      bestId = id;
    }
  }
  return bestId ? { id: bestId, seats: bestSeats, total } : null;
}

function populationColor(population: number, max: number): string {
  const ratio = Math.max(0, Math.min(1, population / max));
  const light = Math.round(66 - ratio * 34);
  return `hsl(208 72% ${light}%)`;
}

export function AtlasExplorer({
  atlas,
  overlay,
  initialLayer = "provinces",
}: {
  atlas: ReferenceAtlas;
  overlay: AtlasOverlayData;
  initialLayer?: Layer;
}) {
  const [layer, setLayer] = useState<Layer>(initialLayer);
  const [activeOverlay, setActiveOverlay] = useState<Overlay>("political");
  const [selectedId, setSelectedId] = useState(
    (initialLayer === "provinces" ? atlas.provinces : atlas.constituencies)[0]?.id ?? ""
  );
  const [focusRegionId, setFocusRegionId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const rows = layer === "provinces" ? atlas.provinces : atlas.constituencies;
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0];
  const district =
    layer === "constituencies"
      ? atlas.constituencies.find((row) => row.id === selected?.id)
      : undefined;
  const provinceName = new Map(atlas.provinces.map((province) => [province.id, province.name]));
  const maxPopulation = Math.max(...rows.map((row) => row.population), 1);
  const overlayInfo = OVERLAYS.find((item) => item.id === activeOverlay) ?? OVERLAYS[0];
  const economyLive = overlay.provenance.economyLive === true;
  const overlayHelp =
    activeOverlay === "economy" && economyLive
      ? "Live provisional background economy; district values are estimates from regional data"
      : overlayInfo.help;
  const overlaySource =
    activeOverlay === "economy" && economyLive
      ? "Live provisional background model at turn " +
        (overlay.provenance.economyLiveTurn ?? overlay.provenance.turn ?? "current") +
        ", not observed statistics"
      : overlayInfo.source;
  const historicalOverlay =
    activeOverlay === "political" ||
    activeOverlay === "strength" ||
    (activeOverlay === "economy" && !economyLive);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => row.name.toLowerCase().includes(needle));
  }, [rows, query]);

  const PAGE_SIZE = 24;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const tableRows = filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const regionData = useMemo<Record<string, RegionMapData>>(() => {
    return Object.fromEntries(
      rows.map((row) => {
        const seats =
          layer === "constituencies"
            ? overlay.constituencyPartySeats[row.id]
            : overlay.provincePartySeats[row.id];
        const leader = leadingParty(seats);
        let color = "var(--lr-surface-muted, #2b3035)";
        if (activeOverlay === "political" && leader) {
          color = partyColor(overlay, leader.id);
        } else if (activeOverlay === "strength" && leader) {
          const strength = leader.total > 0 ? leader.seats / leader.total : 0;
          color = `color-mix(in srgb, ${partyColor(overlay, leader.id)} ${Math.round(45 + strength * 55)}%, #13233d)`;
        } else if (activeOverlay === "population") {
          color = populationColor(row.population, maxPopulation);
        } else if (activeOverlay === "economy") {
          color =
            layer === "provinces"
              ? economyColor(overlay.provinceEconomy[row.id]?.conditions)
              : economyColor(overlay.districtEconomy[row.id]?.conditionsIndex ?? undefined);
        }
        const tooltip = [
          row.name,
          `${formatLorsainNumber(row.population)} residents`,
          ...(district ? [`${district.seats} Assembly seats`] : []),
          ...(leader
            ? [
                `Leading (2026 opening election): ${partyName(overlay, leader.id)} (${leader.seats}/${leader.total})`,
              ]
            : []),
        ];
        if (activeOverlay === "economy") {
          if (layer === "provinces") {
            const economy = overlay.provinceEconomy[row.id];
            tooltip.push(
              economy?.conditions != null
                ? economyLive
                  ? `Live conditions index: ${formatLorsainNumber(economy.conditions, 1)} (provisional model)`
                  : `2028 reference conditions index: ${formatLorsainNumber(economy.conditions, 1)}`
                : "Regional economy reference unavailable",
              ...(economy?.outputTrn != null
                ? [
                    economyLive
                      ? `Regional background output: ${formatLorsainCompact(economy.outputTrn)} (provisional model)`
                      : `Regional reference output: ${formatLorsainCompact(economy.outputTrn)}`,
                  ]
                : [])
            );
          } else {
            const estimate = overlay.districtEconomy[row.id];
            if (estimate?.status === "unavailable" || estimate?.conditionsIndex == null) {
              tooltip.push("Estimated district economy unavailable");
            } else {
              tooltip.push(
                `Estimated conditions index: ${formatLorsainNumber(estimate.conditionsIndex, 1)} (estimated from regional data)`,
                ...(estimate.outputTrn != null
                  ? [
                      `Estimated annual output: ${formatLorsainCompact(estimate.outputTrn)} (estimate)`,
                    ]
                  : [])
              );
            }
          }
        }
        return [row.id, { label: row.name, color, tooltip }];
      })
    );
  }, [rows, layer, activeOverlay, overlay, maxPopulation, district, economyLive]);

  const selectedSeats =
    selected &&
    (layer === "constituencies"
      ? overlay.constituencyPartySeats[selected.id]
      : overlay.provincePartySeats[selected.id]);
  const selectedLeader = leadingParty(selectedSeats);
  const selectedEconomy =
    selected && layer === "provinces" ? overlay.provinceEconomy[selected.id] : undefined;
  const selectedDistrictEconomy =
    selected && layer === "constituencies" ? overlay.districtEconomy[selected.id] : undefined;
  const liveChamberTotal = overlay.nationalPartyTotals.reduce((sum, party) => sum + party.seats, 0);

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">National atlas · Terena geography</p>
              <h1 className="lr-title mt-1">The Republic of Terena</h1>
              <p className="lr-lede mt-2">
                The original Lorsain map: {atlas.provinces.length} regions and{" "}
                {atlas.constituencies.length} Assembly districts. Select any area for population,
                representation, party strength and regional conditions.
              </p>
            </div>
            <dl className="grid shrink-0 grid-cols-3 gap-5 border-t border-[var(--lr-divider)] pt-4 text-center md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <div>
                <dt className="lr-label">Residents</dt>
                <dd className="mt-1 text-[1.25rem] font-semibold tabular-nums">
                  {formatLorsainNumber(atlas.population)}
                </dd>
              </div>
              <div>
                <dt className="lr-label">Regions</dt>
                <dd className="mt-1 text-[1.25rem] font-semibold tabular-nums">
                  {atlas.provinces.length}
                </dd>
              </div>
              <div>
                <dt className="lr-label">Districts</dt>
                <dd className="mt-1 text-[1.25rem] font-semibold tabular-nums">
                  {atlas.constituencies.length}
                </dd>
              </div>
            </dl>
          </div>
          {overlay.provenance.worldLabel ? (
            <p className="lr-meta mt-4">
              World clock: {overlay.provenance.worldLabel}
              {overlay.provenance.turn != null ? ` · Turn ${overlay.provenance.turn}` : ""}
            </p>
          ) : null}
        </header>

        <div className="flex flex-wrap items-center gap-2">
          <div className="lr-tabs" role="group" aria-label="Map layer">
            {(["provinces", "constituencies"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className="lr-tab"
                aria-pressed={layer === option}
                onClick={() => {
                  setLayer(option);
                  setFocusRegionId(null);
                  setPage(1);
                  setSelectedId(
                    (option === "provinces" ? atlas.provinces : atlas.constituencies)[0]?.id ?? ""
                  );
                }}
              >
                {option === "provinces"
                  ? `${atlas.provinces.length} regions`
                  : `${atlas.constituencies.length} districts`}
              </button>
            ))}
          </div>
          <div className="lr-tabs" role="group" aria-label="Overlay">
            {OVERLAYS.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.help}
                className="lr-tab"
                aria-pressed={activeOverlay === item.id}
                onClick={() => setActiveOverlay(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lr-split mt-4">
          <div className="lr-card overflow-hidden p-3">
            <div
              className="relative overflow-hidden rounded bg-[var(--lr-surface-subtle)]"
              style={{ aspectRatio: "720 / 520" }}
            >
              <RegionMapPaths
                key={layer}
                geoUrl={layer === "provinces" ? atlas.provinceGeoUrl : atlas.constituencyGeoUrl}
                width={720}
                height={520}
                regionData={regionData}
                labels={Object.fromEntries(rows.map((row) => [row.id, row.name]))}
                smallLabelIds={
                  new Set(
                    layer === "provinces"
                      ? ["FDV", "P06", "P08", "P07"]
                      : atlas.constituencies.map((row) => row.id)
                  )
                }
                minLabelArea={layer === "constituencies" ? 520 : undefined}
                selectedId={selected?.id ?? null}
                focusRegionId={focusRegionId}
                focusPadding={36}
                zoomable
                minZoom={1}
                maxZoom={layer === "constituencies" ? 8 : 5}
                onRegionClick={(id) => setSelectedId(id)}
                ariaLabel={
                  layer === "provinces"
                    ? "Map of the 21 regions of Terena"
                    : "Map of the 48 Assembly districts of Terena"
                }
              />
            </div>
            {activeOverlay === "economy" ? (
              <div
                className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-[0.74rem] text-[var(--lr-muted)]"
                aria-label="Economy colour legend"
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-28 rounded-full"
                    style={{ background: ECONOMY_LEGEND_GRADIENT }}
                  />
                  <span>
                    {economyLive
                      ? "Conditions index: 100 is the opening baseline; lower is weaker and higher is stronger"
                      : "Index 92 or lower (weaker) to 106 or higher (stronger); 100 baseline"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: "var(--lr-surface-muted, #2b3035)" }}
                  />
                  Estimate unavailable
                </span>
                <span>
                  {economyLive
                    ? "Latest provisional background turn. District output estimates add up to "
                    : "Reference index 100 = January 2028 baseline. District output estimates add up to "}
                  {formatLorsainCompact(overlay.economyReference.nationalOutputTrn)}.
                </span>
              </div>
            ) : null}
            <div className="mt-2 flex flex-wrap items-start justify-between gap-2 px-1 text-[0.74rem] text-[var(--lr-muted)]">
              <span>
                Scroll or pinch to zoom, drag to pan. {overlayHelp}.{" "}
                <span className={historicalOverlay ? "font-semibold" : ""}>{overlaySource}.</span>
              </span>
              <span>Original Lorsain boundaries · reference date {atlas.referenceDate}</span>
            </div>
          </div>

          <aside className="space-y-4">
            <section className="lr-card lr-card-pad" aria-live="polite">
              <div className="lr-field">
                <label htmlFor="atlas-search" className="lr-field-label">
                  Find a region or district
                </label>
                <input
                  id="atlas-search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by name"
                  className="lr-input !h-9 !min-h-0"
                />
              </div>
              <label htmlFor="atlas-select" className="sr-only">
                Selected area
              </label>
              <select
                id="atlas-select"
                value={selected?.id ?? ""}
                onChange={(event) => {
                  setSelectedId(event.target.value);
                  setFocusRegionId(event.target.value);
                }}
                className="lr-select mt-2 !h-9 !min-h-0"
              >
                {filteredRows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>

              {selected ? (
                <div className="mt-4 border-t border-[var(--lr-divider)] pt-4">
                  <p className="lr-kicker">{layer === "provinces" ? "Region" : "District"}</p>
                  <h2 className="mt-0.5 text-[1.35rem] font-semibold leading-tight">
                    {selected.name}
                  </h2>
                  <dl className="mt-3 text-sm">
                    <div className="lr-kv">
                      <dt>Resident population</dt>
                      <dd>{formatLorsainNumber(selected.population)}</dd>
                    </div>
                    <div className="lr-kv">
                      <dt>Assembly seats</dt>
                      <dd>{district ? district.seats : "Set by overlapping districts"}</dd>
                    </div>
                  </dl>

                  {selectedSeats && Object.keys(selectedSeats).length > 0 ? (
                    <div className="mt-4">
                      <p className="lr-label">2026 opening election result</p>
                      <ul className="mt-2 space-y-1.5">
                        {Object.entries(selectedSeats)
                          .filter(([, seats]) => seats > 0)
                          .sort((a, b) => b[1] - a[1])
                          .map(([id, seats]) => (
                            <li
                              key={id}
                              className="flex items-center justify-between gap-3 text-sm"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ background: partyColor(overlay, id) }}
                                />
                                <span className="truncate">{partyName(overlay, id)}</span>
                              </span>
                              <span className="tabular-nums text-[var(--lr-muted)]">
                                {seats} seats
                              </span>
                            </li>
                          ))}
                      </ul>
                      {selectedLeader ? (
                        <p className="mt-2 text-xs text-[var(--lr-muted)]">
                          Largest delegation (2026 opening election):{" "}
                          <strong style={{ color: partyColor(overlay, selectedLeader.id) }}>
                            {partyName(overlay, selectedLeader.id)}
                          </strong>
                        </p>
                      ) : null}
                      <p className="mt-1.5 text-[0.72rem] text-[var(--lr-muted)]">
                        Historical reference layer from the 2026 election; it is not the live
                        chamber state.
                      </p>
                    </div>
                  ) : null}

                  {district ? (
                    <p className="mt-4 text-xs leading-relaxed text-[var(--lr-muted)]">
                      Covers {district.provinceIds.map((id) => provinceName.get(id)).join(", ")}.
                    </p>
                  ) : null}

                  {selectedEconomy ? (
                    <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                      <p className="lr-label">
                        {economyLive
                          ? "Regional background economy (live provisional model)"
                          : "Opening 2028 regional conditions"}
                      </p>
                      <dl className="mt-2 text-sm">
                        {[
                          ["Conditions index", selectedEconomy.conditions],
                          ["Employment index", selectedEconomy.employment],
                          ["Housing index", selectedEconomy.housing],
                        ].map(([label, value]) => (
                          <div key={String(label)} className="lr-kv">
                            <dt>{label}</dt>
                            <dd>
                              {value != null ? formatLorsainNumber(Number(value), 1) : "No data"}
                            </dd>
                          </div>
                        ))}
                        {selectedEconomy.outputTrn != null ? (
                          <div className="lr-kv">
                            <dt>
                              {economyLive
                                ? "Regional background output"
                                : "Regional reference output"}
                            </dt>
                            <dd>{formatLorsainCompact(selectedEconomy.outputTrn)}</dd>
                          </div>
                        ) : null}
                      </dl>
                      {selectedEconomy.character ? (
                        <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                          {selectedEconomy.character}
                        </p>
                      ) : null}
                      <p className="mt-1.5 text-[0.72rem] text-[var(--lr-muted)]">
                        {economyLive
                          ? `Provisional background model at turn ${overlay.provenance.economyLiveTurn ?? overlay.provenance.turn ?? "current"}. Conditions and output are modelled aggregates; employment and housing indices remain opening reference values.`
                          : `2028 opening scenario (${overlay.provenance.economyAsOf}); not a live statistic.`}
                      </p>
                    </div>
                  ) : null}

                  {layer === "constituencies" && activeOverlay === "economy" ? (
                    <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="lr-label">
                          {economyLive
                            ? "Estimated district economy (live provisional model)"
                            : "Estimated district economy (2028 reference)"}
                        </p>
                        <span className="lr-status lr-status-accent">
                          {selectedDistrictEconomy?.status === "direct"
                            ? "Direct district data"
                            : selectedDistrictEconomy?.status === "unavailable"
                              ? "Unavailable"
                              : "Estimate from regional data"}
                        </span>
                      </div>
                      {selectedDistrictEconomy?.status === "unavailable" ||
                      selectedDistrictEconomy?.conditionsIndex == null ? (
                        <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                          {selectedDistrictEconomy?.unavailableReason ??
                            "No regional economy reference covers this district, so no district estimate is shown."}
                        </p>
                      ) : (
                        <>
                          <dl className="mt-2 text-sm">
                            <div className="lr-kv">
                              <dt>Estimated annual output</dt>
                              <dd>
                                {selectedDistrictEconomy.outputTrn != null
                                  ? formatLorsainCompact(selectedDistrictEconomy.outputTrn)
                                  : "No data"}
                              </dd>
                            </div>
                            {selectedDistrictEconomy.outputTrn != null &&
                            overlay.economyReference.nationalOutputTrn > 0 ? (
                              <div className="lr-kv">
                                <dt>Share of national reference output</dt>
                                <dd>
                                  {formatLorsainPercent(
                                    (selectedDistrictEconomy.outputTrn /
                                      overlay.economyReference.nationalOutputTrn) *
                                      100,
                                    2
                                  )}
                                </dd>
                              </div>
                            ) : null}
                            {[
                              [
                                "Estimated conditions index",
                                selectedDistrictEconomy.conditionsIndex,
                              ],
                              [
                                "Estimated employment index",
                                selectedDistrictEconomy.employmentIndex,
                              ],
                              ["Estimated housing index", selectedDistrictEconomy.housingIndex],
                            ].map(([label, value]) => (
                              <div key={String(label)} className="lr-kv">
                                <dt>{label}</dt>
                                <dd>
                                  {value != null
                                    ? formatLorsainNumber(Number(value), 1)
                                    : "No data"}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </>
                      )}
                      <p className="mt-2 text-[0.72rem] leading-relaxed text-[var(--lr-muted)]">
                        {economyLive
                          ? "Estimated by applying live provisional regional background figures to this district's population shares."
                          : "Estimated by applying regional reference figures to this district's population shares."}
                        {district && district.provinceIds.length > 1
                          ? " This district crosses regional boundaries, so its estimate blends the regions it covers."
                          : ""}{" "}
                        These are estimates, not measured district statistics. District output
                        allocations add up to the national reference total.
                      </p>
                    </div>
                  ) : null}

                  {layer === "provinces" ? (
                    <div className="mt-4 border-t border-[var(--lr-divider)] pt-3">
                      <p className="lr-label">Cities and towns</p>
                      <ul className="mt-1.5 space-y-0.5 text-sm">
                        {atlas.cities
                          .filter((city) => city.provinceId === selected.id)
                          .map((city) => (
                            <li key={city.id}>
                              {city.name}
                              {city.capital ? (
                                <span className="lr-status lr-status-accent ml-2">Capital</span>
                              ) : null}
                            </li>
                          ))}
                      </ul>
                      {!atlas.cities.some((city) => city.provinceId === selected.id) ? (
                        <p className="text-xs text-[var(--lr-muted)]">
                          No recorded urban centre in the reference list.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            <section className="lr-card lr-card-pad">
              <div className="lr-row">
                <h2 className="lr-section-title">Current chamber</h2>
                <span className="lr-status lr-status-positive">Live</span>
              </div>
              <p className="lr-meta mt-1">
                {overlay.provenance.assemblyLive
                  ? `Elected officials · ${overlay.provenance.worldLabel ?? "current turn"}`
                  : "Elected officials record unavailable"}
              </p>
              {overlay.nationalPartyTotals.length > 0 ? (
                <>
                  <ul className="mt-3 space-y-2">
                    {overlay.nationalPartyTotals.map((party) => (
                      <li key={party.partyId}>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="flex items-center gap-2 font-medium">
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ background: party.partyColor }}
                            />
                            {party.partyName}
                          </span>
                          <span className="tabular-nums text-[var(--lr-muted)]">{party.seats}</span>
                        </div>
                        <div className="lr-bar-track mt-1">
                          <div
                            className="lr-bar-fill"
                            style={{
                              width: `${overlay.provenance.assemblySeats > 0 ? (party.seats / overlay.provenance.assemblySeats) * 100 : 0}%`,
                              background: party.partyColor,
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="lr-meta mt-3">
                    {liveChamberTotal} of {overlay.provenance.assemblySeats} seats filled.
                  </p>
                </>
              ) : (
                <p className="lr-empty mt-3">
                  Live representation is unavailable. Historical opening seat totals are not shown
                  as current membership.
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/assembly" className="lr-btn lr-btn-sm flex-1">
                  Open Assembly
                </Link>
                <Link href="/country/ter/map" className="lr-btn lr-btn-sm flex-1">
                  Reference map
                </Link>
              </div>
            </section>

            <section className="lr-card lr-card-pad">
              <h2 className="lr-section-title">Data sources</h2>
              <dl className="mt-2 text-xs leading-relaxed">
                <div className="border-b border-[var(--lr-divider)] py-2">
                  <dt className="font-semibold">Current representation</dt>
                  <dd className="text-[var(--lr-muted)]">
                    Live National Assembly record
                    {overlay.provenance.turn != null ? ` at turn ${overlay.provenance.turn}` : ""}.
                  </dd>
                </div>
                <div className="border-b border-[var(--lr-divider)] py-2">
                  <dt className="font-semibold">District party overlays</dt>
                  <dd className="text-[var(--lr-muted)]">
                    Assembly election of {overlay.provenance.electionDate}. Historical reference,
                    not live.
                  </dd>
                </div>
                <div className="border-b border-[var(--lr-divider)] py-2">
                  <dt className="font-semibold">Regional conditions</dt>
                  <dd className="text-[var(--lr-muted)]">
                    {economyLive
                      ? `Live provisional background model at turn ${overlay.provenance.economyLiveTurn ?? overlay.provenance.turn ?? "current"}. Modelled aggregates, not observed statistics.`
                      : `Reference conditions as of ${overlay.provenance.economyAsOf}. Historical, not live.`}
                  </dd>
                </div>
                <div className="border-b border-[var(--lr-divider)] py-2">
                  <dt className="font-semibold">District economy estimates</dt>
                  <dd className="text-[var(--lr-muted)]">
                    {economyLive
                      ? `Estimated from live provisional regional background output and conditions at turn ${overlay.provenance.economyLiveTurn ?? overlay.provenance.turn ?? "current"} using district population shares. Estimates only, not measured district statistics; district output allocations reconcile with regional and national totals.`
                      : `Estimated from regional reference conditions and output for ${overlay.economyReference.outputReferenceDate} using district population shares. Estimates only, not measured district statistics; district output allocations reconcile with regional and national reference totals.`}
                  </dd>
                </div>
                <div className="py-2">
                  <dt className="font-semibold">Boundaries and population</dt>
                  <dd className="text-[var(--lr-muted)]">
                    Terena geography, reference date {overlay.provenance.geographyReferenceDate}.
                  </dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>

        <section className="mt-5">
          <div className="lr-table-wrap lr-scroll">
            <table className="lr-table">
              <caption className="px-4 pt-4 text-left text-[1.02rem] font-semibold">
                {layer === "provinces"
                  ? `All ${atlas.provinces.length} regions`
                  : `All ${atlas.constituencies.length} districts`}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col" className="text-right">
                    Population
                  </th>
                  <th scope="col" className="text-right">
                    Seats
                  </th>
                  <th scope="col">Largest party (2026 opening election)</th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map((row) => {
                  const seats =
                    layer === "constituencies"
                      ? overlay.constituencyPartySeats[row.id]
                      : overlay.provincePartySeats[row.id];
                  const leader = leadingParty(seats);
                  return (
                    <tr
                      key={row.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedId(row.id)}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          className="lr-link text-left"
                          onClick={() => {
                            setSelectedId(row.id);
                            setFocusRegionId(row.id);
                          }}
                        >
                          {row.name}
                        </button>
                      </th>
                      <td className="text-right tabular-nums">
                        {formatLorsainNumber(row.population)}
                      </td>
                      <td className="text-right tabular-nums">
                        {layer === "constituencies"
                          ? ((row as { seats?: number }).seats ?? "Not recorded")
                          : "Per district"}
                      </td>
                      <td>
                        {leader ? (
                          <span className="inline-flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: partyColor(overlay, leader.id) }}
                            />
                            {partyName(overlay, leader.id)}
                          </span>
                        ) : (
                          <span className="text-[var(--lr-muted)]">No data</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pageCount > 1 ? (
            <div className="mt-3 flex items-center justify-between gap-2">
              <p className="lr-meta">
                Page {currentPage} of {pageCount} · {filteredRows.length} areas
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="lr-btn lr-btn-sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="lr-btn lr-btn-sm"
                  disabled={currentPage >= pageCount}
                  onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
