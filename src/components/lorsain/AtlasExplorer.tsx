"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RegionMapPaths, type RegionMapData } from "@/components/RegionMapPaths";
import type { ReferenceAtlas } from "@/lib/maps/rules/referenceAtlas";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";

export type AtlasPartySeat = { partyId: string; partyName: string; partyColor: string; seats: number };

export type AtlasOverlayData = {
  partyColors: Record<string, string>;
  constituencyPartySeats: Record<string, Record<string, number>>;
  provincePartySeats: Record<string, Record<string, number>>;
  provinceEconomy: Record<string, { conditions?: number; employment?: number; housing?: number; character?: string }>;
  nationalPartyTotals: AtlasPartySeat[];
};

type Layer = "provinces" | "constituencies";
type Overlay = "political" | "strength" | "population" | "economy";

const OVERLAYS: Array<{ id: Overlay; label: string; help: string }> = [
  { id: "political", label: "Party strength", help: "Leading party in each district or region" },
  { id: "strength", label: "Representation", help: "Seats held by the leading party" },
  { id: "population", label: "Population", help: "Canonical resident population" },
  { id: "economy", label: "Economy", help: "Regional conditions index" },
];

function partyColor(overlay: AtlasOverlayData, id: string): string {
  return overlay.partyColors[id] ?? "#5a7d8c";
}

function leadingParty(seats: Record<string, number> | undefined): { id: string; seats: number; total: number } | null {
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
  const lightness = 24 + ratio * 34;
  return `hsl(211 44% ${lightness}%)`;
}

