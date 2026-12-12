/**
 * Concentric semicircular hemicycle — 10 rows, 420 seats.
 * Party blocks are continuous radial wedges (sorted by angle), matching
 * the Concept D / parliamentary chamber reference composition.
 */

/** Seat counts proportional to row circumference (∑ = 420). */
export const HEMICYCLE_ROWS = [
  { count: 18, factor: 0.28 },
  { count: 24, factor: 0.36 },
  { count: 30, factor: 0.44 },
  { count: 36, factor: 0.52 },
  { count: 42, factor: 0.60 },
  { count: 46, factor: 0.68 },
  { count: 50, factor: 0.76 },
  { count: 54, factor: 0.84 },
  { count: 58, factor: 0.92 },
  { count: 62, factor: 1.0 },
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
  const width = options.width ?? 720;
  const height = options.height ?? 420;
  const dotR = options.dotR ?? 4.2;
  const byId = Object.fromEntries(parties.map((p) => [p.id, p]));

  // Build party roster in arc order; pad vacancies neutrally at the end
  const roster: Array<{ partyId: string; color: string }> = [];
  for (const id of HEMICYCLE_PARTY_ORDER) {
    const p = byId[id];
    if (!p) continue;
    for (let i = 0; i < p.seats; i++) roster.push({ partyId: id, color: p.color });
  }
  // Any parties not in the canonical order
  for (const p of parties) {
    if ((HEMICYCLE_PARTY_ORDER as readonly string[]).includes(p.id)) continue;
    for (let i = 0; i < p.seats; i++) roster.push({ partyId: p.id, color: p.color });
  }
  while (roster.length < 420) roster.push({ partyId: "empty", color: "#9a9aa3" });

  const rowSum = HEMICYCLE_ROWS.reduce((s, r) => s + r.count, 0);
  if (rowSum !== 420) {
    throw new Error(`HEMICYCLE_ROWS must sum to 420 (got ${rowSum})`);
  }

  const cx = width / 2;
  const cy = height - 12;
  const maxR = Math.min(width / 2 - 16, height - 36);

  // Place geometric seats first
  type Geom = { row: number; angle: number; x: number; y: number };
  const geom: Geom[] = [];
  HEMICYCLE_ROWS.forEach((row, rowIndex) => {
    const radius = row.factor * maxR;
    const n = row.count;
    for (let i = 0; i < n; i++) {
      // Even spacing across π (left → right); rows always have n ≥ 2
      const t = i / (n - 1);
      const angle = Math.PI * (1 - t);
      geom.push({
        row: rowIndex,
        angle,
        x: cx + radius * Math.cos(angle),
        y: cy - radius * Math.sin(angle),
      });
    }
  });

  // Radial wedges: assign parties by sweeping angle (then inner→outer)
  geom.sort((a, b) => b.angle - a.angle || a.row - b.row);

  const dots: SeatDot[] = geom.map((g, seatIndex) => {
    const seat = roster[seatIndex] ?? { partyId: "empty", color: "#9a9aa3" };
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

  const outerR = maxR + dotR + 4;
  const floorPath = `M ${(cx - outerR).toFixed(1)} ${cy} A ${outerR.toFixed(1)} ${outerR.toFixed(1)} 0 0 1 ${(cx + outerR).toFixed(1)} ${cy}`;

  return { dots, width, height, floorPath, totalSeats: dots.length, center: { x: cx, y: cy - maxR * 0.22 } };
}
