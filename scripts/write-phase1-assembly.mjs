import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const w = (rel, body) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  console.log("W", rel);
};

w("packages/sim-core/src/hemicycle.ts", `/** 8-row hemicycle geometry totaling 420 seats (ported from Concept D chamber.js). */
export const HEMICYCLE_ROWS = [
  { count: 30, factor: 0.3 },
  { count: 40, factor: 0.39 },
  { count: 50, factor: 0.49 },
  { count: 55, factor: 0.57 },
  { count: 60, factor: 0.65 },
  { count: 65, factor: 0.74 },
  { count: 70, factor: 0.83 },
  { count: 50, factor: 0.93 },
] as const;

export type HemicycleParty = { id: string; color: string; seats: number };

/** Left → right seating order by short code (ideological). */
export const HEMICYCLE_PARTY_ORDER = ["PM", "GRN", "LAB", "RL", "CR", "NU", "IND"] as const;

export type SeatDot = { partyId: string; color: string; x: number; y: number };

export function buildSeatDots(
  parties: HemicycleParty[],
  options: { width?: number; height?: number; dotR?: number } = {},
): { dots: SeatDot[]; width: number; height: number; floorPath: string } {
  const width = options.width ?? 700;
  const height = options.height ?? 390;
  const dotR = options.dotR ?? 4.5;
  const byId = Object.fromEntries(parties.map((p) => [p.id, p]));

  const seats: Array<{ partyId: string; color: string }> = [];
  for (const id of HEMICYCLE_PARTY_ORDER) {
    const p = byId[id];
    if (!p) continue;
    for (let i = 0; i < p.seats; i++) seats.push({ partyId: id, color: p.color });
  }
  while (seats.length < 420) seats.push({ partyId: "empty", color: "#cccccc" });

  const cx = width / 2;
  const cy = height - 8;
  const maxR = Math.min(width / 2 - 14, height - 18);
  const outerR = HEMICYCLE_ROWS[HEMICYCLE_ROWS.length - 1]!.factor * maxR + dotR + 6;
  const floorPath = \`M \${(cx - outerR).toFixed(1)} \${cy} A \${outerR.toFixed(1)} \${outerR.toFixed(1)} 0 0 1 \${(cx + outerR).toFixed(1)} \${cy}\`;

  const dots: SeatDot[] = [];
  let idx = 0;
  for (const row of HEMICYCLE_ROWS) {
    const radius = row.factor * maxR;
    for (let i = 0; i < row.count; i++) {
      if (idx >= seats.length) break;
      const seat = seats[idx++]!;
      const angle = Math.PI * (1 - i / (row.count - 1));
      dots.push({
        partyId: seat.partyId,
        color: seat.color,
        x: cx + radius * Math.cos(angle),
        y: cy - radius * Math.sin(angle),
      });
    }
  }

  return { dots, width, height, floorPath };
}
`);

w("packages/sim-core/src/hemicycle.test.ts", `import { describe, expect, it } from "vitest";
import { HEMICYCLE_ROWS, buildSeatDots } from "./hemicycle";

describe("hemicycle", () => {
  it("rows sum to 420", () => {
    expect(HEMICYCLE_ROWS.reduce((s, r) => s + r.count, 0)).toBe(420);
  });

  it("emits 420 dots for full chamber", () => {
    const { dots } = buildSeatDots([
      { id: "LAB", color: "#c94b4b", seats: 128 },
      { id: "NU", color: "#496f9d", seats: 110 },
      { id: "CR", color: "#d2a845", seats: 69 },
      { id: "GRN", color: "#5e9c68", seats: 41 },
      { id: "RL", color: "#8b7655", seats: 35 },
      { id: "PM", color: "#86639a", seats: 29 },
      { id: "IND", color: "#777777", seats: 8 },
    ]);
    expect(dots).toHaveLength(420);
  });
});
`);

// Update sim-core index
w("packages/sim-core/src/index.ts", `export { daysBetween, addDays, formatGameDate } from "./calendar";
export { relationshipBandFromAffinity, publicRelationshipSignal } from "./relationships";
export {
  HEMICYCLE_ROWS,
  HEMICYCLE_PARTY_ORDER,
  buildSeatDots,
  type HemicycleParty,
  type SeatDot,
} from "./hemicycle";
`);

