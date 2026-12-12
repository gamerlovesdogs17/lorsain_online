/** 8-row hemicycle geometry totaling 420 seats (ported from Concept D chamber.js). */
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
  const floorPath = `M ${(cx - outerR).toFixed(1)} ${cy} A ${outerR.toFixed(1)} ${outerR.toFixed(1)} 0 0 1 ${(cx + outerR).toFixed(1)} ${cy}`;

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
