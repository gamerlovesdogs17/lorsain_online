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
 * Seats sit on concentric rings. Each ring receives seats in proportion to its
 * circumference so the arc distance between neighbours stays close to the
 * radial distance between rings. Alternate rings use a half-step angular
 * stagger while keeping complete, symmetric rows and clean left/right ends.
 * Points are emitted in angular left-to-right order (not row-major order), so
 * contiguous party blocks in `assignHemicycleSeats` follow the chamber arc.
 */
export function hemicycleLayout(
  total: number,
  innerFactor = 0.54
): { pts: SeatPoint[]; seatR: number } {
  const wanted = Math.max(0, Math.floor(total));
  if (wanted <= 0) return { pts: [], seatR: 0.016 };
  const inner = Math.max(0.3, Math.min(0.68, innerFactor));

  if (wanted === 1) {
    return { pts: [{ x: 0, y: -(inner + 1) / 2 }], seatR: 0.05 };
  }

  // Choose the ring count whose radial gap best matches the arc gap for a
  // circumference-proportional allocation. More rings would create a gap
  // between rows; fewer rings would crowd neighbours along the arcs.
  const targetRings = (1 + Math.sqrt(1 + (8 * wanted * (1 - inner)) / (Math.PI * (1 + inner)))) / 2;
  const candidates = new Set<number>([
    Math.max(2, Math.floor(targetRings)),
    Math.max(2, Math.ceil(targetRings)),
    Math.min(wanted, 2),
  ]);
  let rows = 2;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const count = Math.max(2, Math.min(wanted, candidate));
    const radii = Array.from({ length: count }, (_, index) =>
      count === 1 ? (inner + 1) / 2 : inner + ((1 - inner) * index) / (count - 1)
    );
    const radialGap = count > 1 ? (1 - inner) / (count - 1) : 1 - inner;
    const radiusSum = radii.reduce((sum, radius) => sum + radius, 0);
    // A circumference-proportional layout has a constant arc pitch of
    // pi * sum(radii) / total. Score how far it drifts from the row gap.
    const arcGap = (Math.PI * radiusSum) / wanted;
    const ratio = arcGap / radialGap;
    const score = Math.abs(Math.log(ratio));
    if (score < bestScore) {
      bestScore = score;
      rows = count;
    }
  }

  const radii = Array.from({ length: rows }, (_, index) =>
    rows === 1 ? (inner + 1) / 2 : inner + ((1 - inner) * index) / (rows - 1)
  );
  const radiusSum = radii.reduce((sum, radius) => sum + radius, 0);

  // Largest-remainder allocation keeps every ring count proportional to its
  // circumference and guarantees the exact total.
  const exact = radii.map((radius) => (wanted * radius) / radiusSum);
  const counts = exact.map((value) => Math.max(1, Math.floor(value)));
  let assigned = counts.reduce((sum, value) => sum + value, 0);
  const fractional = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || b.index - a.index);
  while (assigned < wanted) {
    let added = false;
    for (const item of fractional) {
      if (assigned >= wanted) break;
      counts[item.index] += 1;
      assigned += 1;
      added = true;
    }
    if (!added) break;
  }
  while (assigned > wanted) {
    // Remove from the largest rings that still have more than one seat. This
    // can only occur for tiny chambers where the minimum-one floor matters.
    let removed = false;
    for (let index = counts.length - 1; index >= 0 && assigned > wanted; index--) {
      if (counts[index] > 1) {
        counts[index] -= 1;
        assigned -= 1;
        removed = true;
      }
    }
    if (!removed) break;
  }

  const maxCount = Math.max(...counts);
  const radialGap = rows > 1 ? (1 - inner) / (rows - 1) : 1 - inner;
  // Use a common angular span so every row has the same clean end line. A
  // small inset keeps the seat circles inside the semicircle at both ends.
  const endInset = Math.min(0.035, (0.12 * Math.PI) / Math.max(1, maxCount));
  const span = Math.PI - 2 * endInset;
  const typicalArcGap = (Math.PI * radiusSum) / Math.max(1, wanted);
  const seatR = Math.max(0.005, Math.min(0.04, Math.min(radialGap, typicalArcGap) * 0.4));

  const all: SeatPoint[] = [];
  counts.forEach((count, ring) => {
    const radius = radii[ring]!;
    if (count === 1) {
      all.push({ x: 0, y: -radius });
      return;
    }
    const centered = ring % 2 === 0;
    for (let index = 0; index < count; index += 1) {
      // Even rings sit on the half-step grid (inset by half a pitch); odd
      // rings sit on the whole-step grid from end to end. Alternating both
      // symmetric grids staggers neighbours without ragged edges.
      const t = centered ? (index + 0.5) / count : index / (count - 1);
      const angle = Math.PI - endInset - t * span;
      all.push({
        x: Math.cos(angle) * radius,
        y: -Math.sin(angle) * radius,
      });
    }
  });

  // Angular left-to-right order is independent of row generation, so party
  // blocks occupy contiguous arcs from the left end to the right end.
  all.sort((a, b) => {
    const angleA = Math.atan2(-a.y, a.x);
    const angleB = Math.atan2(-b.y, b.x);
    // Angles that tie to within floating-point noise share one radial line;
    // order them by radius so server and browser renderings stay identical.
    if (Math.abs(angleB - angleA) > 1e-9) return angleB - angleA;
    return Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || a.x - b.x || a.y - b.y;
  });

  return { pts: all, seatR };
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