w("packages/content/src/map-paths.ts", `import provincesGeo from "../terena/terena_provinces.geojson" with { type: "json" };

type Ring = number[][];
type Geometry =
  | { type: "Polygon"; coordinates: Ring[] }
  | { type: "MultiPolygon"; coordinates: Ring[][] };

type Feature = {
  properties: { id: string; name: string };
  geometry: Geometry;
};

type FeatureCollection = { features: Feature[] };

const geo = provincesGeo as FeatureCollection;

function projectBounds(features: Feature[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const visit = (ring: Ring) => {
    for (const pt of ring) {
      const x = pt[0]!;
      const y = pt[1]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  };
  for (const f of features) {
    if (f.geometry.type === "Polygon") f.geometry.coordinates.forEach(visit);
    else f.geometry.coordinates.forEach((poly) => poly.forEach(visit));
  }
  return { minX, minY, maxX, maxY };
}

function ringToPath(ring: Ring, project: (x: number, y: number) => [number, number]): string {
  return ring
    .map((pt, i) => {
      const [x, y] = project(pt[0]!, pt[1]!);
      return \`\${i === 0 ? "M" : "L"}\${x.toFixed(1)} \${y.toFixed(1)}\`;
    })
    .join(" ") + " Z";
}

const WIDTH = 720;
const HEIGHT = 520;
const PAD = 12;
const bounds = projectBounds(geo.features);
const spanX = bounds.maxX - bounds.minX || 1;
const spanY = bounds.maxY - bounds.minY || 1;
const scale = Math.min((WIDTH - PAD * 2) / spanX, (HEIGHT - PAD * 2) / spanY);

function project(lon: number, lat: number): [number, number] {
  const x = PAD + (lon - bounds.minX) * scale;
  // Flip Y for SVG (north up)
  const y = HEIGHT - PAD - (lat - bounds.minY) * scale;
  return [x, y];
}

export type ProvinceMapPath = {
  id: string;
  name: string;
  d: string;
};

export const PROVINCE_MAP_VIEWBOX = \`0 0 \${WIDTH} \${HEIGHT}\`;

export const PROVINCE_MAP_PATHS: ProvinceMapPath[] = geo.features.map((f) => {
  let d = "";
  if (f.geometry.type === "Polygon") {
    d = f.geometry.coordinates.map((ring) => ringToPath(ring, project)).join(" ");
  } else {
    d = f.geometry.coordinates
      .flatMap((poly) => poly.map((ring) => ringToPath(ring, project)))
      .join(" ");
  }
  return { id: f.properties.id, name: f.properties.name, d };
});
`);

// Update content package exports
const contentPkg = JSON.parse(fs.readFileSync(path.join(root, "packages/content/package.json"), "utf8"));
contentPkg.exports["./map-paths"] = "./src/map-paths.ts";
fs.writeFileSync(path.join(root, "packages/content/package.json"), JSON.stringify(contentPkg, null, 2) + "\n");
console.log("W packages/content/package.json exports");

w("apps/web/src/components/assembly/Hemicycle.tsx", `import { buildSeatDots, type HemicycleParty } from "@lorsain/sim-core";

type Props = {
  parties: HemicycleParty[];
  width?: number;
  height?: number;
  label?: string;
};

export function Hemicycle({ parties, width = 700, height = 390, label = "National Assembly hemicycle" }: Props) {
  const { dots, floorPath } = buildSeatDots(parties, { width, height, dotR: width > 500 ? 4.5 : 3.2 });

  return (
    <svg
      className="lo-hemicycle"
      viewBox={\`0 0 \${width} \${height}\`}
      role="img"
      aria-label={label}
      style={{ display: "block", width: "100%", height: "auto", maxWidth: width }}
    >
      <path d={floorPath} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5" />
      {dots.map((dot, i) => (
        <circle
          key={i}
          cx={dot.x}
          cy={dot.y}
          r={width > 500 ? 4.5 : 3.2}
          fill={dot.partyId === "empty" ? "#ddd" : dot.color}
          opacity={dot.partyId === "empty" ? 0.25 : 1}
        />
      ))}
    </svg>
  );
}
`);

w("apps/web/src/components/maps/ProvinceMap.tsx", `"use client";

import { useState } from "react";
import { PROVINCE_MAP_PATHS, PROVINCE_MAP_VIEWBOX } from "@lorsain/content/map-paths";

type Props = {
  title?: string;
};

export function ProvinceMap({ title = "Republic of Terena — provinces and Federal District" }: Props) {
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
          ? \`\${selected.name} (\${selected.id})\`
          : \`\${PROVINCE_MAP_PATHS.length} geographic units · select a province on the map\`}
      </p>
    </div>
  );
}
`);

