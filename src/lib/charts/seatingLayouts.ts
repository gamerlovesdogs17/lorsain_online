/**
 * Pure seat-geometry helpers for the vote-colored seating chart.
 *
 * All three chamber geometries live here so they are testable in isolation and
 * share the lib/charts home:
 *  - `hemicycleLayout` — US / DE / JP / CN
 *  - `benchLayout`     — Westminster (UK)
 *  - `horseshoeLayout` — Dáil Éireann (IE)
 *
 * Coordinates are in a unit system; the renderer supplies its own viewBox.
 * Ported from the approved Legislation Redesign prototype (viz.jsx).
 */
export interface SeatPoint {
  x: number;
  y: number;
}

export interface HorseshoeLayout {
  pts: SeatPoint[];
  seatR: number;
  /** [minX, minY, width, height] for the SVG viewBox */
  vb: [number, number, number, number];
  /** y-coordinate of the Ceann Comhairle's chair */
  chairY: number;
}

/**
 * Conventional parliamentary hemicycle in a unit system.
 *
 * Seats sit in radial columns that run inward from the outer arc to an open
 * floor. Every column uses the same angular step on a constant radius grid, so
 * party blocks form clean radial sectors from left to right and the columns
 * stay tightly packed. Points are emitted column-major in left-to-right order,
 * so contiguous party assignments in `assignHemicycleSeats` follow the chamber
 * arc and vacancies fall on the right edge.
 */
export function hemicycleLayout(
  total: number,
  innerFactor = 0.58
): { pts: SeatPoint[]; seatR: number } {
  if (total <= 0) return { pts: [], seatR: 0.016 };
  const inner = Math.max(0.3, Math.min(0.68, innerFactor));
  const rows = Math.max(3, Math.round(Math.sqrt(total * 0.238)), 1);
  const columns = Math.max(2, Math.ceil(total / rows));
  const capacity = rows * columns;
  const excess = capacity - total;
  const radialGap = (1 - inner) / Math.max(1, rows - 1);
  const innerArcGap = (inner * Math.PI) / columns;
  const seatR = Math.max(0.005, Math.min(radialGap, innerArcGap) * 0.46);

  const all: SeatPoint[] = [];
  for (let column = 0; column < columns; column++) {
    const angle = Math.PI - ((column + 0.5) * Math.PI) / columns;
    for (let row = 0; row < rows; row++) {
      const radius = inner + radialGap * row;
      all.push({ x: Math.cos(angle) * radius, y: -Math.sin(angle) * radius });
    }
  }

  // Remove surplus seats from the innermost row near the centre first, so the
  // outer arc and both side columns stay complete. Party boundaries remain
  // radial sectors from left to right.
  const removed = new Set<number>();
  const columnOrder = Array.from({ length: columns }, (_, column) => column).sort(
    (a, b) => Math.abs(a + 0.5 - columns / 2) - Math.abs(b + 0.5 - columns / 2) || a - b
  );
  let remaining = excess;
  for (let row = 0; row < rows && remaining > 0; row++) {
    for (const column of columnOrder) {
      if (remaining <= 0) break;
      removed.add(column * rows + row);
      remaining--;
    }
  }
  const pts = all.filter((_, index) => !removed.has(index));
  return { pts, seatR };
}

/** Shared hemicycle geometry and viewBox used by both vote and Assembly charts. */
export function hemicycleChartGeometry(total: number): {
  pts: SeatPoint[];
  seatR: number;
  vb: [number, number, number, number];
} {
  const layout = hemicycleLayout(total);
  return { pts: layout.pts, seatR: layout.seatR, vb: [-1.1, -1.12, 2.2, 1.24] };
}

export interface HemicycleSeatGroup {
  id: string;
  seats: number;
}

export interface HemicycleSeatAssignment {
  /** Left-to-right party id per seat; vacancies sit at the right edge. */
  assignments: string[];
  received: Record<string, number>;
  vacant: number;
}

/**
 * Assign contiguous groups to left-to-right hemicycle seats. Groups keep the
 * caller's order (ideological spectrum), each gets its own seat block, and
 * vacancies fill the remaining right-most seats. If the supplied seats exceed
 * the chamber size, the blocks are reduced proportionally with largest
 * remainders so the total never overflows.
 */
export function assignHemicycleSeats(
  totalSeats: number,
  groups: HemicycleSeatGroup[]
): HemicycleSeatAssignment {
  const total = Math.max(0, Math.floor(totalSeats));
  const requested = groups.map((group) => ({
    id: group.id,
    seats: Math.max(0, Math.floor(group.seats)),
  }));
  const sum = requested.reduce((acc, group) => acc + group.seats, 0);
  let counts = requested.map((group) => group.seats);
  if (sum > total && total > 0 && sum > 0) {
    const exact = requested.map((group) => (group.seats / sum) * total);
    counts = exact.map((value) => Math.floor(value));
    let assigned = counts.reduce((acc, value) => acc + value, 0);
    const remainders = exact
      .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
      .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
    let cursor = 0;
    while (assigned < total && cursor < remainders.length) {
      counts[remainders[cursor].index] += 1;
      assigned += 1;
      cursor += 1;
    }
  } else if (sum > total && total === 0) {
    counts = counts.map(() => 0);
  }
  const assignments: string[] = [];
  const received: Record<string, number> = {};
  requested.forEach((group, index) => {
    const count = Math.min(counts[index], total - assignments.length);
    if (count <= 0) return;
    received[group.id] = (received[group.id] ?? 0) + count;
    for (let i = 0; i < count; i += 1) assignments.push(group.id);
  });
  const vacant = Math.max(0, total - assignments.length);
  return { assignments, received, vacant };
}

