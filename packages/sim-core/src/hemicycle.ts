/**
 * Concept D chamber geometry (8 concentric arcs, 420 seats) with
 * continuous radial party wedges (angular allocation).
 * Ported proportions from prototypes/shared/chamber.js.
 */

/** Seat counts / radii from Concept D chamber.js (∑ = 420). */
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

/** Left → right seating order by short code (ideological arc). */
export const HEMICYCLE_PARTY_ORDER = ["PM", "GRN", "LAB", "RL", "CR", "NU", "IND"] as const;

export type SeatDot = {
  partyId: string;
  color: string;
  x: number;
  y: number;
  row: number;
  angle: number;
  seatIndex: number;
};

export function buildSeatDots(
  parties: HemicycleParty[],
  options: { width?: number; height?: number; dotR?: number } = {},
): {
  dots: SeatDot[];
  width: number;
  height: number;
  floorPath: string;
  totalSeats: number;
  center: { x: number; y: number };
} {
  const width = options.width ?? 700;
  const height = options.height ?? 390;
  const dotR = options.dotR ?? 4.5;
  const byId = Object.fromEntries(parties.map((p) => [p.id, p]));

  // Party roster in ideological arc order; vacancies neutrally at the end
  const roster: Array<{ partyId: string; color: string }> = [];
  for (const id of HEMICYCLE_PARTY_ORDER) {
    const p = byId[id];
    if (!p) continue;
    for (let i = 0; i < p.seats; i++) roster.push({ partyId: id, color: p.color });
  }
  for (const p of parties) {
    if ((HEMICYCLE_PARTY_ORDER as readonly string[]).includes(p.id)) continue;
    for (let i = 0; i < p.seats; i++) roster.push({ partyId: p.id, color: p.color });
  }
  while (roster.length < 420) roster.push({ partyId: "empty", color: "#cccccc" });

  const rowSum = HEMICYCLE_ROWS.reduce((s, r) => s + r.count, 0);
  if (rowSum !== 420) {
    throw new Error(`HEMICYCLE_ROWS must sum to 420 (got ${rowSum})`);
  }

  // Concept D chamber origin / scale
  const cx = width / 2;
  const cy = height - 8;
  const maxR = Math.min(width / 2 - 14, height - 18);

  type Geom = { row: number; angle: number; x: number; y: number };
  const geom: Geom[] = [];
  HEMICYCLE_ROWS.forEach((row, rowIndex) => {
    const radius = row.factor * maxR;
    const n = row.count;
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const angle = Math.PI * (1 - t);
      geom.push({
        row: rowIndex,
        angle,
        x: cx + radius * Math.cos(angle),
        y: cy - radius * Math.sin(angle),
      });
    }
  });

  // Continuous radial wedges: sweep angle left→right, then inner→outer
  geom.sort((a, b) => b.angle - a.angle || a.row - b.row);

  const dots: SeatDot[] = geom.map((g, seatIndex) => {
    const seat = roster[seatIndex] ?? { partyId: "empty", color: "#cccccc" };
    return {
      partyId: seat.partyId,
      color: seat.color,
      x: g.x,
      y: g.y,
      row: g.row,
      angle: g.angle,
      seatIndex,
    };
  });

  const outerR = HEMICYCLE_ROWS[HEMICYCLE_ROWS.length - 1]!.factor * maxR + dotR + 6;
  const floorPath = `M ${(cx - outerR).toFixed(1)} ${cy} A ${outerR.toFixed(1)} ${outerR.toFixed(1)} 0 0 1 ${(cx + outerR).toFixed(1)} ${cy}`;

  return {
    dots,
    width,
    height,
    floorPath,
    totalSeats: dots.length,
    center: { x: cx, y: cy },
  };
}