w("apps/web/src/app/assembly/page.tsx", `import { GameShell } from "@/components/shell/GameShell";
import { Hemicycle } from "@/components/assembly/Hemicycle";
import { CANON_PARTIES, ASSEMBLY_SEAT_TOTAL, MAJORITY_THRESHOLD } from "@lorsain/content/parties";
import { formatGameDate } from "@lorsain/sim-core";
import { CANON_SCENARIO, SCENARIO_START_DATE } from "@lorsain/content/scenario";

export default function AssemblyPage() {
  const parties = CANON_PARTIES.map((p) => ({
    id: p.short,
    color: p.color,
    seats: p.assembly_seats,
  }));

  const govBloc = CANON_PARTIES.filter((p) => ["LAB", "GRN", "PM"].includes(p.short));
  const govSeats = govBloc.reduce((s, p) => s + p.assembly_seats, 0);
  const shortfall = MAJORITY_THRESHOLD - govSeats;

  return (
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">National Assembly of Terena</p>
        <h1>The Chamber</h1>
        <p className="lo-page-sub">
          {ASSEMBLY_SEAT_TOTAL} seats · Majority {MAJORITY_THRESHOLD} · Scenario {CANON_SCENARIO.id} ·
          Term ends {formatGameDate(CANON_SCENARIO.assembly.term_end)}
        </p>
      </div>

      <div className="lo-stage">
        <div className="lo-stage-header">
          <span>National Assembly · Republic of Terena</span>
          <span>{formatGameDate(SCENARIO_START_DATE)}</span>
        </div>
        <Hemicycle parties={parties} />
        <p className="lo-stage-note">
          Government bloc (LAB + GRN + PM): <strong>{govSeats}</strong> ·
          {shortfall > 0
            ? <> {shortfall} short of majority</>
            : <> at or above majority</>}
        </p>
        <div className="lo-stage-legend">
          {CANON_PARTIES.map((p) => (
            <span key={p.id} className="lo-legend-item">
              <span className="lo-party-dot" style={{ background: p.color }} />
              {p.short} <strong>{p.assembly_seats}</strong>
            </span>
          ))}
        </div>
      </div>

      <div className="lo-card" style={{ marginTop: 16 }}>
        <h2 style={{ fontSize: "0.85rem", marginBottom: 8 }}>Seat composition</h2>
        <div className="lo-seat-bar" aria-hidden>
          {CANON_PARTIES.map((p) => (
            <div
              key={p.id}
              title={\`\${p.name}: \${p.assembly_seats}\`}
              style={{ flex: \`0 0 \${(p.assembly_seats / ASSEMBLY_SEAT_TOTAL) * 100}%\`, background: p.color }}
            />
          ))}
        </div>
        <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
          Read-only composition from canon seed. Live vote queues and bill lifecycle arrive in a later Phase 1 slice.
        </p>
      </div>
    </GameShell>
  );
}
`);

w("apps/web/src/app/elections/page.tsx", `import { GameShell } from "@/components/shell/GameShell";
import { ProvinceMap } from "@/components/maps/ProvinceMap";
import { CANON_CONSTITUENCIES, CANON_COUNTRY, PROVINCE_COUNT, CONSTITUENCY_COUNT } from "@lorsain/content/geography";
import { formatGameDate, daysBetween } from "@lorsain/sim-core";
import {
  CANON_SCENARIO,
  NEXT_ASSEMBLY_ELECTION,
  NEXT_PRESIDENTIAL_ELECTION,
  SCENARIO_START_DATE,
} from "@lorsain/content/scenario";

export default function ElectionsPage() {
  const daysAsm = daysBetween(SCENARIO_START_DATE, NEXT_ASSEMBLY_ELECTION);
  const daysPres = daysBetween(SCENARIO_START_DATE, NEXT_PRESIDENTIAL_ELECTION);

  return (
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Electoral geography</p>
        <h1>Elections</h1>
        <p className="lo-page-sub">
          {CONSTITUENCY_COUNT} STV constituencies · {PROVINCE_COUNT} geographic units ·
          Capital {CANON_COUNTRY.capital}
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Calendar</h2>
        <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
          Scenario {CANON_SCENARIO.id} opens {formatGameDate(SCENARIO_START_DATE)}.
          Next Assembly election: {formatGameDate(NEXT_ASSEMBLY_ELECTION)} ({daysAsm} days).
          Presidential election: {formatGameDate(NEXT_PRESIDENTIAL_ELECTION)} ({daysPres} days).
        </p>
        <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
          Campaign actions are not available yet. This page is read-only geography and calendar.
        </p>
      </div>

      <div className="lo-card" style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Province map</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Canonical {PROVINCE_COUNT}-unit map (20 provinces + Federal District). Not the prototype’s 10-province simplification.
        </p>
        <ProvinceMap />
      </div>

      <div className="lo-card">
        <h2 style={{ fontSize: "1rem", marginBottom: 8 }}>Constituencies (supplement)</h2>
        <p style={{ margin: "0 0 12px", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          Interactive constituency map arrives with election gameplay. List supplements the province map above.
        </p>
        <div className="lo-const-table" role="table" aria-label="STV constituencies">
          <div className="lo-const-head" role="row">
            <span role="columnheader">ID</span>
            <span role="columnheader">District</span>
            <span role="columnheader">Province (plurality)</span>
            <span role="columnheader">Seats</span>
          </div>
          {CANON_CONSTITUENCIES.map((c) => (
            <div key={c.id} className="lo-const-row" role="row">
              <span role="cell">{c.id}</span>
              <span role="cell">{c.district_number}</span>
              <span role="cell">{c.plurality_province_name}</span>
              <span role="cell">{c.seats}</span>
            </div>
          ))}
        </div>
      </div>
    </GameShell>
  );
}
`);