/** Two stacked benches + detached crossbench block (Westminster). */
export function benchLayout(total: number): {
  pts: SeatPoint[];
  seatR: number;
  w: number;
  h: number;
} {
  if (total <= 0) return { pts: [], seatR: 0.36, w: 1, h: 1 };
  const cross = Math.round(total * 0.1);
  const main = total - cross;
  const topN = Math.round(main * 0.46);
  const bottomN = main - topN;
  const C = Math.max(14, Math.round(Math.sqrt(main) * 1.6));
  const topRows = Math.ceil(topN / C);
  const bottomRows = Math.ceil(bottomN / C);
  const aisle = 1.5;
  const bottomY0 = topRows + aisle;
  const h = bottomY0 + bottomRows;
  const top: SeatPoint[] = [];
  const bottom: SeatPoint[] = [];
  const crossArr: SeatPoint[] = [];
  for (let k = 0; k < topN; k++) top.push({ x: k % C, y: Math.floor(k / C) });
  for (let k = 0; k < bottomN; k++) bottom.push({ x: k % C, y: bottomY0 + Math.floor(k / C) });
  const crossRows = Math.max(1, Math.round(h));
  const crossCols = Math.max(1, Math.ceil(cross / crossRows));
  const crossX0 = C + 1.6;
  const crossYpad = Math.max(0, (h - Math.min(crossRows, Math.ceil(cross / crossCols))) / 2);
  for (let k = 0; k < cross; k++) {
    crossArr.push({ x: crossX0 + Math.floor(k / crossRows), y: crossYpad + (k % crossRows) });
  }
  // order: government (bottom) · crossbench · opposition (top) — matches vote order for|…|against
  const pts = [...bottom, ...crossArr, ...top];
  return { pts, seatR: 0.36, w: crossX0 + crossCols, h };
}

/**
 * Dáil Éireann "horseshoe": a hemicycle fan across the top whose two ends
 * descend into vertical bench "legs" on the left and right, with the Ceann
 * Comhairle's chair at the centre of the open mouth.
 */
export function horseshoeLayout(total: number): HorseshoeLayout {
  const Rarc = 5; // arc rings == bench columns per leg
  const innerR = 0.44;
  const outerR = 1.0;
  const ringR: number[] = [];
  for (let i = 0; i < Rarc; i++) {
    ringR.push(innerR + (outerR - innerR) * (i / (Rarc - 1)));
  }
  const rowGap = (outerR - innerR) / (Rarc - 1);
  const seatR = rowGap * 0.36;
  const arcMin = Rarc * 3; // each of the 5 rings holds at least 3 arc seats
  // Leg depth scales with chamber size, but never so deep that the legs alone
  // overshoot the seat budget — keeps the natural seat count tracking `total`
  // so the trim/pad safety net below stays cosmetic for realistic chambers.
  const legFit = Math.floor((total - arcMin) / (2 * Rarc));
  const legRows = Math.max(3, Math.min(Math.round((total * 0.56) / (2 * Rarc)), legFit));
  const arcTotal = Math.max(arcMin, total - 2 * Rarc * legRows);

  // arc counts per ring proportional to radius
  const sum = ringR.reduce((a, b) => a + b, 0);
  const arcCounts = ringR.map((r) => Math.max(3, Math.round((arcTotal * r) / sum)));
  let diff = arcTotal - arcCounts.reduce((a, b) => a + b, 0);
  let gi = Rarc - 1;
  while (diff !== 0) {
    const nv = arcCounts[gi] + (diff > 0 ? 1 : -1);
    if (nv >= 3) {
      arcCounts[gi] = nv;
      diff += diff > 0 ? -1 : 1;
    }
    gi = (gi - 1 + Rarc) % Rarc;
  }

  const leftLeg: SeatPoint[] = [];
  const arc: Array<SeatPoint & { key: number }> = [];
  const rightLeg: SeatPoint[] = [];

  for (let i = 0; i < Rarc; i++) {
    const cnt = arcCounts[i];
    const rad = ringR[i];
    for (let s = 0; s < cnt; s++) {
      const t = cnt === 1 ? 0.5 : s / (cnt - 1);
      const ang = Math.PI * (1 - t);
      arc.push({ x: Math.cos(ang) * rad, y: -Math.sin(ang) * rad, key: ang });
    }
  }
  arc.sort((a, b) => b.key - a.key); // left (180°) → right (0°)

  for (let c = 0; c < Rarc; c++) {
    const x = ringR[c];
    for (let j = 0; j < legRows; j++) {
      const y = (j + 1) * rowGap;
      leftLeg.push({ x: -x, y });
      rightLeg.push({ x, y });
    }
  }
  leftLeg.sort((a, b) => a.x - b.x || b.y - a.y); // outer col first, bottom→top
  rightLeg.sort((a, b) => a.x - b.x || a.y - b.y); // inner col first, top→bottom

  let pts: SeatPoint[] = [...leftLeg, ...arc.map(({ x, y }) => ({ x, y })), ...rightLeg];

  // The proportional packing can overshoot/undershoot `total` by a few seats;
  // trim or pad (padding repeats the last seat position) so callers always get
  // exactly `total` points.
  if (pts.length > total) {
    pts = pts.slice(0, total);
  } else if (pts.length < total) {
    const last = pts[pts.length - 1] ?? { x: 0, y: 0 };
    while (pts.length < total) pts.push({ ...last });
  }

  const legDepth = (legRows + 1) * rowGap;
  return {
    pts,
    seatR,
    vb: [-1.14, -1.1, 2.28, 1.12 + legDepth],
    chairY: legDepth - rowGap * 0.5,
  };
}