function economyColor(index: number | undefined): string {
  if (index == null) return "#2d4158";
  const clamped = Math.max(88, Math.min(112, index));
  const ratio = (clamped - 88) / 24;
  const hue = 8 + ratio * 138;
  return `hsl(${hue} 42% 36%)`;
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
  const [selectedId, setSelectedId] = useState(atlas[initialLayer][0]?.id ?? "");
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState("");

  const rows = layer === "provinces" ? atlas.provinces : atlas.constituencies;
  const selected = rows.find((row) => row.id === selectedId) ?? rows[0];
  const district =
    layer === "constituencies" ? atlas.constituencies.find((row) => row.id === selected?.id) : undefined;
  const provinceName = new Map(atlas.provinces.map((province) => [province.id, province.name]));
  const maxPopulation = Math.max(...rows.map((row) => row.population), 1);

  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => row.name.toLowerCase().includes(needle) || row.id.toLowerCase().includes(needle));
  }, [rows, query]);

  const regionData = useMemo<Record<string, RegionMapData>>(() => {
    return Object.fromEntries(
      rows.map((row) => {
        const seats =
          layer === "constituencies"
            ? overlay.constituencyPartySeats[row.id]
            : overlay.provincePartySeats[row.id];
        const leader = leadingParty(seats);
        let color = "#315f92";
        if (activeOverlay === "political" && leader) {
          color = partyColor(overlay, leader.id);
        } else if (activeOverlay === "strength" && leader) {
          const strength = leader.total > 0 ? leader.seats / leader.total : 0;
          color = `color-mix(in srgb, ${partyColor(overlay, leader.id)} ${Math.round(45 + strength * 55)}%, #0f1a2a)`;
        } else if (activeOverlay === "population") {
          color = populationColor(row.population, maxPopulation);
        } else if (activeOverlay === "economy") {
          color =
            layer === "provinces"
              ? economyColor(overlay.provinceEconomy[row.id]?.conditions)
              : "#3d6fa8";
        }
        const tooltip = [
          row.name,
          `${formatLorsainNumber(row.population)} residents`,
          ...(district ? [`${district.seats} Assembly seats`] : []),
          ...(leader
            ? [`Leading: ${overlay.nationalPartyTotals.find((p) => p.partyId === leader.id)?.partyName ?? leader.id} (${leader.seats}/${leader.total})`]
            : []),
        ];
        return [row.id, { label: row.name, color, tooltip }];
      })
    );
  }, [rows, layer, activeOverlay, overlay, maxPopulation, district]);

  const selectedSeats =
    selected &&
    (layer === "constituencies"
      ? overlay.constituencyPartySeats[selected.id]
      : overlay.provincePartySeats[selected.id]);
  const selectedLeader = leadingParty(selectedSeats);
  const selectedEconomy =
    selected && layer === "provinces" ? overlay.provinceEconomy[selected.id] : undefined;

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">National atlas · Canonical Lorsain geography</p>
              <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
                The Republic of Terena
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
                The original Lorsain map: 21 regions and 48 Assembly constituencies. Select any area
                for population, representation, party strength and regional economic conditions.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-4 border-t border-[#334a63] pt-4 text-center md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <div>
                <p className="lr-stat-value !text-[1.5rem] !text-white">{formatLorsainNumber(atlas.population)}</p>
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Population</p>
              </div>
              <div>
                <p className="lr-stat-value !text-[1.5rem] !text-white">{atlas.provinces.length}</p>
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Regions</p>
              </div>
              <div>
                <p className="lr-stat-value !text-[1.5rem] !text-white">{atlas.constituencies.length}</p>
                <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-[#9fb0c5]">Constituencies</p>
              </div>
            </div>
          </div>
        </header>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-[var(--card-border)] bg-[var(--card)] p-1" role="group" aria-label="Map layer">
            {(["provinces", "constituencies"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={layer === option}
                onClick={() => {
                  setLayer(option);
                  setZoom(1);
                  setSelectedId((option === "provinces" ? atlas.provinces : atlas.constituencies)[0]?.id ?? "");
                }}
                className={`rounded px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  layer === option ? "bg-[#315f92] text-white" : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                {option === "provinces" ? "21 regions" : "48 constituencies"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Overlay">
            {OVERLAYS.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.help}
                aria-pressed={activeOverlay === item.id}
                onClick={() => setActiveOverlay(item.id)}
                className={`lr-btn lr-btn-sm ${activeOverlay === item.id ? "lr-btn-primary" : "lr-btn-ghost"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <button type="button" className="lr-btn lr-btn-sm" onClick={() => setZoom((value) => Math.max(1, value - 0.25))} aria-label="Zoom out">
              −
            </button>
            <span className="w-12 text-center text-xs tabular-nums text-[var(--muted)]">{Math.round(zoom * 100)}%</span>
            <button type="button" className="lr-btn lr-btn-sm" onClick={() => setZoom((value) => Math.min(2.5, value + 0.25))} aria-label="Zoom in">
              +
            </button>
            <button type="button" className="lr-btn lr-btn-sm" onClick={() => setZoom(1)}>
              Reset
            </button>
          </div>
        </div>

        <div className="lr-split mt-4">
          <div className="lr-card overflow-hidden p-3">
            <div className="relative overflow-hidden rounded-md bg-[#0d1828]" style={{ aspectRatio: "720 / 520" }}>
              <div
                className="h-full w-full transition-transform duration-200"
                style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
              >
                <RegionMapPaths
                  key={layer}
                  geoUrl={layer === "provinces" ? atlas.provinceGeoUrl : atlas.constituencyGeoUrl}
                  width={720}
                  height={520}
                  regionData={regionData}
                  labels={Object.fromEntries(rows.map((row) => [row.id, layer === "provinces" ? row.name : row.id]))}
                  smallLabelIds={new Set(layer === "provinces" ? ["FDV", "P06", "P08", "P07"] : [])}
                  onRegionClick={(id) => setSelectedId(id)}
                  ariaLabel={layer === "provinces" ? "Map of the 21 regions of Terena" : "Map of the 48 constituencies of Terena"}
                />
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[0.7rem] text-[var(--muted)]">
              <span>{OVERLAYS.find((item) => item.id === activeOverlay)?.help}</span>
              <span>Original Lorsain boundaries · reference date {atlas.referenceDate}</span>
            </div>
          </div>

          <aside className="space-y-4">
            <section className="lr-card lr-card-pad" aria-live="polite">
              <label htmlFor="atlas-select" className="lr-label block">Find a region or constituency</label>
              <input
                id="atlas-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by name or code"
                className="mt-2 h-9 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-3 text-sm text-[var(--foreground)] outline-none focus:border-[#6f9bc9]"
              />
              <select
                id="atlas-select"
                value={selected?.id ?? ""}
                onChange={(event) => setSelectedId(event.target.value)}
                className="mt-2 h-9 w-full rounded-md border border-[var(--card-border)] bg-[var(--card-muted)] px-2.5 text-sm text-[var(--foreground)]"
              >
                {filteredRows.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </select>

              {selected ? (
                <div className="mt-4 border-t border-[var(--card-border)] pt-4">
                  <p className="lr-eyebrow !tracking-[0.12em]">
                    {layer === "provinces" ? "Region" : "Constituency"} · {selected.id}
                  </p>
                  <h2 className="mt-1 font-[family-name:var(--font-fraunces)] text-[1.6rem] font-semibold text-[var(--foreground)]">
                    {selected.name}
                  </h2>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="lr-label">Population</dt>
                      <dd className="mt-0.5 font-semibold tabular-nums">{formatLorsainNumber(selected.population)}</dd>
                    </div>
                    <div>
                      <dt className="lr-label">Assembly seats</dt>
                      <dd className="mt-0.5 font-semibold tabular-nums">{district ? district.seats : "See districts"}</dd>
                    </div>
                  </dl>

                  {selectedSeats && Object.keys(selectedSeats).length > 0 ? (
                    <div className="mt-4">
                      <p className="lr-label">Party representation</p>
                      <ul className="mt-2 space-y-1.5">
                        {Object.entries(selectedSeats)
                          .filter(([, seats]) => seats > 0)
                          .sort((a, b) => b[1] - a[1])
                          .map(([id, seats]) => {
                            const meta = overlay.nationalPartyTotals.find((p) => p.partyId === id);
                            return (
                              <li key={id} className="flex items-center justify-between gap-3 text-sm">
                                <span className="flex items-center gap-2">
                                  <span className="h-2 w-2 rounded-full" style={{ background: partyColor(overlay, id) }} />
                                  {meta?.partyName ?? id}
                                </span>
                                <span className="tabular-nums text-[var(--muted)]">{seats} seats</span>
                              </li>
                            );
                          })}
                      </ul>
                      {selectedLeader ? (
                        <p className="mt-2 text-xs text-[var(--muted)]">
                          Largest delegation: <strong style={{ color: partyColor(overlay, selectedLeader.id) }}>{overlay.nationalPartyTotals.find((p) => p.partyId === selectedLeader.id)?.partyName ?? selectedLeader.id}</strong>
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {district ? (
                    <p className="mt-4 text-xs leading-relaxed text-[var(--muted)]">
                      Covers {district.provinceIds.map((id) => provinceName.get(id)).join(", ")}.
                    </p>
                  ) : null}

                  {selectedEconomy ? (
                    <div className="mt-4 border-t border-[var(--card-border)] pt-3 text-sm">
                      <p className="lr-label">Regional conditions</p>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                        {[
                          ["Conditions", selectedEconomy.conditions],
                          ["Employment", selectedEconomy.employment],
                          ["Housing", selectedEconomy.housing],
                        ].map(([label, value]) => (
                          <div key={String(label)} className="rounded-md bg-[var(--card-muted)] px-2 py-2">
                            <p className="text-base font-semibold tabular-nums">{value != null ? formatLorsainNumber(Number(value), 1) : "..."}</p>
                            <p className="text-[0.62rem] uppercase tracking-wide text-[var(--muted)]">{label}</p>
                          </div>
                        ))}
                      </div>
                      {selectedEconomy.character ? (
                        <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">{selectedEconomy.character}</p>
                      ) : null}
                    </div>
                  ) : null}

                  {layer === "provinces" ? (
                    <div className="mt-4 border-t border-[var(--card-border)] pt-3">
                      <p className="lr-label">Cities and towns</p>
                      <ul className="mt-1.5 space-y-0.5 text-sm text-[var(--foreground)]">
                        {atlas.cities
                          .filter((city) => city.provinceId === selected.id)
                          .map((city) => (
                            <li key={city.id}>
                              {city.name}
                              {city.capital ? <span className="ml-2 lr-pill lr-pill-gold">Capital</span> : null}
                            </li>
                          ))}
                      </ul>
                      {!atlas.cities.some((city) => city.provinceId === selected.id) ? (
                        <p className="text-xs text-[var(--muted)]">No recorded urban centre in the reference list.</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            <section className="lr-card lr-card-pad">
              <p className="lr-eyebrow">Chamber-wide</p>
              <h2 className="lr-section-title mt-1 !text-[1.1rem]">Seats by party</h2>
              <ul className="mt-3 space-y-2">
                {overlay.nationalPartyTotals.map((party) => (
                  <li key={party.partyId}>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="flex items-center gap-2 font-semibold">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: party.partyColor }} />
                        {party.partyName}
                      </span>
                      <span className="tabular-nums text-[var(--muted)]">{party.seats}</span>
                    </div>
                    <div className="mt-1 lr-bar-track">
                      <div className="lr-bar-fill" style={{ width: `${(party.seats / 420) * 100}%`, background: party.partyColor }} />
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <Link href="/assembly" className="lr-btn lr-btn-sm flex-1">Open Assembly</Link>
                <Link href="/country/ter/map" className="lr-btn lr-btn-sm flex-1">Reference view</Link>
              </div>
            </section>
          </aside>
        </div>

        <section className="mt-5">
          <div className="lr-table-wrap lr-scroll">
            <table className="lr-table">
              <caption className="px-4 pt-4 text-left font-[family-name:var(--font-fraunces)] text-lg font-semibold">
                {layer === "provinces" ? "All 21 regions" : "All 48 constituencies"}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col">Name</th>
                  <th scope="col" className="text-right">Population</th>
                  <th scope="col" className="text-right">Seats</th>
                  <th scope="col">Largest party</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const seats =
                    layer === "constituencies"
                      ? overlay.constituencyPartySeats[row.id]
                      : overlay.provincePartySeats[row.id];
                  const leader = leadingParty(seats);
                  const partyName = leader
                    ? overlay.nationalPartyTotals.find((p) => p.partyId === leader.id)?.partyName ?? leader.id
                    : "No data";
                  return (
                    <tr key={row.id} className="cursor-pointer" onClick={() => setSelectedId(row.id)}>
                      <td className="font-mono text-xs text-[var(--muted)]">{row.id}</td>
                      <th scope="row" className="!border-0 text-left font-medium">
                        <button type="button" className="lr-link text-left" onClick={() => setSelectedId(row.id)}>
                          {row.name}
                        </button>
                      </th>
                      <td className="text-right tabular-nums">{formatLorsainNumber(row.population)}</td>
                      <td className="text-right tabular-nums">
                        {layer === "constituencies" ? (row as { seats?: number }).seats ?? "—" : "—"}
                      </td>
                      <td>
                        {leader ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full" style={{ background: partyColor(overlay, leader.id) }} />
                            {partyName}
                          </span>
                        ) : (
                          <span className="text-[var(--muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