// Update nav
w("apps/web/src/components/shell/nav-config.ts", `export type NavItem = {
  href: string;
  label: string;
  requiresPolitician?: boolean;
  available?: boolean;
};

/** Only ship links for implemented screens. */
export const PRIMARY_NAV: NavItem[] = [
  { href: "/agenda", label: "Agenda", requiresPolitician: true, available: true },
  { href: "/assembly", label: "Assembly", available: true },
  { href: "/elections", label: "Elections", available: true },
];

export const PUBLIC_NAV: NavItem[] = [
  { href: "/assembly", label: "Assembly", available: true },
  { href: "/elections", label: "Elections", available: true },
  { href: "/login", label: "Sign in", available: true },
  { href: "/register", label: "Register", available: true },
];
`);

// CSS
const shellPath = path.join(root, "apps/web/src/styles/shell.css");
let shell = fs.readFileSync(shellPath, "utf8");
if (!shell.includes(".lo-stage")) {
  shell += `
.lo-stage {
  background: linear-gradient(170deg, #1a1a24 0%, #262630 60%, #1e1e28 100%);
  border-radius: var(--radius-sm);
  padding: 16px 12px 20px;
  color: rgba(255,255,255,0.85);
  min-width: 0;
}
.lo-stage-header {
  display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  font-size: 0.72rem; letter-spacing: 0.06em; text-transform: uppercase;
  color: rgba(255,255,255,0.45); margin-bottom: 8px; padding: 0 8px;
}
.lo-stage-note { font-size: 0.82rem; text-align: center; margin: 12px 8px 8px; color: rgba(255,255,255,0.65); }
.lo-stage-legend { display: flex; flex-wrap: wrap; gap: 8px 14px; justify-content: center; padding: 4px 8px; }
.lo-legend-item { display: inline-flex; align-items: center; gap: 6px; font-size: 0.78rem; color: rgba(255,255,255,0.7); }
.lo-seat-bar { display: flex; width: 100%; height: 10px; border-radius: 3px; overflow: hidden; }
.lo-map { min-width: 0; }
.lo-map-svg { width: 100%; height: auto; display: block; background: var(--color-bg-sunken); border: 1px solid var(--color-border-fine); border-radius: var(--radius-sm); }
.lo-map-path { fill: #d8e3e3; stroke: #5a7d8c; stroke-width: 0.8; cursor: pointer; outline: none; }
.lo-map-path:hover, .lo-map-path:focus-visible { fill: var(--color-accent-soft); stroke: var(--color-accent); }
.lo-map-path.is-active { fill: var(--color-accent); stroke: var(--color-accent-hover); }
.lo-map-caption { margin: 8px 0 0; font-size: 0.85rem; color: var(--color-text-muted); }
.lo-const-table { display: grid; gap: 0; font-size: 0.8rem; max-height: 360px; overflow: auto; border: 1px solid var(--color-border-fine); border-radius: var(--radius-sm); }
.lo-const-head, .lo-const-row { display: grid; grid-template-columns: 70px 70px 1fr 50px; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--color-border-fine); }
.lo-const-head { position: sticky; top: 0; background: var(--color-bg-sunken); font-weight: 700; color: var(--color-text-muted); font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; }
@media (max-width: 639px) {
  .lo-const-head, .lo-const-row { grid-template-columns: 56px 56px 1fr 40px; padding: 6px 8px; }
}
`;
  fs.writeFileSync(shellPath, shell);
  console.log("W shell.css assembly/map");
}

// Fix types package.json formatting
w("packages/types/package.json", JSON.stringify({
  name: "@lorsain/types",
  version: "0.1.0",
  private: true,
  license: "UNLICENSED",
  type: "module",
  main: "./src/index.ts",
  types: "./src/index.ts",
  exports: { ".": "./src/index.ts" },
  scripts: { typecheck: "tsc --noEmit", test: "vitest run --passWithNoTests" },
  dependencies: { zod: "^3.24.2" },
  devDependencies: { typescript: "^5.8.2", vitest: "^3.0.9" },
}, null, 2) + "\n");

console.log("assembly slice written");
