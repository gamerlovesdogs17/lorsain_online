import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import polygonClipping from "polygon-clipping";

const pc = polygonClipping.default ?? polygonClipping;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const check = process.argv.includes("--check");
const verbose = process.argv.includes("--verbose");

const dataDir = path.join(root, "src/lib/countries/ter/data");
const provincesPath = path.join(dataDir, "terena_provinces.geojson");
const constituenciesPath = path.join(dataDir, "terena_constituencies.geojson");
const geographyPath = path.join(dataDir, "terena_geography.json");
const citiesPath = path.join(dataDir, "terena_cities.json");

// ---------------------------------------------------------------------------
// Planar geometry helpers. Terena's source geography is small and planar in
// fictional longitude/latitude, so planar area and ring containment are exact
// enough for partition validation and avoid spherical winding assumptions.
// ---------------------------------------------------------------------------

function toMultiPolygon(geometry) {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function ringSignedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return sum / 2;
}

function polygonArea(polygon) {
  let area = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const value = ringSignedArea(polygon[i]);
    area += i === 0 ? Math.abs(value) : -Math.abs(value);
  }
  return area;
}

function multiArea(multi) {
  return multi.reduce((sum, polygon) => sum + polygonArea(polygon), 0);
}

function ringCentroid(ring) {
  let signed = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const cross = ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    signed += cross;
    cx += (ring[i][0] + ring[i + 1][0]) * cross;
    cy += (ring[i][1] + ring[i + 1][1]) * cross;
  }
  if (Math.abs(signed) < 1e-12) {
    const count = Math.max(1, ring.length - 1);
    return [
      ring.slice(0, -1).reduce((sum, point) => sum + point[0], 0) / count,
      ring.slice(0, -1).reduce((sum, point) => sum + point[1], 0) / count,
    ];
  }
  return [cx / (3 * signed), cy / (3 * signed)];
}

function multiCentroid(multi) {
  let weighted = [0, 0];
  let total = 0;
  for (const polygon of multi) {
    const area = polygonArea(polygon);
    if (area <= 0) continue;
    const centroid = ringCentroid(polygon[0]);
    weighted = [weighted[0] + centroid[0] * area, weighted[1] + centroid[1] * area];
    total += area;
  }
  return total > 0 ? [weighted[0] / total, weighted[1] / total] : [0, 0];
}

function pointInRing(point, ring) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInMulti(point, multi) {
  for (const polygon of multi) {
    if (!pointInRing(point, polygon[0])) continue;
    let inHole = false;
    for (let i = 1; i < polygon.length; i += 1) {
      if (pointInRing(point, polygon[i])) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function distanceToSegment(point, start, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, start);
  let t = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return distance(point, [start[0] + t * dx, start[1] + t * dy]);
}

function distanceToMultiBoundary(point, multi) {
  let best = Infinity;
  for (const polygon of multi) {
    for (const ring of polygon) {
      for (let i = 0; i < ring.length - 1; i += 1) {
        const candidate = distanceToSegment(point, ring[i], ring[i + 1]);
        if (candidate < best) best = candidate;
      }
    }
  }
  return best;
}

function ringPerimeter(ring) {
  let perimeter = 0;
  for (let i = 0; i < ring.length - 1; i += 1) perimeter += distance(ring[i], ring[i + 1]);
  return perimeter;
}

function multiPerimeter(multi) {
  return multi.reduce(
    (sum, polygon) => sum + polygon.reduce((ringSum, ring) => ringSum + ringPerimeter(ring), 0),
    0
  );
}

function cleanRing(ring) {
  const points = [];
  for (const point of ring) {
    if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
    const previous = points[points.length - 1];
    if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 1e-7) {
      points.push(point);
    }
  }
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-7) points.pop();
  }
  if (points.length < 3) return [];
  // Remove only degenerate collinear vertices; keep every corner that carries
  // a shared border so adjacent districts still meet exactly.
  const simplified = [];
  for (let i = 0; i < points.length; i += 1) {
    const previous = points[(i - 1 + points.length) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const cross =
      (current[0] - previous[0]) * (next[1] - current[1]) -
      (current[1] - previous[1]) * (next[0] - current[0]);
    const scale =
      Math.hypot(current[0] - previous[0], current[1] - previous[1]) *
      Math.hypot(next[0] - current[0], next[1] - current[1]);
    if (Math.abs(cross) > 1e-10 * Math.max(scale, 1e-20)) simplified.push(current);
  }
  if (simplified.length < 3) return [];
  const first = simplified[0];
  return [...simplified, [...first], ...[]].map(([x, y]) => [x, y]);
}

function roundCoordinate(value) {
  return Math.round(value * 10000) / 10000;
}

function normalizeMultiForOutput(multi) {
  const polygons = [];
  for (const polygon of multi) {
    const rings = [];
    for (let index = 0; index < polygon.length; index += 1) {
      const cleaned = cleanRing(polygon[index]);
      if (cleaned.length < 4) continue;
      let ring = cleaned.map(([x, y]) => [roundCoordinate(x), roundCoordinate(y)]);
      if (Math.abs(ringSignedArea(ring)) < (index === 0 ? 5e-5 : 1e-7)) continue;
      // Source GeoJSON rings use clockwise outer rings for d3-geo spherical
      // path winding. polygon-clipping emits the opposite winding.
      const signed = ringSignedArea(ring);
      const shouldBeNegative = index === 0;
      if ((shouldBeNegative && signed > 0) || (!shouldBeNegative && signed < 0)) {
        ring = [...ring].reverse();
      }
      if (ring.length >= 4) rings.push(ring);
    }
    if (rings.length > 0) polygons.push(rings);
  }
  return polygons;
}

// ---------------------------------------------------------------------------
// Communities: project the canon city markers into the same coordinate space
// as the province polygons, then fill in secondary settlements for provinces
// with only one or two recorded cities.
// ---------------------------------------------------------------------------

// Linear conversion fitted to Terena's canon city markers and province anchors.
// It maps the 1912 x 948 source map pixels into fictional longitude/latitude.
function edgeKey(a, b) {
  const first = `${a[0].toFixed(6)},${a[1].toFixed(6)}`;
  const second = `${b[0].toFixed(6)},${b[1].toFixed(6)}`;
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

// Real province borders come from shared source edges. Cross-province districts
// get paired bridge sites on both sides of a shared segment so each piece
// reaches the border at the same place.
function provinceBorderInfo(provinces) {
  const edgesByProvince = new Map();
  for (const province of provinces.features) {
    const id = province.properties.id;
    const edges = new Map();
    for (const polygon of toMultiPolygon(province.geometry)) {
      for (const ring of polygon) {
        for (let index = 0; index < ring.length - 1; index += 1) {
          const a = ring[index];
          const b = ring[index + 1];
          const key = edgeKey(a, b);
          if (!edges.has(key)) edges.set(key, { a, b });
        }
      }
    }
    edgesByProvince.set(id, edges);
  }
  const borders = new Map();
  const adjacency = new Map();
  const ids = [...edgesByProvince.keys()];
  for (const id of ids) adjacency.set(id, new Set());
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const left = ids[i];
      const right = ids[j];
      const segments = [];
      for (const [key, edge] of edgesByProvince.get(left)) {
        if (!edgesByProvince.get(right).has(key)) continue;
        segments.push({
          a: edge.a,
          b: edge.b,
          mid: [(edge.a[0] + edge.b[0]) / 2, (edge.a[1] + edge.b[1]) / 2],
        });
      }
      if (segments.length === 0) continue;
      const pairKey = left < right ? `${left}|${right}` : `${right}|${left}`;
      borders.set(pairKey, segments);
      adjacency.get(left).add(right);
      adjacency.get(right).add(left);
    }
  }
  return { borders, adjacency };
}

function inwardBorderPoint(provinceMulti, segment, anchor) {
  const mid = segment.mid;
  const dx = segment.b[0] - segment.a[0];
  const dy = segment.b[1] - segment.a[1];
  const length = Math.hypot(dx, dy) || 1;
  for (const sign of [1, -1]) {
    const nx = (-dy / length) * sign;
    const ny = (dx / length) * sign;
    for (const offset of [0.04, 0.025, 0.012]) {
      const point = [mid[0] + nx * offset, mid[1] + ny * offset];
      if (pointInMulti(point, provinceMulti)) return point;
    }
  }
  const ax = anchor[0] - mid[0];
  const ay = anchor[1] - mid[1];
  const anchorLength = Math.hypot(ax, ay) || 1;
  for (const offset of [0.04, 0.025, 0.012]) {
    const point = [mid[0] + (ax / anchorLength) * offset, mid[1] + (ay / anchorLength) * offset];
    if (pointInMulti(point, provinceMulti)) return point;
  }
  return mid;
}

function corridorPoints(provinceMulti, start, end) {
  const straight = [];
  const steps = Math.max(1, Math.ceil(distance(start, end) / 0.045));
  let straightInside = true;
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps;
    const point = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
    if (!pointInMulti(point, provinceMulti)) {
      straightInside = false;
      break;
    }
  }
  if (straightInside) {
    const count = Math.max(1, Math.round(distance(start, end) / 0.3));
    for (let index = 1; index < count; index += 1) {
      const t = index / count;
      straight.push([start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]);
    }
    return straight;
  }
  const grid = interiorGrid(provinceMulti);
  if (grid.cells.length === 0) return straight;
  const nearestCell = (target) => {
    let best = grid.cells[0];
    let bestDistance = Infinity;
    for (const cell of grid.cells) {
      const value = Math.hypot(cell.x - target[0], cell.y - target[1]);
      if (value < bestDistance) {
        bestDistance = value;
        best = cell;
      }
    }
    return best;
  };
  const startCell = nearestCell(start);
  const endCell = nearestCell(end);
  const lookup = new Map(grid.cells.map((cell) => [`${cell.row}:${cell.column}`, cell]));
  const previous = new Map();
  const queue = [startCell];
  const seen = new Set([`${startCell.row}:${startCell.column}`]);
  let found = false;
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === endCell) {
      found = true;
      break;
    }
    for (const [rowStep, columnStep] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ]) {
      const key = `${current.row + rowStep}:${current.column + columnStep}`;
      const next = lookup.get(key);
      if (!next || seen.has(key)) continue;
      seen.add(key);
      previous.set(key, current);
      queue.push(next);
    }
  }
  if (!found) return straight;
  const path = [];
  let cursor = endCell;
  while (cursor && cursor !== startCell) {
    path.unshift([cursor.x, cursor.y]);
    cursor = previous.get(`${cursor.row}:${cursor.column}`);
  }
  if (cursor === startCell) path.unshift([startCell.x, startCell.y]);
  const points = [];
  let last = start;
  for (const node of path) {
    const segmentSteps = Math.max(1, Math.round(distance(last, node) / 0.3));
    for (let step = 1; step <= segmentSteps; step += 1) {
      const t = step / segmentSteps;
      const point = [last[0] + (node[0] - last[0]) * t, last[1] + (node[1] - last[1]) * t];
      if (pointInMulti(point, provinceMulti)) points.push(point);
    }
    last = node;
  }
  return points;
}

// Choose which border segments carry each cross-province district's bridge
// sites. Districts sharing a border are matched to border segments in the same
// order as their anchors along that border, so gateways on both sides stay
// non-crossing and every district can join its gateways inside each province.
function districtGatewaySegments(provinces, districts) {
  const { borders, adjacency } = provinceBorderInfo(provinces);
  const result = new Map();
  const crossings = [];
  const add = (provinceId, districtId, segment, otherId) => {
    let byDistrict = result.get(provinceId);
    if (!byDistrict) {
      byDistrict = new Map();
      result.set(provinceId, byDistrict);
    }
    const list = byDistrict.get(districtId) ?? [];
    list.push(segment);
    byDistrict.set(districtId, list);
    if (provinceId === segment.origin) {
      crossings.push({ districtId, provinceA: provinceId, provinceB: otherId, segment });
    }
  };
  const requestsByPair = new Map();
  for (const district of districts) {
    const shareIds = district.province_population_shares.map((row) => row.province_id);
    if (shareIds.length < 2) continue;
    const desired = weightedProvinceAnchor(district);
    const visited = new Set();
    for (const start of shareIds) {
      if (visited.has(start)) continue;
      const component = [];
      const queue = [start];
      visited.add(start);
      while (queue.length > 0) {
        const current = queue.shift();
        component.push(current);
        for (const next of shareIds) {
          if (visited.has(next)) continue;
          if (!adjacency.get(current)?.has(next)) continue;
          visited.add(next);
          queue.push(next);
        }
      }
      if (component.length < 2) continue;
      const connected = [component[0]];
      const gatewayLoad = new Map();
      for (let index = 1; index < component.length; index += 1) {
        const provinceId = component[index];
        let best = null;
        for (const other of connected) {
          if (!adjacency.get(provinceId)?.has(other)) continue;
          const pairKey = provinceId < other ? `${provinceId}|${other}` : `${other}|${provinceId}`;
          const segments = borders.get(pairKey) ?? [];
          for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
            const segment = segments[segmentIndex];
            const load = (gatewayLoad.get(provinceId) ?? 0) + (gatewayLoad.get(other) ?? 0);
            const score = distance(segment.mid, desired) + load * 0.5;
            if (!best || score < best.score) {
              best = { score, pairKey, other };
            }
          }
        }
        if (!best) continue;
        connected.push(provinceId);
        gatewayLoad.set(provinceId, (gatewayLoad.get(provinceId) ?? 0) + 1);
        gatewayLoad.set(best.other, (gatewayLoad.get(best.other) ?? 0) + 1);
        const list = requestsByPair.get(best.pairKey) ?? [];
        list.push({
          districtId: district.id,
          origin: provinceId,
          other: best.other,
          anchor: desired,
        });
        requestsByPair.set(best.pairKey, list);
      }
    }
  }
  for (const [pairKey, requests] of requestsByPair) {
    const segments = borders.get(pairKey) ?? [];
    if (segments.length === 0) continue;
    let minAnchorX = Infinity;
    let maxAnchorX = -Infinity;
    let minAnchorY = Infinity;
    let maxAnchorY = -Infinity;
    for (const request of requests) {
      minAnchorX = Math.min(minAnchorX, request.anchor[0]);
      maxAnchorX = Math.max(maxAnchorX, request.anchor[0]);
      minAnchorY = Math.min(minAnchorY, request.anchor[1]);
      maxAnchorY = Math.max(maxAnchorY, request.anchor[1]);
    }
    const axis = maxAnchorX - minAnchorX >= maxAnchorY - minAnchorY ? 0 : 1;
    const project = (point) => point[axis];
    const segmentOrder = segments
      .map((segment, segmentIndex) => ({
        segment,
        segmentIndex,
        value: project(segment.mid),
      }))
      .sort((left, right) => left.value - right.value || left.segmentIndex - right.segmentIndex);
    const ordered = [...requests].sort(
      (left, right) =>
        project(left.anchor) - project(right.anchor) ||
        left.districtId.localeCompare(right.districtId)
    );
    const count = Math.min(ordered.length, segmentOrder.length);
    if (count === 0) continue;
    // Order-preserving assignment of districts to border segments with the
    // smallest total distance to each district's anchor.
    const cost = Array.from({ length: count + 1 }, () => Array(segmentOrder.length).fill(Infinity));
    const take = Array.from({ length: count + 1 }, () => Array(segmentOrder.length).fill(false));
    for (let i = 0; i < segmentOrder.length; i += 1) {
      cost[1][i] = Math.abs(segmentOrder[i].value - project(ordered[0].anchor));
      take[1][i] = true;
    }
    for (let j = 2; j <= count; j += 1) {
      for (let i = j - 1; i < segmentOrder.length; i += 1) {
        for (let previous = j - 2; previous < i; previous += 1) {
          if (cost[j - 1][previous] === Infinity) continue;
          const candidate =
            cost[j - 1][previous] +
            Math.abs(segmentOrder[i].value - project(ordered[j - 1].anchor));
          if (candidate < cost[j][i]) {
            cost[j][i] = candidate;
            take[j][i] = true;
          }
        }
      }
    }
    let bestEnd = -1;
    let bestCost = Infinity;
    for (let i = count - 1; i < segmentOrder.length; i += 1) {
      if (cost[count][i] < bestCost) {
        bestCost = cost[count][i];
        bestEnd = i;
      }
    }
    const positions = new Array(count).fill(-1);
    let cursor = bestEnd;
    for (let j = count; j >= 1; j -= 1) {
      positions[j - 1] = cursor;
      let previous = cursor - 1;
      while (previous >= 0 && cost[j - 1][previous] === Infinity) previous -= 1;
      cursor = previous;
    }
    for (let j = 0; j < count; j += 1) {
      const request = ordered[j];
      const entry = segmentOrder[positions[j]];
      const tagged = { ...entry.segment, origin: request.origin };
      add(request.origin, request.districtId, tagged, request.other);
      add(request.other, request.districtId, tagged, request.origin);
    }
  }
  result.crossings = crossings;
  return result;
}

function roundMultiForClipping(multi) {
  return multi
    .map((polygon) =>
      polygon
        .map((ring) => {
          const points = [];
          for (const [x, y] of ring) {
            const point = [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5];
            const last = points[points.length - 1];
            if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point);
          }
          if (points.length > 2) {
            const first = points[0];
            const last = points[points.length - 1];
            if (first[0] !== last[0] || first[1] !== last[1]) points.push([first[0], first[1]]);
          }
          return points;
        })
        .filter((ring) => ring.length >= 4)
    )
    .filter((polygon) => polygon.length > 0);
}

function safeIntersection(a, b) {
  if (!a || a.length === 0 || !b || b.length === 0) return [];
  try {
    return pc.intersection(a, b) ?? [];
  } catch {
    /* fall through to rounded retry */
  }
  try {
    const rounded = roundMultiForClipping(a);
    if (rounded.length === 0) return [];
    return pc.intersection(rounded, roundMultiForClipping(b)) ?? [];
  } catch {
    return null;
  }
}

function splitCellComponents(cell) {
  if (!cell || cell.length === 0) return [];
  let normalized;
  try {
    normalized = normalizeCellsForClipping(pc.union(cell));
  } catch {
    normalized = normalizeCellsForClipping(cell);
  }
  const total = multiArea(normalized);
  if (total <= 0) return normalized;
  return normalized.filter((polygon) => polygonArea(polygon) > total * 1e-6);
}

function outerRingSign(ring) {
  return ringSignedArea(ring) >= 0 ? 1 : -1;
}

function neighbourAcrossBoundary(component, entries, ownId) {
  const ring = component[0];
  const sign = outerRingSign(ring);
  const hits = new Map();
  const step = Math.max(1, Math.floor((ring.length - 1) / 32));
  for (let index = 0; index < ring.length - 1; index += step) {
    const a = ring[index];
    const b = ring[index + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) continue;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const nx = (sign * dy) / length;
    const ny = (-sign * dx) / length;
    const probe = [mid[0] + nx * 0.015, mid[1] + ny * 0.015];
    for (const entry of entries) {
      if (entry.id === ownId) continue;
      if (entry.comps.some((polygon) => pointInMulti(probe, [polygon]))) {
        hits.set(entry.id, (hits.get(entry.id) ?? 0) + 1);
      }
    }
  }
  let bestId = null;
  let bestHits = 0;
  for (const [id, value] of hits) {
    if (value > bestHits || (value === bestHits && bestId != null && id < bestId)) {
      bestId = id;
      bestHits = value;
    }
  }
  if (bestId) return bestId;
  const centroid = ringCentroid(ring);
  let bestDistance = Infinity;
  let fallbackId = null;
  for (const entry of entries) {
    if (entry.id === ownId) continue;
    for (const polygon of entry.comps) {
      const value = distanceToMultiBoundary(centroid, [polygon]);
      if (value < bestDistance) {
        bestDistance = value;
        fallbackId = entry.id;
      }
    }
  }
  return fallbackId;
}

// Keep one connected component per district and hand detached fragments to the
// adjoining district they share the most border with.
function enforceCellConnectivity(cells, sitesByDistrict, forcedByDistrict = new Map()) {
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    const entries = [...cells.entries()].map(([id, cell]) => ({
      id,
      comps: splitCellComponents(cell),
      sites: sitesByDistrict.get(id) ?? [],
      forced: forcedByDistrict.get(id) ?? [],
    }));
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    for (const entry of entries) {
      if (entry.comps.length <= 1) continue;
      let primary = 0;
      let bestScore = -Infinity;
      for (const [index, polygon] of entry.comps.entries()) {
        const forcedInside = entry.forced.filter((point) => pointInMulti(point, [polygon])).length;
        const sitesInside = entry.sites.filter((point) => pointInMulti(point, [polygon])).length;
        const score = forcedInside * 1e6 + sitesInside * 1e3 + polygonArea(polygon);
        if (score > bestScore) {
          bestScore = score;
          primary = index;
        }
      }
      const kept = [entry.comps[primary]];
      const detached = entry.comps.filter((_, index) => index !== primary);
      entry.comps = kept;
      for (const component of detached) {
        const targetId = neighbourAcrossBoundary(component, entries, entry.id);
        if (targetId && byId.has(targetId)) {
          byId.get(targetId).comps.push(component);
          changed = true;
        } else {
          kept.push(component);
        }
      }
    }
    for (const entry of entries) cells.set(entry.id, entry.comps);
    if (!changed) break;
  }
}

function siteVoronoiAdjacency(sites, provinceMulti, bounds) {
  const adjacency = sites.map(() => new Set());
  const minX = bounds.minX;
  const maxX = bounds.maxX;
  const minY = bounds.minY;
  const maxY = bounds.maxY;
  for (let leftIndex = 0; leftIndex < sites.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < sites.length; rightIndex += 1) {
      const left = sites[leftIndex];
      const right = sites[rightIndex];
      const mid = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
      const dx = right[0] - left[0];
      const dy = right[1] - left[1];
      const length = Math.hypot(dx, dy);
      if (length < 1e-9) continue;
      const dirX = -dy / length;
      const dirY = dx / length;
      let tMin = -Infinity;
      let tMax = Infinity;
      if (Math.abs(dirX) > 1e-9) {
        const t1 = (minX - mid[0]) / dirX;
        const t2 = (maxX - mid[0]) / dirX;
        tMin = Math.max(tMin, Math.min(t1, t2));
        tMax = Math.min(tMax, Math.max(t1, t2));
      } else if (mid[0] < minX || mid[0] > maxX) {
        continue;
      }
      if (Math.abs(dirY) > 1e-9) {
        const t1 = (minY - mid[1]) / dirY;
        const t2 = (maxY - mid[1]) / dirY;
        tMin = Math.max(tMin, Math.min(t1, t2));
        tMax = Math.min(tMax, Math.max(t1, t2));
      } else if (mid[1] < minY || mid[1] > maxY) {
        continue;
      }
      if (!(tMin <= tMax)) continue;
      const samples = Math.max(2, Math.ceil((tMax - tMin) / 0.035));
      let touching = false;
      for (let sample = 0; sample <= samples; sample += 1) {
        const t = tMin + ((tMax - tMin) * sample) / samples;
        const point = [mid[0] + dirX * t, mid[1] + dirY * t];
        if (!pointInMulti(point, provinceMulti)) continue;
        const own = (point[0] - left[0]) ** 2 + (point[1] - left[1]) ** 2;
        let nearestOther = Infinity;
        for (let otherIndex = 0; otherIndex < sites.length; otherIndex += 1) {
          if (otherIndex === leftIndex || otherIndex === rightIndex) continue;
          const other = sites[otherIndex];
          const value = (point[0] - other[0]) ** 2 + (point[1] - other[1]) ** 2;
          if (value < nearestOther) nearestOther = value;
        }
        if (own <= nearestOther + 1e-9) {
          touching = true;
          break;
        }
      }
      if (touching) {
        adjacency[leftIndex].add(rightIndex);
        adjacency[rightIndex].add(leftIndex);
      }
    }
  }
  return adjacency;
}

function cityPoint(city) {
  return [
    0.07738582093990777 * city.x - 0.004568112502079128 * city.y - 72.03139353504527,
    0.008875616000933182 * city.x - 0.07545637164265716 * city.y + 41.241884438404725,
  ];
}

function interiorGrid(multi) {
  const xs = [];
  const ys = [];
  for (const polygon of multi) {
    for (const [x, y] of polygon[0]) {
      xs.push(x);
      ys.push(y);
    }
  }
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const width = Math.max(0.1, maxX - minX);
  const height = Math.max(0.1, maxY - minY);
  const columns = Math.max(14, Math.min(46, Math.round(width / 0.24)));
  const rows = Math.max(14, Math.min(46, Math.round(height / 0.24)));
  const points = [];
  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = minX + ((column + 0.5) / columns) * width;
      const y = minY + ((row + 0.5) / rows) * height;
      if (!pointInMulti([x, y], multi)) continue;
      points.push([x, y]);
      cells.push({ x, y, row, column });
    }
  }
  return {
    bounds: { minX, maxX, minY, maxY, width, height },
    points,
    cells,
  };
}

function primaryComponents(multi) {
  const mainComponentArea = Math.max(...multi.map((polygon) => polygonArea(polygon)), 0);
  return multi.filter((polygon) => polygonArea(polygon) >= mainComponentArea * 0.15);
}

function chooseCommunitySites(province, associatedConstituencies, cities, provinceAnchor) {
  const multi = toMultiPolygon(province.geometry);
  // Settlements cluster on a province's main landmass. Excluding tiny offshore
  // components from site selection prevents a thinly populated island from
  // pulling a whole small-share constituency out to sea.
  const inhabitedComponents = primaryComponents(multi);
  const grid = interiorGrid(inhabitedComponents);
  const points = grid.points;
  const centroid = multiCentroid(inhabitedComponents);
  const nearestInterior = (target) => {
    if (pointInMulti(target, multi)) return target;
    let best = points[0] ?? centroid;
    let bestDistance = Infinity;
    for (const point of points) {
      const value = distance(point, target);
      if (value < bestDistance) {
        bestDistance = value;
        best = point;
      }
    }
    return best;
  };

  const recordedCities = cities
    .filter((city) => city.province_id === province.properties.id)
    .sort(
      (a, b) => b.source_population_weight - a.source_population_weight || a.id.localeCompare(b.id)
    )
    .map((city) => nearestInterior(cityPoint(city)));

  const needed = associatedConstituencies.length;
  const sites = recordedCities.slice(0, needed);
  if (sites.length === 0) sites.push(nearestInterior(centroid));

  const diagonal = Math.hypot(
    Math.max(...multi.flatMap((polygon) => polygon[0].map((point) => point[0]))) -
      Math.min(...multi.flatMap((polygon) => polygon[0].map((point) => point[0]))),
    Math.max(...multi.flatMap((polygon) => polygon[0].map((point) => point[1]))) -
      Math.min(...multi.flatMap((polygon) => polygon[0].map((point) => point[1])))
  );

  // Farthest-point sampling produces county-town spacing without a grid. The
  // gentle edge-distance preference keeps sites away from inaccessible coast
  // and border tips.
  const edgeMarginTarget = Math.max(0.05, diagonal * 0.05);
  const candidates = points.length > 0 ? points : [centroid];
  while (sites.length < needed) {
    let best = null;
    let bestScore = -1;
    for (const candidate of candidates) {
      if (sites.some((site) => distance(site, candidate) < 0.03)) continue;
      let minDistance = Infinity;
      for (const site of sites) minDistance = Math.min(minDistance, distance(site, candidate));
      const edge =
        Math.min(edgeMarginTarget, distanceToMultiBoundary(candidate, multi)) / edgeMarginTarget;
      const score = minDistance * (0.9 + 0.1 * edge);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (!best) {
      // Degenerate tiny province fallback: nudge around the interior anchor.
      const angle = (sites.length * 2 * Math.PI) / Math.max(3, needed) + 0.37;
      best = nearestInterior([
        centroid[0] + Math.cos(angle) * diagonal * 0.08,
        centroid[1] + Math.sin(angle) * diagonal * 0.08,
      ]);
    }
    sites.push(best);
  }

  const seed = provinceAnchor;
  // Stable site ordering prevents floating-point or iteration drift.
  sites.sort((a, b) => a[0] - b[0] || a[1] - b[1] || distance(a, seed) - distance(b, seed));
  return { multi, inhabitedComponents, sites, centroid, points, diagonal, grid };
}

function matchDistrictsToSites(province, associatedConstituencies, sites, points, provinceAnchor) {
  const provinceMulti = toMultiPolygon(province.geometry);
  const targetByDistrict = new Map();
  for (const { district, share } of associatedConstituencies) {
    const resolved =
      (district.province_population_shares?.length ?? 0) === 1
        ? primaryCityTarget(district, province, provinceMulti, provinceAnchor)
        : weightedProvinceAnchor(district);
    targetByDistrict.set(district.id, {
      point: resolved,
      share,
      district,
    });
  }

  // Assign each constituency piece to the closest unused community site. For a
  // cross-province district, weighting the full province set keeps the seed
  // near the border shared with its sister pieces.
  const assignments = new Map();
  const remainingSites = [...sites];
  const usedSites = new Set();
  const ordered = associatedConstituencies
    .map((entry) => {
      const target = targetByDistrict.get(entry.district.id).point;
      const targetInside = pointInMulti(target, provinceMulti)
        ? target
        : nearestInteriorFor(target, points);
      return { ...entry, target: targetInside };
    })
    .sort((a, b) => {
      const aNearest = Math.min(...remainingSites.map((site) => distance(site, a.target)));
      const bNearest = Math.min(...remainingSites.map((site) => distance(site, b.target)));
      return aNearest - bNearest || a.district.id.localeCompare(b.district.id);
    });
  for (const entry of ordered) {
    let bestSite = null;
    let bestDistance = Infinity;
    for (const site of remainingSites) {
      if (usedSites.has(site)) continue;
      const value = distance(site, entry.target);
      if (value < bestDistance) {
        bestDistance = value;
        bestSite = site;
      }
    }
    if (!bestSite) {
      bestSite = provinceAnchor;
    }
    usedSites.add(bestSite);
    assignments.set(entry.district.id, bestSite);
  }
  return assignments;
}

function nearestInteriorFor(point, points) {
  let best = points[0] ?? point;
  let bestDistance = Infinity;
  for (const candidate of points) {
    const value = distance(point, candidate);
    if (value < bestDistance) {
      bestDistance = value;
      best = candidate;
    }
  }
  return best;
}

let geographyById = null;

function weightedProvinceAnchor(district) {
  const cache = geographyById.provinceAnchor;
  let x = 0;
  let y = 0;
  let total = 0;
  for (const share of district.province_population_shares) {
    const anchor = cache.get(share.province_id);
    if (!anchor) continue;
    x += anchor[0] * share.share;
    y += anchor[1] * share.share;
    total += share.share;
  }
  return total > 0 ? [x / total, y / total] : [...geographyById.defaultAnchor];
}

function primaryCityTarget(district, province, provinceMulti, provinceAnchor) {
  const name = (district.name ?? "").toLowerCase();
  const cities = geographyById.citiesByProvince.get(province.properties.id) ?? [];
  for (const city of cities) {
    if (name.includes(city.name.toLowerCase())) return city.point;
  }
  if (name.includes("city")) return provinceAnchor;
  const centroid = multiCentroid(provinceMulti);
  const directional = [
    [name.includes("north"), [0, 0.22]],
    [name.includes("south"), [0, -0.22]],
    [name.includes("east"), [0.22, 0]],
    [name.includes("west"), [-0.22, 0]],
  ]
    .filter(([matches]) => matches)
    .reduce((sum, [, vector]) => [sum[0] + vector[0], sum[1] + vector[1]], [0, 0]);
  if (directional[0] || directional[1]) {
    const candidate = [centroid[0] + directional[0], centroid[1] + directional[1]];
    if (pointInMulti(candidate, provinceMulti)) return candidate;
  }
  const angle = ((district.district_number ?? 0) * 2.399963229728653) % (2 * Math.PI);
  const candidate = [centroid[0] + Math.cos(angle) * 0.14, centroid[1] + Math.sin(angle) * 0.14];
  return pointInMulti(candidate, provinceMulti) ? candidate : provinceAnchor;
}

// ---------------------------------------------------------------------------
// Power diagram: weighted Voronoi cells allocate each province's territory in
// proportion to the real population held by every constituency piece.
// ---------------------------------------------------------------------------

function halfPlanePolygon(seedA, seedB, weightA, weightB, center, extent) {
  // |p - a|^2 - wa <= |p - b|^2 - wb
  // 2 p . (b - a) <= |b|^2 - |a|^2 + wa - wb
  const a = 2 * (seedB[0] - seedA[0]);
  const b = 2 * (seedB[1] - seedA[1]);
  const c =
    seedB[0] * seedB[0] +
    seedB[1] * seedB[1] -
    (seedA[0] * seedA[0] + seedA[1] * seedA[1]) +
    weightA -
    weightB;
  const norm = Math.hypot(a, b);
  if (norm < 1e-12) return null;
  const nx = a / norm;
  const ny = b / norm;
  const px = (c * a) / (norm * norm);
  const py = (c * b) / (norm * norm);
  const dx = -ny;
  const dy = nx;
  const length = Math.max(extent * 4 + distance([px, py], center) * 2, 40);
  // The quad lies on the included side (p . n <= c); the line runs through
  // (px, py) in direction (-ny, nx).
  const p1 = [px + dx * length, py + dy * length];
  const p2 = [px - dx * length, py - dy * length];
  const p3 = [px - dx * length - nx * length, py - dy * length - ny * length];
  const p4 = [px + dx * length - nx * length, py + dy * length - ny * length];
  return [[[p1, p2, p3, p4, [...p1]]]];
}

function computePowerCells(
  provinceMulti,
  assignments,
  targetArea,
  center,
  extent,
  maxIterations = 64
) {
  const entries = [...assignments.entries()].map(([districtId, site]) => ({
    districtId,
    site: [...site],
    weight: 0,
    target: targetArea.get(districtId),
    cell: provinceMulti,
    area: 0,
  }));
  if (entries.length === 1) {
    const only = entries[0];
    only.cell = provinceMulti;
    only.area = multiArea(provinceMulti);
    return new Map([[only.districtId, only.cell]]);
  }
  const totalArea = entries.reduce((sum, entry) => sum + entry.target, 0);
  const nearestScale = Math.max(
    0.08,
    Math.min(
      ...entries.flatMap((entry, index) =>
        entries
          .filter((_, otherIndex) => otherIndex !== index)
          .map((other) => distance(entry.site, other.site))
      )
    )
  );
  const weightScale = Math.max(0.02, nearestScale * nearestScale);

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    for (const entry of entries) {
      let cell = provinceMulti;
      for (const other of entries) {
        if (other === entry) continue;
        const halfPlane = halfPlanePolygon(
          entry.site,
          other.site,
          entry.weight,
          other.weight,
          center,
          extent
        );
        if (!halfPlane) continue;
        cell = pc.intersection(cell, halfPlane);
        if (!cell || cell.length === 0) {
          cell = [];
          break;
        }
      }
      entry.cell = cell ?? [];
      entry.area = multiArea(entry.cell);
    }
    if (iteration === maxIterations - 1) break;

    let moved = 0;
    for (const entry of entries) {
      const actual = Math.max(entry.area, totalArea * 1e-7);
      const perimeter = Math.max(
        multiPerimeter(entry.cell.length ? entry.cell : provinceMulti),
        0.15
      );
      let nearest = Infinity;
      for (const other of entries) {
        if (other === entry) continue;
        nearest = Math.min(nearest, distance(entry.site, other.site));
      }
      const delta = (2 * nearest * (entry.target - actual)) / perimeter;
      const capped = Math.max(-1.2 * weightScale, Math.min(1.2 * weightScale, delta * 0.7));
      entry.weight += capped;
      if (entry.area <= totalArea * 1e-8) entry.weight += 0.25 * weightScale;
      moved += Math.abs(capped);
    }
    const mean = entries.reduce((sum, entry) => sum + entry.weight, 0) / entries.length;
    for (const entry of entries) {
      entry.weight -= mean;
      entry.weight = Math.max(-24 * weightScale, Math.min(24 * weightScale, entry.weight));
    }
    if (moved < totalArea * 1e-8) break;
  }

  // Guarantee every piece has a non-empty cell. If a tiny piece starved, fall
  // back to its site's nearest region by assigning a small polygon around the
  // site clipped to the province. This is rare and keeps the partition total.
  for (const entry of entries) {
    if (entry.area > totalArea * 1e-9) continue;
    const radius = Math.max(0.015, Math.sqrt((entry.target / Math.PI) * 0.35));
    const ring = Array.from({ length: 17 }, (_, index) => {
      const angle = (index * 2 * Math.PI) / 16;
      return [entry.site[0] + Math.cos(angle) * radius, entry.site[1] + Math.sin(angle) * radius];
    });
    entry.cell = normalizeCellsForClipping(pc.intersection(provinceMulti, [ring]));
    entry.area = multiArea(entry.cell);
  }

  // In degenerate cases where fallback patches would overlap, fall back to
  // unweighted Voronoi cells for that province so the province still partitions.
  const overlaps = hasInternalOverlap(entries, provinceMulti);
  if (overlaps) {
    return computeUnweightedVoronoi(provinceMulti, assignments, center, extent);
  }
  return new Map(entries.map((entry) => [entry.districtId, entry.cell]));
}

function normalizeCellsForClipping(cells) {
  if (!cells) return [];
  if (cells.length === 0) return [];
  // pc.intersection returns MultiPolygon geometry (array of polygons).
  return cells;
}

function hasInternalOverlap(entries, provinceMulti) {
  const totalArea = multiArea(provinceMulti);
  const summed = entries.reduce((sum, entry) => sum + entry.area, 0);
  return Math.abs(summed - totalArea) > totalArea * 0.02;
}

function computeUnweightedVoronoi(provinceMulti, assignments, center, extent) {
  const entries = [...assignments.entries()].map(([districtId, site]) => ({
    districtId,
    site: [...site],
  }));
  const result = new Map();
  for (const entry of entries) {
    let cell = provinceMulti;
    for (const other of entries) {
      if (other === entry) continue;
      const halfPlane = halfPlanePolygon(entry.site, other.site, 0, 0, center, extent);
      if (!halfPlane) continue;
      cell = pc.intersection(cell, halfPlane);
      if (!cell || cell.length === 0) {
        cell = [];
        break;
      }
    }
    result.set(entry.districtId, cell ?? []);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Gentle terrain-following curvature. Both sides of every internal border are
// densified with the same canonical points and displaced by the same smooth
// field, weighted to zero on the province boundary so coastlines and province
// outlines remain untouched.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Community clusters: districts are unions of several settlement sites, not
// single-seed wedges. Seeds grow into compact clusters over the province grid,
// then a grouped power diagram balances each district's area to its population
// share. Shared boundaries follow small, terrain-curved community borders.
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nearestInteriorIn(multi, points, target, fallback) {
  if (pointInMulti(target, multi)) return target;
  let best = fallback ?? points[0] ?? target;
  let bestDistance = Infinity;
  for (const point of points) {
    const value = distance(point, target);
    if (value < bestDistance) {
      bestDistance = value;
      best = point;
    }
  }
  return best;
}

function chooseMicroSites(province, siteInfo, cities, needed, extraSites = []) {
  const rng = mulberry32(hashString(`terena-district-communities:${province.properties.id}`));
  const inhabited = siteInfo.inhabitedComponents;
  const points = siteInfo.points;
  const fallback = siteInfo.centroid;
  const spacing = Math.max(0.09, siteInfo.diagonal * 0.045);
  const sites = [];
  const tryAdd = (candidate, minDistance = spacing) => {
    if (sites.some((site) => distance(site, candidate) < minDistance)) return false;
    sites.push(candidate);
    return true;
  };
  const recorded = cities
    .filter((city) => city.province_id === province.properties.id)
    .sort(
      (a, b) => b.source_population_weight - a.source_population_weight || a.id.localeCompare(b.id)
    )
    .map((city) => nearestInteriorIn(inhabited, points, cityPoint(city), fallback));
  for (const point of recorded) tryAdd(point);
  for (const point of siteInfo.sites) tryAdd(point);
  const targetCount = Math.max(8, Math.min(36, needed * 3));
  const edgeMargin = Math.max(0.03, siteInfo.diagonal * 0.035);
  let guard = 0;
  while (sites.length < targetCount && guard < targetCount * 4) {
    guard += 1;
    let best = null;
    let bestScore = -1;
    for (const candidate of points) {
      let nearest = Infinity;
      let tooClose = false;
      for (const site of sites) {
        const value = distance(site, candidate);
        if (value < spacing * 0.65) {
          tooClose = true;
          break;
        }
        if (value < nearest) nearest = value;
      }
      if (tooClose) continue;
      const edge = Math.min(1, distanceToMultiBoundary(candidate, inhabited) / edgeMargin);
      const score = nearest * (0.82 + 0.18 * edge) * (0.82 + rng() * 0.36);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (!best) break;
    const jitter = spacing * 0.22;
    const jittered = [best[0] + (rng() * 2 - 1) * jitter, best[1] + (rng() * 2 - 1) * jitter];
    if (!tryAdd(pointInMulti(jittered, inhabited) ? jittered : best, spacing * 0.55)) {
      tryAdd(best, 0.01);
    }
  }
  const forced = extraSites.filter(
    (point) => point && Number.isFinite(point[0]) && Number.isFinite(point[1])
  );
  const keptSites = sites.filter(
    (site) => !forced.some((point) => distance(site, point) < spacing * 0.9)
  );
  for (const point of forced) {
    if (!keptSites.some((site) => distance(site, point) < 0.008)) keptSites.push(point);
  }
  return keptSites;
}

function buildSiteGraph(sites, grid, inhabited, forcedSites = []) {
  let active = sites.slice();
  const forcedSet = new Set(forcedSites);
  let assignment = new Map();
  let counts = [];
  for (let pass = 0; pass < 4; pass += 1) {
    assignment = new Map();
    counts = new Array(active.length).fill(0);
    for (const cell of grid.cells) {
      const point = [cell.x, cell.y];
      if (!pointInMulti(point, inhabited)) continue;
      let best = -1;
      let bestDistance = Infinity;
      for (let index = 0; index < active.length; index += 1) {
        const value = distance(active[index], point);
        if (value < bestDistance) {
          bestDistance = value;
          best = index;
        }
      }
      if (best < 0) continue;
      assignment.set(`${cell.row}:${cell.column}`, best);
      counts[best] += 1;
    }
    // A border bridge site can sit closer to a neighbour's grid cell than to
    // its own. Give every forced site one cell so it stays in the site graph.
    for (const forcedSite of forcedSet) {
      const index = active.indexOf(forcedSite);
      if (index < 0 || counts[index] > 0) continue;
      let bestCell = null;
      let bestDistance = Infinity;
      for (const cell of grid.cells) {
        const point = [cell.x, cell.y];
        if (!pointInMulti(point, inhabited)) continue;
        const value = distance(point, forcedSite);
        if (value < bestDistance) {
          bestDistance = value;
          bestCell = cell;
        }
      }
      if (!bestCell) continue;
      assignment.set(`${bestCell.row}:${bestCell.column}`, index);
      counts[index] = 1;
    }
    const kept = active.filter((_, index) => counts[index] > 0);
    if (kept.length === active.length || kept.length === 0) break;
    active = kept;
  }
  const adjacency = active.map(() => new Set());
  for (const cell of grid.cells) {
    if (!pointInMulti([cell.x, cell.y], inhabited)) continue;
    const a = assignment.get(`${cell.row}:${cell.column}`);
    if (a == null) continue;
    for (const [rowStep, columnStep] of [
      [0, 1],
      [1, 0],
    ]) {
      const b = assignment.get(`${cell.row + rowStep}:${cell.column + columnStep}`);
      if (b == null || b === a) continue;
      adjacency[a].add(b);
      adjacency[b].add(a);
    }
  }
  return { sites: active, gridCounts: counts, adjacency };
}

function assignSitesToDistricts(
  associated,
  primaryAssignments,
  graph,
  targetArea,
  forcedByDistrict = new Map()
) {
  const { sites, gridCounts, adjacency } = graph;
  const districts = associated.map((entry) => entry.district);
  const forcedIndexByDistrict = new Map();
  for (const district of districts) {
    const points = forcedByDistrict.get(district.id) ?? [];
    const indices = [];
    for (const point of points) {
      let match = -1;
      let bestDistance = Infinity;
      for (let index = 0; index < sites.length; index += 1) {
        const value = distance(sites[index], point);
        if (value < bestDistance) {
          bestDistance = value;
          match = index;
        }
      }
      if (match >= 0 && bestDistance < 0.05 && !indices.includes(match)) indices.push(match);
    }
    if (indices.length > 0) forcedIndexByDistrict.set(district.id, indices);
  }
  const owner = new Array(sites.length).fill(null);
  const current = new Map(districts.map((district) => [district.id, 0]));
  for (const [districtId, indices] of forcedIndexByDistrict) {
    for (const index of indices) {
      if (owner[index] != null) continue;
      owner[index] = districtId;
      current.set(districtId, (current.get(districtId) ?? 0) + gridCounts[index]);
    }
  }
  const targetPoints = new Map();
  const totalTargetArea =
    districts.reduce((sum, district) => sum + (targetArea.get(district.id) ?? 0), 0) || 1;
  const totalGrid = Math.max(
    1,
    gridCounts.reduce((sum, value) => sum + value, 0)
  );
  for (const district of districts) {
    targetPoints.set(
      district.id,
      ((targetArea.get(district.id) ?? 0) / totalTargetArea) * totalGrid
    );
  }
  const seedByDistrict = new Map();
  const usedSeeds = new Set();
  const ordered = [...districts].sort(
    (a, b) => (targetArea.get(b.id) ?? 0) - (targetArea.get(a.id) ?? 0) || a.id.localeCompare(b.id)
  );
  for (const district of ordered) {
    const target = primaryAssignments.get(district.id) ?? sites[0];
    let best = -1;
    let bestDistance = Infinity;
    for (let index = 0; index < sites.length; index += 1) {
      if (usedSeeds.has(index) || owner[index] != null) continue;
      const value = distance(sites[index], target);
      if (value < bestDistance) {
        bestDistance = value;
        best = index;
      }
    }
    if (best < 0) {
      best = sites.findIndex((_, index) => !usedSeeds.has(index) && owner[index] == null);
    }
    if (best < 0) {
      const forced = forcedIndexByDistrict.get(district.id);
      if (forced && forced.length > 0) seedByDistrict.set(district.id, forced[0]);
      continue;
    }
    usedSeeds.add(best);
    seedByDistrict.set(district.id, best);
    owner[best] = district.id;
    current.set(district.id, (current.get(district.id) ?? 0) + gridCounts[best]);
  }
  let remaining = sites.filter((_, index) => owner[index] == null).length;
  let guard = 0;
  while (remaining > 0 && guard < sites.length * 12) {
    guard += 1;
    let pick = null;
    for (const district of districts) {
      const target = targetPoints.get(district.id) ?? 0;
      const actual = current.get(district.id) ?? 0;
      const deficit = target - actual;
      const ratio = deficit / Math.max(1, target);
      const seed = sites[seedByDistrict.get(district.id)] ?? sites[0];
      let candidate = -1;
      let candidateScore = -Infinity;
      for (let index = 0; index < sites.length; index += 1) {
        if (owner[index] != null) continue;
        let touches = false;
        for (const neighbor of adjacency[index]) {
          if (owner[neighbor] === district.id) {
            touches = true;
            break;
          }
        }
        if (!touches) continue;
        const score = -distance(sites[index], seed);
        if (score > candidateScore) {
          candidateScore = score;
          candidate = index;
        }
      }
      if (candidate < 0) continue;
      const priority = (deficit > 0 ? 10 : 0) + ratio;
      if (!pick || priority > pick.priority) {
        pick = { districtId: district.id, site: candidate, priority };
      }
    }
    if (!pick) {
      for (let index = 0; index < sites.length; index += 1) {
        if (owner[index] != null) continue;
        let bestNeighbor = -1;
        let bestDistance = Infinity;
        for (const neighbor of adjacency[index]) {
          if (owner[neighbor] == null) continue;
          const value = distance(sites[index], sites[neighbor]);
          if (value < bestDistance) {
            bestDistance = value;
            bestNeighbor = neighbor;
          }
        }
        const districtId =
          bestNeighbor >= 0
            ? owner[bestNeighbor]
            : [...districts].sort(
                (a, b) =>
                  distance(sites[index], sites[seedByDistrict.get(a.id) ?? 0]) -
                  distance(sites[index], sites[seedByDistrict.get(b.id) ?? 0])
              )[0].id;
        owner[index] = districtId;
        current.set(districtId, (current.get(districtId) ?? 0) + gridCounts[index]);
        remaining -= 1;
      }
      break;
    }
    owner[pick.site] = pick.districtId;
    current.set(pick.districtId, (current.get(pick.districtId) ?? 0) + gridCounts[pick.site]);
    remaining -= 1;
  }
  const sitesByDistrict = new Map(districts.map((district) => [district.id, []]));
  for (let index = 0; index < sites.length; index += 1) {
    const districtId = owner[index] ?? districts[0].id;
    sitesByDistrict.get(districtId).push(sites[index]);
  }
  for (const [districtId, list] of sitesByDistrict) {
    if (list.length > 0) continue;
    const seed = sites[seedByDistrict.get(districtId)] ?? sites[0];
    sitesByDistrict.set(districtId, [seed]);
  }
  return sitesByDistrict;
}

function computeGroupedPowerCells(
  provinceMulti,
  sitesByDistrict,
  targetArea,
  center,
  extent,
  maxIterations = 36,
  forcedByDistrict = new Map()
) {
  const entries = [...sitesByDistrict.entries()].map(([districtId, sites]) => ({
    districtId,
    sites,
    weight: 0,
    target: targetArea.get(districtId) ?? 0,
    siteCells: [],
    area: 0,
  }));
  if (entries.length === 1) {
    return new Map([[entries[0].districtId, provinceMulti]]);
  }
  const totalArea = entries.reduce((sum, entry) => sum + entry.target, 0);
  let nearestScale = Infinity;
  for (const entry of entries) {
    for (const other of entries) {
      if (other === entry) continue;
      for (const site of entry.sites) {
        for (const otherSite of other.sites) {
          nearestScale = Math.min(nearestScale, distance(site, otherSite));
        }
      }
    }
  }
  if (!Number.isFinite(nearestScale)) nearestScale = Math.max(0.05, extent * 0.1);
  const weightScale = Math.max(0.01, nearestScale * nearestScale);

  const buildCells = () => {
    for (const entry of entries) {
      const siteCells = [];
      let area = 0;
      for (const site of entry.sites) {
        let siteCell = provinceMulti;
        for (const other of entries) {
          for (const otherSite of other.sites) {
            if (other === entry && otherSite === site) continue;
            const halfPlane = halfPlanePolygon(
              site,
              otherSite,
              entry.weight,
              other.weight,
              center,
              extent
            );
            if (!halfPlane) continue;
            siteCell = safeIntersection(siteCell, halfPlane);
            if (siteCell === null) {
              siteCell = [];
              break;
            }
            if (siteCell.length === 0) {
              siteCell = [];
              break;
            }
          }
          if (!siteCell || siteCell.length === 0) break;
        }
        if (siteCell && siteCell.length > 0) {
          siteCells.push(siteCell);
          area += multiArea(siteCell);
        }
      }
      entry.siteCells = siteCells;
      entry.area = area;
    }
  };

  const runOptimization = (iterations) => {
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      buildCells();
      if (iteration === iterations - 1) break;
      const deviations = entries.map(
        (entry) => Math.abs(entry.area - entry.target) / Math.max(entry.target, totalArea * 1e-6)
      );
      if (Math.max(...deviations) < 0.035) break;

      let moved = 0;
      for (const entry of entries) {
        const actual = Math.max(entry.area, totalArea * 1e-7);
        const perimeter = Math.max(
          multiPerimeter(
            entry.siteCells.length > 0 ? entry.siteCells.flatMap((cell) => cell) : provinceMulti
          ),
          0.15
        );
        let nearest = Infinity;
        for (const other of entries) {
          if (other === entry) continue;
          for (const site of entry.sites) {
            for (const otherSite of other.sites) {
              nearest = Math.min(nearest, distance(site, otherSite));
            }
          }
        }
        if (!Number.isFinite(nearest)) nearest = nearestScale;
        const delta = (2 * nearest * (entry.target - actual)) / perimeter;
        const capped = Math.max(-1.2 * weightScale, Math.min(1.2 * weightScale, delta * 0.65));
        entry.weight += capped;
        if (entry.area <= totalArea * 1e-8) entry.weight += 0.25 * weightScale;
        moved += Math.abs(capped);
      }
      const mean = entries.reduce((sum, entry) => sum + entry.weight, 0) / entries.length;
      for (const entry of entries) {
        entry.weight -= mean;
        entry.weight = Math.max(-28 * weightScale, Math.min(28 * weightScale, entry.weight));
      }
      if (moved < totalArea * 1e-7) break;
    }
  };

  const mergeCells = () => {
    const merged = new Map();
    let failed = false;
    for (const entry of entries) {
      if (entry.siteCells.length === 0) {
        const site = entry.sites[0];
        const radius = Math.max(
          0.012,
          Math.sqrt((Math.max(entry.target, totalArea * 1e-5) / Math.PI) * 0.35)
        );
        const ring = Array.from({ length: 17 }, (_, index) => {
          const angle = (index * 2 * Math.PI) / 16;
          return [site[0] + Math.cos(angle) * radius, site[1] + Math.sin(angle) * radius];
        });
        const piece = safeIntersection(provinceMulti, [ring]);
        merged.set(entry.districtId, normalizeCellsForClipping(piece ?? []));
        continue;
      }
      if (entry.siteCells.length === 1) {
        merged.set(entry.districtId, normalizeCellsForClipping(entry.siteCells[0]));
        continue;
      }
      try {
        const snapped = entry.siteCells.map((cell) => roundMultiForClipping(cell));
        const union = pc.union(...snapped);
        merged.set(entry.districtId, normalizeCellsForClipping(union));
      } catch {
        failed = true;
        break;
      }
    }
    if (failed) return null;
    const summed = [...merged.values()].reduce((sum, cell) => sum + multiArea(cell), 0);
    const provinceArea = multiArea(provinceMulti);
    if (Math.abs(summed - provinceArea) > provinceArea * 0.02) return null;
    return merged;
  };

  let result = null;
  for (let attempt = 0; attempt < 1; attempt += 1) {
    runOptimization(attempt === 0 ? maxIterations : 16);
    buildCells();
    result = mergeCells();
    if (!result) break;
    const split = entries.filter(
      (entry) => splitCellComponents(result.get(entry.districtId) ?? []).length > 1
    );
    if (split.length === 0) break;
    if (attempt === 6) break;
    const mean = entries.reduce((sum, entry) => sum + entry.weight, 0) / entries.length;
    const factor = split.length > entries.length / 2 ? 0.72 : 0.82;
    for (const entry of entries) entry.weight = mean + (entry.weight - mean) * factor;
  }
  if (!result) {
    const seedAssignments = new Map(entries.map((entry) => [entry.districtId, entry.sites[0]]));
    const fallback = computeUnweightedVoronoi(provinceMulti, seedAssignments, center, extent);
    enforceCellConnectivity(fallback, sitesByDistrict, forcedByDistrict);
    return fallback;
  }
  enforceCellConnectivity(result, sitesByDistrict, forcedByDistrict);
  return result;
}

function planarizeCells(cells) {
  const vertices = [];
  const seen = new Set();
  for (const cell of cells.values()) {
    for (const polygon of cell) {
      for (const ring of polygon) {
        for (let index = 0; index < ring.length - 1; index += 1) {
          const point = ring[index];
          const key = `${Math.round(point[0] * 1e6)}:${Math.round(point[1] * 1e6)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          vertices.push(point);
        }
      }
    }
  }
  const tolerance = 2e-5;
  const splitCuts = (start, end) => {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 1e-12) return [];
    const cuts = [];
    for (const vertex of vertices) {
      const t = ((vertex[0] - start[0]) * dx + (vertex[1] - start[1]) * dy) / lengthSquared;
      if (t <= 1e-7 || t >= 1 - 1e-7) continue;
      const px = start[0] + dx * t;
      const py = start[1] + dy * t;
      if (Math.hypot(vertex[0] - px, vertex[1] - py) > tolerance) continue;
      if (cuts.length > 0 && Math.abs(cuts[cuts.length - 1].t - t) < 1e-7) continue;
      cuts.push({ t, point: [vertex[0], vertex[1]] });
    }
    cuts.sort((a, b) => a.t - b.t);
    return cuts.map((cut) => cut.point);
  };
  const result = new Map();
  for (const [districtId, cell] of cells) {
    const polygons = [];
    for (const polygon of cell) {
      const rings = [];
      for (const ring of polygon) {
        const points = [];
        for (let index = 0; index < ring.length - 1; index += 1) {
          const start = ring[index];
          const end = ring[index + 1];
          points.push(start);
          for (const cut of splitCuts(start, end)) points.push(cut);
        }
        points.push(ring[0]);
        const cleaned = [];
        for (const point of points) {
          const last = cleaned[cleaned.length - 1];
          if (last && distance(last, point) < 1e-9) continue;
          cleaned.push(point);
        }
        if (cleaned.length >= 4) rings.push(cleaned);
      }
      if (rings.length > 0) polygons.push(rings);
    }
    result.set(districtId, polygons);
  }
  return result;
}

function densifyAndCurve(cell, provinceMulti, maxSegmentLength = 0.24) {
  const boundaryWidth = 0.45;
  const amplitude = 0.085;
  const warp = (point, weight) => {
    if (weight <= 0) return point;
    const [x, y] = point;
    const dx =
      Math.sin(0.61 * y + 0.43 * x + 0.8) * amplitude +
      Math.cos(0.37 * x - 0.52 * y - 0.4) * amplitude * 0.55;
    const dy =
      Math.cos(0.55 * x + 0.31 * y + 0.25) * amplitude +
      Math.sin(0.43 * y - 0.36 * x + 1.1) * amplitude * 0.55;
    return [x + dx * weight, y + dy * weight];
  };
  const weights = (point) => {
    const edgeDistance = distanceToMultiBoundary(point, provinceMulti);
    const t = Math.max(0, Math.min(1, edgeDistance / boundaryWidth));
    return t * t;
  };
  const densifyRing = (ring) => {
    const out = [];
    for (let i = 0; i < ring.length - 1; i += 1) {
      const start = ring[i];
      const end = ring[i + 1];
      const length = distance(start, end);
      const steps = Math.max(1, Math.ceil(length / maxSegmentLength));
      for (let step = 0; step < steps; step += 1) {
        const t = step / steps;
        const point = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
        out.push(warp(point, weights(point)));
      }
    }
    const last = ring[ring.length - 1];
    out.push(warp(last, weights(last)));
    return out;
  };
  return cell.map((polygon) => polygon.map(densifyRing));
}

// ---------------------------------------------------------------------------
// Connected grid partition. Each province is divided into small lattice
// cells; every district grows one connected region from community seeds and
// paired border gateways, so district territory is contiguous by construction
// instead of being repaired after a weighted Voronoi split.
// ---------------------------------------------------------------------------

const TERRITORY_GRID_STEP = 0.07;

function safeDifference(a, b) {
  if (!a || a.length === 0) return [];
  if (!b || b.length === 0) return a;
  try {
    return pc.difference(a, b) ?? [];
  } catch {
    try {
      return pc.difference(roundMultiForClipping(a), roundMultiForClipping(b)) ?? [];
    } catch {
      return [];
    }
  }
}

function buildProvinceGrid(province, gridStep, gridOrigin) {
  const provinceMulti = toMultiPolygon(province.geometry);
  const inhabited = primaryComponents(provinceMulti);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const polygon of inhabited) {
    for (const [x, y] of polygon[0]) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  // All provinces share one global lattice so cells on both sides of a
  // provincial border are cut on the same lattice lines.
  const originX = gridOrigin[0];
  const originY = gridOrigin[1];
  const cols = Math.ceil((maxX - originX) / gridStep) + 1;
  const rows = Math.ceil((maxY - originY) / gridStep) + 1;
  const marked = new Set();
  const addSquare = (col, row) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    marked.add(`${col}:${row}`);
  };
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const cx = originX + (col + 0.5) * gridStep;
      const cy = originY + (row + 0.5) * gridStep;
      if (pointInMulti([cx, cy], inhabited)) addSquare(col, row);
    }
  }
  const markSegmentCells = (a, b) => {
    let cx = Math.floor((a[0] - originX) / gridStep);
    let cy = Math.floor((a[1] - originY) / gridStep);
    addSquare(cx, cy);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(gridStep / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(gridStep / dy) : Infinity;
    let tMaxX =
      dx !== 0
        ? (dx > 0 ? originX + (cx + 1) * gridStep - a[0] : a[0] - (originX + cx * gridStep)) /
          Math.abs(dx)
        : Infinity;
    let tMaxY =
      dy !== 0
        ? (dy > 0 ? originY + (cy + 1) * gridStep - a[1] : a[1] - (originY + cy * gridStep)) /
          Math.abs(dy)
        : Infinity;
    let guard = 0;
    while (guard < 20000) {
      guard += 1;
      if (tMaxX < tMaxY) {
        if (tMaxX > 1) break;
        cx += stepX;
        tMaxX += tDeltaX;
      } else {
        if (tMaxY > 1) break;
        cy += stepY;
        tMaxY += tDeltaY;
      }
      addSquare(cx, cy);
    }
  };
  for (const polygon of inhabited) {
    for (const ring of polygon) {
      for (let index = 0; index < ring.length - 1; index += 1) {
        markSegmentCells(ring[index], ring[index + 1]);
      }
    }
  }
  const cells = new Map();
  const cellsBySquare = new Map();
  for (const key of marked) {
    const [col, row] = key.split(":").map(Number);
    const x0 = originX + col * gridStep;
    const y0 = originY + row * gridStep;
    const x1 = x0 + gridStep;
    const y1 = y0 + gridStep;
    const ring = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0],
    ];
    const insideAll =
      pointInMulti([x0, y0], inhabited) &&
      pointInMulti([x1, y0], inhabited) &&
      pointInMulti([x1, y1], inhabited) &&
      pointInMulti([x0, y1], inhabited);
    let polygon;
    if (insideAll) {
      polygon = normalizeMultiForOutput([[ring]]);
    } else {
      const piece = safeIntersection([ring], inhabited);
      if (!piece || piece.length === 0) continue;
      polygon = normalizeMultiForOutput(piece);
    }
    // A lattice square clipped to a province can contain more than one
    // connected piece (for example around a coastal inlet). Keep each piece
    // as its own cell so a district never inherits a detached sliver with a
    // cell it owns.
    const components = polygon
      .map((component) => [component])
      .filter((component) => multiArea(component) >= 1e-6)
      .sort((a, b) => multiArea(b) - multiArea(a));
    if (components.length === 0) continue;
    const squareCells = cellsBySquare.get(key) ?? [];
    for (let componentIndex = 0; componentIndex < components.length; componentIndex += 1) {
      const component = components[componentIndex];
      const area = multiArea(component);
      const [cx, cy] = ringCentroid(component[0][0]);
      const id = componentIndex === 0 ? key : `${key}#${componentIndex}`;
      const cell = {
        id,
        key,
        col,
        row,
        polygon: component,
        area,
        cx,
        cy,
        neighbors: new Set(),
        gatewayOf: null,
        seedOwner: null,
        seed: false,
      };
      cells.set(id, cell);
      squareCells.push(cell);
    }
    cellsBySquare.set(key, squareCells);
  }
  // Geometric adjacency: two cells are neighbours only when their polygons
  // really share a boundary segment. Probing across every cell edge also
  // avoids false lattice links at coastal inlets and at point contacts.
  const probeDistance = 4e-4;
  const cellAtPoint = (px, py) => {
    const pcol = Math.floor((px - originX) / gridStep);
    const prow = Math.floor((py - originY) / gridStep);
    const candidates = cellsBySquare.get(`${pcol}:${prow}`);
    if (!candidates) return null;
    for (const candidate of candidates) {
      if (pointInMulti([px, py], candidate.polygon)) return candidate;
    }
    return null;
  };
  for (const cell of cells.values()) {
    for (const polygon of cell.polygon) {
      for (const ring of polygon) {
        for (let index = 0; index < ring.length - 1; index += 1) {
          const a = ring[index];
          const b = ring[index + 1];
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const length = Math.hypot(dx, dy);
          if (length < 1e-6) continue;
          const mx = (a[0] + b[0]) / 2;
          const my = (a[1] + b[1]) / 2;
          for (const sign of [1, -1]) {
            const other = cellAtPoint(
              mx + (-dy / length) * sign * probeDistance,
              my + (dx / length) * sign * probeDistance
            );
            if (!other || other.id === cell.id) continue;
            cell.neighbors.add(other.id);
            other.neighbors.add(cell.id);
          }
        }
      }
    }
  }
  const provinceArea = multiArea(provinceMulti);
  return { cells, inhabited, provinceMulti, provinceArea, originX, originY, gridStep, cols, rows };
}

class MinHeap {
  constructor() {
    this.items = [];
  }
  push(priority, value) {
    const items = this.items;
    items.push({ priority, value });
    let index = items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (items[parent].priority <= items[index].priority) break;
      [items[parent], items[index]] = [items[index], items[parent]];
      index = parent;
    }
  }
  pop() {
    const items = this.items;
    if (items.length === 0) return null;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0) {
      items[0] = last;
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = index * 2 + 2;
        let smallest = index;
        if (left < items.length && items[left].priority < items[smallest].priority) smallest = left;
        if (right < items.length && items[right].priority < items[smallest].priority)
          smallest = right;
        if (smallest === index) break;
        [items[smallest], items[index]] = [items[index], items[smallest]];
        index = smallest;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

function unionCellPolygons(cellList) {
  const pieces = [];
  for (const cell of cellList) {
    for (const polygon of cell.polygon) pieces.push(polygon);
  }
  if (pieces.length === 0) return [];
  let accumulated = [];
  for (let start = 0; start < pieces.length; start += 40) {
    const chunk = pieces.slice(start, start + 40).map((polygon) => [polygon]);
    let mergedChunk;
    try {
      mergedChunk = normalizeMultiForOutput(pc.union(...chunk));
    } catch {
      mergedChunk = [];
      for (const piece of chunk) {
        try {
          mergedChunk = mergedChunk.length
            ? normalizeMultiForOutput(pc.union(mergedChunk, piece))
            : normalizeMultiForOutput(piece);
        } catch {
          /* leave cell out only when clipping cannot express it */
        }
      }
    }
    if (mergedChunk.length === 0) continue;
    if (accumulated.length === 0) {
      accumulated = mergedChunk;
    } else {
      try {
        accumulated = normalizeMultiForOutput(pc.union(accumulated, mergedChunk));
      } catch {
        accumulated = [...accumulated, ...mergedChunk];
      }
    }
  }
  return accumulated;
}

function allocateProvinceCells({
  province,
  provinceId,
  provinceMulti,
  associated,
  targetArea,
  mainTargetArea,
  assignments,
  gatewayCellIds,
  prebuiltGrid,
}) {
  const grid = prebuiltGrid ?? buildProvinceGrid(province, TERRITORY_GRID_STEP, [0, 0]);
  const { cells, inhabited } = grid;
  const districts = associated.map((entry) => entry.district);
  const districtById = new Map(districts.map((district) => [district.id, district]));
  // Gateway cells were chosen globally so both sides of every provincial
  // border agree on the same lattice square and share a border edge.
  const gatewayCellsByDistrict = new Map();
  for (const district of districts) {
    const ids = gatewayCellIds?.get(district.id) ?? [];
    gatewayCellsByDistrict.set(district.id, ids.map((id) => cells.get(id)).filter(Boolean));
  }
  // Seeds: gateway cells, plus a community anchor seed for districts whose
  // main body lives in this province (or that have no mainland gateway).
  const seedsByDistrict = new Map();
  const inhabitedArea = multiArea(inhabited);
  for (const district of districts) {
    const gatewayCells = gatewayCellsByDistrict.get(district.id) ?? [];
    const seeds = new Set(gatewayCells.map((cell) => cell.id));
    for (const cell of gatewayCells) {
      cell.seedOwner = district.id;
    }
    // Crossing districts grow from their border gateways only: one seed per
    // gateway keeps every piece connected without a separate interior anchor
    // that could be cut off by neighbouring districts.
    const wantsMainSeed = gatewayCells.length === 0;
    if (wantsMainSeed) {
      const targetPoint = assignments.get(district.id) ?? [grid.originX, grid.originY];
      let best = null;
      let bestDistance = Infinity;
      for (const cell of cells.values()) {
        if (cell.gatewayOf || cell.seedOwner) continue;
        // Avoid seeds in tiny pockets closed off by existing gateway or seed
        // cells, which would stop growth before the district reaches its target.
        let closedNeighbors = 0;
        for (const neighborId of cell.neighbors) {
          const neighbor = cells.get(neighborId);
          if (neighbor && (neighbor.gatewayOf || neighbor.seedOwner)) closedNeighbors += 1;
        }
        const value =
          (cell.cx - targetPoint[0]) ** 2 + (cell.cy - targetPoint[1]) ** 2 + closedNeighbors * 5;
        if (value < bestDistance) {
          bestDistance = value;
          best = cell;
        }
      }
      if (best) {
        best.seedOwner = district.id;
        best.seed = true;
        seeds.add(best.id);
      }
    }
    seedsByDistrict.set(district.id, [...seeds]);
  }
  // Trunks: connect each district's seeds inside the province with a short
  // path that avoids other districts' seeds and gateways.
  const ownedBy = new Map();
  const ownedArea = new Map(districts.map((district) => [district.id, 0]));
  const claim = (cellId, districtId) => {
    const previous = ownedBy.get(cellId);
    if (previous === districtId) return;
    const cell = cells.get(cellId);
    if (!cell) return;
    if (previous) ownedArea.set(previous, (ownedArea.get(previous) ?? 0) - cell.area);
    ownedBy.set(cellId, districtId);
    ownedArea.set(districtId, (ownedArea.get(districtId) ?? 0) + cell.area);
  };
  for (const district of districts) {
    for (const cellId of seedsByDistrict.get(district.id) ?? []) claim(cellId, district.id);
  }
  // Corridors: when a district holds several gateway seeds in this province,
  // join them before growth so neighbouring districts cannot grow between
  // them. Corridor order matters on a planar grid, so try several orders and
  // keep the one that connects the most districts' gateways.
  const isProtectedCell = (cellId) => {
    const cell = cells.get(cellId);
    return Boolean(cell && (cell.gatewayOf || cell.seed || cell.seedOwner));
  };
  const corridorDistricts = districts.filter(
    (district) => (seedsByDistrict.get(district.id)?.length ?? 0) >= 2
  );
  const seedSnapshotOwned = new Map(ownedBy);
  const seedSnapshotArea = new Map(ownedArea);
  const seedSpan = (district) => {
    const points = (seedsByDistrict.get(district.id) ?? [])
      .map((cellId) => cells.get(cellId))
      .filter(Boolean);
    let max = 0;
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        max = Math.max(max, Math.hypot(points[i].cx - points[j].cx, points[i].cy - points[j].cy));
      }
    }
    return max;
  };
  const corridorOrders = [];
  if (corridorDistricts.length > 0) {
    const byId = [...corridorDistricts].sort((a, b) => a.id.localeCompare(b.id));
    corridorOrders.push(
      [...byId].reverse(),
      byId,
      [...corridorDistricts].sort((a, b) => seedSpan(a) - seedSpan(b)),
      [...corridorDistricts].sort((a, b) => seedSpan(b) - seedSpan(a)),
      [...corridorDistricts].sort(
        (a, b) =>
          (seedsByDistrict.get(a.id)?.length ?? 0) - (seedsByDistrict.get(b.id)?.length ?? 0)
      ),
      [...corridorDistricts].sort(
        (a, b) =>
          (seedsByDistrict.get(b.id)?.length ?? 0) - (seedsByDistrict.get(a.id)?.length ?? 0)
      )
    );
  }
  const corridorConnected = (district) => {
    const seedIds = seedsByDistrict.get(district.id) ?? [];
    if (seedIds.length < 2) return true;
    const seen = new Set([seedIds[0]]);
    const queue = [seedIds[0]];
    while (queue.length > 0) {
      const current = queue.pop();
      for (const neighborId of cells.get(current)?.neighbors ?? []) {
        if (seen.has(neighborId) || ownedBy.get(neighborId) !== district.id) continue;
        seen.add(neighborId);
        queue.push(neighborId);
      }
    }
    return seedIds.every((id) => seen.has(id));
  };
  let bestCorridorState = null;
  for (const order of corridorOrders) {
    ownedBy.clear();
    ownedArea.clear();
    for (const district of districts) ownedArea.set(district.id, 0);
    for (const [cellId, owner] of seedSnapshotOwned) ownedBy.set(cellId, owner);
    for (const [districtId, area] of seedSnapshotArea) ownedArea.set(districtId, area);
    for (const district of order) {
      const seedIds = seedsByDistrict.get(district.id) ?? [];
      const connected = new Set([seedIds[0]]);
      for (let index = 1; index < seedIds.length; index += 1) {
        const targetSeed = seedIds[index];
        const dist = new Map();
        const prev = new Map();
        const heap = new MinHeap();
        for (const id of connected) {
          dist.set(id, 0);
          heap.push(0, id);
        }
        let found = null;
        while (heap.size > 0) {
          const top = heap.pop();
          const cur = top.value;
          if (top.priority > (dist.get(cur) ?? Infinity)) continue;
          if (cur === targetSeed) {
            found = cur;
            break;
          }
          const cell = cells.get(cur);
          if (!cell) continue;
          for (const neighborId of cell.neighbors) {
            if (!cells.has(neighborId)) continue;
            const owner = ownedBy.get(neighborId);
            let stepCost;
            if (owner === district.id) {
              stepCost = 0.01;
            } else {
              if (owner || isProtectedCell(neighborId)) continue;
              stepCost = 1;
            }
            const candidate = top.priority + stepCost;
            if (candidate < (dist.get(neighborId) ?? Infinity)) {
              dist.set(neighborId, candidate);
              prev.set(neighborId, cur);
              heap.push(candidate, neighborId);
            }
          }
        }
        if (found === null) continue;
        let scan = found;
        while (scan && !connected.has(scan)) {
          claim(scan, district.id);
          connected.add(scan);
          scan = prev.get(scan);
        }
      }
    }
    const solved = corridorDistricts.filter(corridorConnected).length;
    if (!bestCorridorState || solved > bestCorridorState.solved) {
      bestCorridorState = {
        solved,
        owned: new Map(ownedBy),
        area: new Map(ownedArea),
      };
    }
    if (solved === corridorDistricts.length) break;
  }
  if (bestCorridorState) {
    ownedBy.clear();
    ownedArea.clear();
    for (const [cellId, owner] of bestCorridorState.owned) ownedBy.set(cellId, owner);
    for (const [districtId, area] of bestCorridorState.area) ownedArea.set(districtId, area);
  }
  const staysConnectedAfterRemoval = (districtId, removed) => {
    let total = 0;
    let start = null;
    for (const [cellId, owner] of ownedBy) {
      if (owner !== districtId || removed.has(cellId)) continue;
      total += 1;
      if (!start) start = cellId;
    }
    if (total === 0) return false;
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length > 0) {
      const current = queue.pop();
      for (const neighborId of cells.get(current)?.neighbors ?? []) {
        if (removed.has(neighborId) || seen.has(neighborId)) continue;
        if (ownedBy.get(neighborId) !== districtId) continue;
        seen.add(neighborId);
        queue.push(neighborId);
      }
    }
    return seen.size === total;
  };
  // Anchors for compact growth.
  const anchors = new Map();
  for (const district of districts) {
    const seedCells = (seedsByDistrict.get(district.id) ?? [])
      .map((cellId) => cells.get(cellId))
      .filter(Boolean);
    if (seedCells.length === 0) {
      anchors.set(district.id, [grid.originX, grid.originY]);
      continue;
    }
    const mainSeed = seedCells.find((cell) => cell.seed && !cell.gatewayOf);
    const chosen = mainSeed ?? seedCells[0];
    anchors.set(district.id, [chosen.cx, chosen.cy]);
  }
  // Growth is scored against the closest seed of each district so every
  // gateway and community seed region grows instead of being starved.
  const seedPointsByDistrict = new Map();
  for (const district of districts) {
    const points = (seedsByDistrict.get(district.id) ?? [])
      .map((cellId) => cells.get(cellId))
      .filter(Boolean)
      .map((cell) => [cell.cx, cell.cy]);
    seedPointsByDistrict.set(district.id, points);
  }
  // Connected growth toward each district's area target.
  const frontiers = new Map(districts.map((district) => [district.id, new Set()]));
  for (const [cellId, owner] of ownedBy) {
    const cell = cells.get(cellId);
    if (!cell) continue;
    const frontier = frontiers.get(owner);
    if (!frontier) continue;
    for (const neighborId of cell.neighbors) {
      if (!ownedBy.has(neighborId) && cells.has(neighborId)) frontier.add(neighborId);
    }
  }
  const blocked = new Set();
  let pickGuard = 0;
  while (pickGuard < cells.size * 4) {
    pickGuard += 1;
    let pickDistrict = null;
    let bestRatio = 0;
    for (const district of districts) {
      if (blocked.has(district.id)) continue;
      const target = mainTargetArea.get(district.id) ?? 0;
      const owned = ownedArea.get(district.id) ?? 0;
      const deficit = target - owned;
      if (deficit <= Math.max(1e-7, target * 0.001)) continue;
      const ratio = deficit / Math.max(target, 1e-6);
      if (ratio > bestRatio) {
        bestRatio = ratio;
        pickDistrict = district;
      }
    }
    if (!pickDistrict) break;
    const frontier = frontiers.get(pickDistrict.id);
    const seedPoints = seedPointsByDistrict.get(pickDistrict.id) ?? [];
    let bestCell = null;
    let bestScore = Infinity;
    for (const cellId of [...frontier]) {
      const cell = cells.get(cellId);
      if (!cell || ownedBy.has(cellId)) {
        frontier.delete(cellId);
        continue;
      }
      let score = Infinity;
      for (const point of seedPoints) {
        const value = (cell.cx - point[0]) ** 2 + (cell.cy - point[1]) ** 2;
        if (value < score) score = value;
      }
      if (score < bestScore) {
        bestScore = score;
        bestCell = cell;
      }
    }
    if (!bestCell) {
      blocked.add(pickDistrict.id);
      continue;
    }
    claim(bestCell.id, pickDistrict.id);
    frontier.delete(bestCell.id);
    for (const neighborId of bestCell.neighbors) {
      if (!ownedBy.has(neighborId) && cells.has(neighborId)) frontier.add(neighborId);
    }
  }
  // Give any remaining cells to the adjoining district with the smallest
  // relative overshoot so province coverage stays complete.
  let remaining = [...cells.values()].filter((cell) => !ownedBy.has(cell.id));
  let leftoverGuard = 0;
  while (remaining.length > 0 && leftoverGuard < 10) {
    leftoverGuard += 1;
    let progressed = false;
    const stillRemaining = [];
    for (const cell of remaining) {
      if (ownedBy.has(cell.id)) continue;
      let bestOwner = null;
      let bestScore = Infinity;
      for (const neighborId of cell.neighbors) {
        const owner = ownedBy.get(neighborId);
        if (!owner) continue;
        const target = mainTargetArea.get(owner) ?? 0;
        const owned = ownedArea.get(owner) ?? 0;
        const score = (owned + cell.area - target) / Math.max(target, 0.001);
        if (score < bestScore) {
          bestScore = score;
          bestOwner = owner;
        }
      }
      if (!bestOwner) {
        stillRemaining.push(cell);
        continue;
      }
      claim(cell.id, bestOwner);
      progressed = true;
    }
    remaining = stillRemaining;
    if (remaining.length > 0 && !progressed) {
      for (const cell of remaining) {
        let nearestOwner = districts[0].id;
        let nearestDistance = Infinity;
        for (const district of districts) {
          const anchor = anchors.get(district.id);
          const value = (cell.cx - anchor[0]) ** 2 + (cell.cy - anchor[1]) ** 2;
          if (value < nearestDistance) {
            nearestDistance = value;
            nearestOwner = district.id;
          }
        }
        claim(cell.id, nearestOwner);
      }
      remaining = [];
    }
  }
  // Cells in disconnected grid pockets cannot reach an owned neighbour; give
  // each to the district of the nearest owned cell so coverage stays whole.
  if (remaining.length > 0) {
    for (const cell of remaining) {
      let nearestOwner = districts[0].id;
      let nearestDistance = Infinity;
      for (const [cellId, owner] of ownedBy) {
        const other = cells.get(cellId);
        if (!other) continue;
        const value = (cell.cx - other.cx) ** 2 + (cell.cy - other.cy) ** 2;
        if (value < nearestDistance) {
          nearestDistance = value;
          nearestOwner = owner;
        }
      }
      claim(cell.id, nearestOwner);
    }
  }
  // Reconnect components: growth from several seeds can leave a district in
  // disjoint pieces. Join them with a short chain of cells from adjoining
  // districts, as long as every donor stays connected and keeps its anchors.
  const cellComponents = (districtId) => {
    const ids = new Set();
    for (const [cellId, owner] of ownedBy) {
      if (owner === districtId) ids.add(cellId);
    }
    const components = [];
    const seen = new Set();
    for (const id of ids) {
      if (seen.has(id)) continue;
      const group = [id];
      seen.add(id);
      for (let index = 0; index < group.length; index += 1) {
        for (const neighborId of cells.get(group[index])?.neighbors ?? []) {
          if (!ids.has(neighborId) || seen.has(neighborId)) continue;
          seen.add(neighborId);
          group.push(neighborId);
        }
      }
      components.push(group);
    }
    return components;
  };
  const connectOrder = [...districts].sort(
    (a, b) => (targetArea.get(a.id) ?? 0) - (targetArea.get(b.id) ?? 0) || a.id.localeCompare(b.id)
  );
  for (let pass = 0; pass < 8; pass += 1) {
    let joined = 0;
    for (const district of connectOrder) {
      const components = cellComponents(district.id);
      if (components.length <= 1) continue;
      components.sort((a, b) => b.length - a.length);
      const main = new Set(components[0]);
      for (let index = 1; index < components.length; index += 1) {
        const sourceSet = new Set(components[index]);
        const forbidden = new Set();
        let solved = false;
        for (let attempt = 0; attempt < 8 && !solved; attempt += 1) {
          const dist = new Map();
          const prev = new Map();
          const heap = new MinHeap();
          for (const id of sourceSet) {
            dist.set(id, 0);
            heap.push(0, id);
          }
          let target = null;
          while (heap.size > 0) {
            const top = heap.pop();
            const cur = top.value;
            if (top.priority > (dist.get(cur) ?? Infinity)) continue;
            if (main.has(cur)) {
              target = cur;
              break;
            }
            const cell = cells.get(cur);
            if (!cell) continue;
            for (const neighborId of cell.neighbors) {
              const neighbor = cells.get(neighborId);
              if (!neighbor) continue;
              const owner = ownedBy.get(neighborId);
              let stepCost = 1;
              if (owner === district.id) {
                stepCost = 0.01;
              } else {
                if (neighbor.gatewayOf || neighbor.seed || neighbor.seedOwner) continue;
                if (forbidden.has(neighborId)) continue;
              }
              const candidate = top.priority + stepCost;
              if (candidate < (dist.get(neighborId) ?? Infinity)) {
                dist.set(neighborId, candidate);
                prev.set(neighborId, cur);
                heap.push(candidate, neighborId);
              }
            }
          }
          if (!target) break;
          const chain = [];
          let scan = target;
          while (scan && !sourceSet.has(scan)) {
            const owner = ownedBy.get(scan);
            if (owner && owner !== district.id) chain.push(scan);
            scan = prev.get(scan);
          }
          const removedByOwner = new Map();
          for (const cellId of chain) {
            const owner = ownedBy.get(cellId);
            const set = removedByOwner.get(owner) ?? new Set();
            set.add(cellId);
            removedByOwner.set(owner, set);
          }
          let blocking = null;
          for (const [owner, removed] of removedByOwner) {
            if (staysConnectedAfterRemoval(owner, removed)) continue;
            blocking = removed;
            break;
          }
          if (blocking) {
            for (const cellId of blocking) forbidden.add(cellId);
            continue;
          }
          for (const cellId of chain) {
            claim(cellId, district.id);
            main.add(cellId);
          }
          for (const id of sourceSet) main.add(id);
          solved = true;
        }
        if (solved) joined += 1;
      }
    }
    if (joined === 0) break;
  }
  // Boundary rebalancing: if growth enclosed a district below its target,
  // transfer adjoining cells from districts with surplus, keeping the donor
  // connected. This keeps every district contiguous while matching shares.
  const districtOrder = [...districts].sort(
    (a, b) => (targetArea.get(a.id) ?? 0) - (targetArea.get(b.id) ?? 0) || a.id.localeCompare(b.id)
  );
  const ownedSets = new Map(districts.map((district) => [district.id, new Set()]));
  for (const [cellId, owner] of ownedBy) {
    const set = ownedSets.get(owner);
    if (set) set.add(cellId);
  }
  const staysConnected = (districtId, removedCellId) => {
    const owned = ownedSets.get(districtId);
    if (!owned || owned.size <= 1) return false;
    const cell = cells.get(removedCellId);
    if (!cell) return false;
    let seed = null;
    for (const neighborId of cell.neighbors) {
      if (neighborId !== removedCellId && owned.has(neighborId)) {
        seed = neighborId;
        break;
      }
    }
    if (!seed) return false;
    const seen = new Set([seed]);
    const queue = [seed];
    while (queue.length > 0) {
      const current = queue.shift();
      for (const neighborId of cells.get(current)?.neighbors ?? []) {
        if (neighborId === removedCellId || seen.has(neighborId) || !owned.has(neighborId)) {
          continue;
        }
        seen.add(neighborId);
        queue.push(neighborId);
      }
    }
    return seen.size === owned.size - 1;
  };
  for (let pass = 0; pass < 80; pass += 1) {
    let moves = 0;
    for (const district of districtOrder) {
      const target = mainTargetArea.get(district.id) ?? 0;
      const tolerance = Math.max(1e-4, target * 0.006);
      let deficit = target - (ownedArea.get(district.id) ?? 0);
      if (deficit <= tolerance) continue;
      const owned = ownedSets.get(district.id);
      let attempts = 0;
      while (deficit > tolerance && attempts < 500) {
        attempts += 1;
        const candidates = [];
        const considered = new Set();
        for (const cellId of owned) {
          const cell = cells.get(cellId);
          if (!cell) continue;
          for (const neighborId of cell.neighbors) {
            if (considered.has(neighborId)) continue;
            considered.add(neighborId);
            const owner = ownedBy.get(neighborId);
            if (!owner || owner === district.id) continue;
            const neighborCell = cells.get(neighborId);
            if (!neighborCell) continue;
            // Anchors stay with their district: moving a gateway cell would
            // cut the cross-region link, and moving a main seed loses the
            // community anchor.
            if (neighborCell.gatewayOf || neighborCell.seed || neighborCell.seedOwner) continue;
            const ownerTarget = mainTargetArea.get(owner) ?? 0;
            const ownerOwned = ownedArea.get(owner) ?? 0;
            const surplus = ownerOwned - ownerTarget;
            candidates.push({
              cellId: neighborId,
              owner,
              score: surplus / Math.max(ownerTarget, 0.01),
            });
          }
        }
        candidates.sort((left, right) => right.score - left.score);
        let transferred = null;
        let checked = 0;
        for (const candidate of candidates) {
          if (checked >= 80) break;
          checked += 1;
          if (!staysConnected(candidate.owner, candidate.cellId)) continue;
          transferred = candidate;
          break;
        }
        if (!transferred) break;
        const cell = cells.get(transferred.cellId);
        ownedSets.get(transferred.owner).delete(transferred.cellId);
        owned.add(transferred.cellId);
        ownedBy.set(transferred.cellId, district.id);
        ownedArea.set(transferred.owner, (ownedArea.get(transferred.owner) ?? 0) - cell.area);
        ownedArea.set(district.id, (ownedArea.get(district.id) ?? 0) + cell.area);
        deficit -= cell.area;
        moves += 1;
      }
    }
    if (moves === 0) break;
  }
  // Cells in one-cell-wide corridors would be pinched shut by boundary
  // smoothing, so their vertices stay fixed.
  const narrowVertices = new Set();
  for (const [cellId, owner] of ownedBy) {
    const cell = cells.get(cellId);
    if (!cell) continue;
    let sameNeighbors = 0;
    for (const neighborId of cell.neighbors) {
      if (ownedBy.get(neighborId) === owner) sameNeighbors += 1;
    }
    if (sameNeighbors > 2) continue;
    for (const polygon of cell.polygon) {
      for (const ring of polygon) {
        for (const [x, y] of ring) {
          narrowVertices.add(`${Math.round(x * 1e5)},${Math.round(y * 1e5)}`);
        }
      }
    }
  }
  const cellsByDistrict = new Map();
  for (const district of districts) {
    const list = [...ownedBy.entries()]
      .filter(([, owner]) => owner === district.id)
      .map(([cellId]) => cells.get(cellId))
      .filter(Boolean);
    cellsByDistrict.set(district.id, unionCellPolygons(list));
  }
  return { cellsByDistrict, narrowVertices };
}

// Smooth shared district boundaries with a Laplacian pass on chain interiors.
// Shared arcs move identically for both districts; junctions, coastlines and
// province borders stay fixed.
function smoothSharedBoundaries(cellsByDistrict, narrowVertices = new Set()) {
  const keyOf = (point) => `${Math.round(point[0] * 1e5)},${Math.round(point[1] * 1e5)}`;
  const edgeKeyOf = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const positions = new Map();
  const edges = new Map();
  for (const [districtId, multi] of cellsByDistrict) {
    for (const polygon of multi) {
      for (const ring of polygon) {
        for (let index = 0; index < ring.length - 1; index += 1) {
          const a = ring[index];
          const b = ring[index + 1];
          const ka = keyOf(a);
          const kb = keyOf(b);
          if (ka === kb) continue;
          if (!positions.has(ka)) positions.set(ka, [a[0], a[1]]);
          if (!positions.has(kb)) positions.set(kb, [b[0], b[1]]);
          const ek = edgeKeyOf(ka, kb);
          let edge = edges.get(ek);
          if (!edge) {
            edge = { a: ka, b: kb, owners: new Set() };
            edges.set(ek, edge);
          }
          edge.owners.add(districtId);
        }
      }
    }
  }
  const sharedAdj = new Map();
  const incident = new Map();
  const fixed = new Set(narrowVertices);
  for (const edge of edges.values()) {
    if (edge.owners.size !== 2) {
      fixed.add(edge.a);
      fixed.add(edge.b);
      continue;
    }
    for (const [from, to] of [
      [edge.a, edge.b],
      [edge.b, edge.a],
    ]) {
      let set = sharedAdj.get(from);
      if (!set) {
        set = new Set();
        sharedAdj.set(from, set);
      }
      set.add(to);
    }
  }
  for (const [ek, edge] of edges) {
    if (edge.owners.size !== 2) continue;
    for (const vertex of [edge.a, edge.b]) {
      const list = incident.get(vertex) ?? [];
      list.push(ek);
      incident.set(vertex, list);
    }
  }
  const movable = (vertex) => {
    if (fixed.has(vertex)) return false;
    const neighbors = sharedAdj.get(vertex);
    if (!neighbors || neighbors.size !== 2) return false;
    const list = incident.get(vertex) ?? [];
    let pair = null;
    for (const ek of list) {
      const owners = edges.get(ek).owners;
      if (owners.size !== 2) return false;
      const ownerKey = [...owners].sort().join("|");
      if (pair === null) pair = ownerKey;
      else if (pair !== ownerKey) return false;
    }
    return pair !== null;
  };
  const smoothed = new Map(positions);
  const smoothChain = (chain, closed) => {
    const count = chain.length;
    let points = chain.map((key) => positions.get(key).slice());
    for (let iteration = 0; iteration < 2; iteration += 1) {
      const next = points.map((point) => point.slice());
      if (closed) {
        for (let index = 0; index < count; index += 1) {
          const prev = points[(index - 1 + count) % count];
          const after = points[(index + 1) % count];
          next[index] = [
            points[index][0] + 0.35 * ((prev[0] + after[0]) / 2 - points[index][0]),
            points[index][1] + 0.35 * ((prev[1] + after[1]) / 2 - points[index][1]),
          ];
        }
      } else {
        for (let index = 1; index < count - 1; index += 1) {
          const prev = points[index - 1];
          const after = points[index + 1];
          next[index] = [
            points[index][0] + 0.35 * ((prev[0] + after[0]) / 2 - points[index][0]),
            points[index][1] + 0.35 * ((prev[1] + after[1]) / 2 - points[index][1]),
          ];
        }
      }
      points = next;
    }
    for (let index = 0; index < count; index += 1) smoothed.set(chain[index], points[index]);
  };
  const visitedEdges = new Set();
  for (const [start, neighbors] of sharedAdj) {
    if (movable(start)) continue;
    for (const first of neighbors) {
      const firstEdge = edgeKeyOf(start, first);
      if (visitedEdges.has(firstEdge)) continue;
      const chain = [start, first];
      visitedEdges.add(firstEdge);
      let previous = start;
      let current = first;
      while (movable(current)) {
        const nexts = [...(sharedAdj.get(current) ?? [])].filter((key) => key !== previous);
        if (nexts.length !== 1) break;
        const next = nexts[0];
        const ek = edgeKeyOf(current, next);
        if (visitedEdges.has(ek)) break;
        visitedEdges.add(ek);
        chain.push(next);
        previous = current;
        current = next;
      }
      smoothChain(chain, false);
    }
  }
  for (const edge of edges.values()) {
    if (edge.owners.size !== 2) continue;
    const ek = edgeKeyOf(edge.a, edge.b);
    if (visitedEdges.has(ek)) continue;
    const chain = [edge.a, edge.b];
    visitedEdges.add(ek);
    let previous = edge.a;
    let current = edge.b;
    while (current !== edge.a) {
      const nexts = [...(sharedAdj.get(current) ?? [])].filter((key) => key !== previous);
      if (nexts.length === 0) break;
      const next = nexts[0];
      const nek = edgeKeyOf(current, next);
      if (visitedEdges.has(nek)) break;
      visitedEdges.add(nek);
      if (next === edge.a) break;
      chain.push(next);
      previous = current;
      current = next;
    }
    smoothChain(chain, true);
  }
  const rebuilt = new Map();
  for (const [districtId, multi] of cellsByDistrict) {
    const polygons = [];
    for (const polygon of multi) {
      const rings = [];
      for (const ring of polygon) {
        const points = [];
        for (let index = 0; index < ring.length - 1; index += 1) {
          const key = keyOf(ring[index]);
          const point = smoothed.get(key) ?? ring[index];
          const last = points[points.length - 1];
          if (!last || Math.abs(last[0] - point[0]) > 1e-9 || Math.abs(last[1] - point[1]) > 1e-9) {
            points.push([point[0], point[1]]);
          }
        }
        if (points.length < 3) continue;
        const first = points[0];
        const last = points[points.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) points.push([first[0], first[1]]);
        rings.push(points);
      }
      if (rings.length > 0) polygons.push(rings);
    }
    rebuilt.set(districtId, normalizeMultiForOutput(polygons));
  }
  return rebuilt;
}

// ---------------------------------------------------------------------------
// Build the constituency collection from canon inputs.
// ---------------------------------------------------------------------------

function generateConstituencies() {
  const provinces = JSON.parse(fs.readFileSync(provincesPath, "utf8"));
  const geography = JSON.parse(fs.readFileSync(geographyPath, "utf8"));
  const citiesDoc = JSON.parse(fs.readFileSync(citiesPath, "utf8"));
  const previous = JSON.parse(fs.readFileSync(constituenciesPath, "utf8"));
  const previousById = new Map(previous.features.map((feature) => [feature.id, feature]));

  const cities = citiesDoc.cities.map((city) => ({
    ...city,
    point: cityPoint(city),
  }));
  const provinceFeatureById = new Map(
    provinces.features.map((feature) => [feature.properties.id, feature])
  );
  if (provinceFeatureById.size !== 21) {
    throw new Error(`Expected 21 Terena provinces, found ${provinceFeatureById.size}`);
  }

  const citiesByProvince = new Map();
  for (const city of cities) {
    const list = citiesByProvince.get(city.province_id) ?? [];
    list.push(city);
    citiesByProvince.set(city.province_id, list);
  }

  const provinceAnchor = new Map();
  for (const province of provinces.features) {
    const id = province.properties.id;
    const provinceCities = (citiesByProvince.get(id) ?? []).sort(
      (a, b) => b.source_population_weight - a.source_population_weight
    );
    if (provinceCities.length > 0) {
      let weight = 0;
      let x = 0;
      let y = 0;
      for (const city of provinceCities) {
        const value = Math.max(0.001, city.source_population_weight);
        x += city.point[0] * value;
        y += city.point[1] * value;
        weight += value;
      }
      provinceAnchor.set(id, [x / weight, y / weight]);
    } else {
      provinceAnchor.set(id, multiCentroid(toMultiPolygon(province.geometry)));
    }
  }

  geographyById = {
    cities,
    citiesByProvince,
    provinceAnchor,
    defaultAnchor: [-14, 8],
  };

  const districts = geography.constituencies;
  if (districts.length !== 48)
    throw new Error(`Expected 48 constituencies, found ${districts.length}`);
  const districtById = new Map(districts.map((district) => [district.id, district]));

  const piecesByDistrict = new Map(districts.map((district) => [district.id, []]));
  let gridMinX = Infinity;
  let gridMinY = Infinity;
  for (const province of provinces.features) {
    for (const polygon of toMultiPolygon(province.geometry)) {
      for (const [x, y] of polygon[0]) {
        gridMinX = Math.min(gridMinX, x);
        gridMinY = Math.min(gridMinY, y);
      }
    }
  }
  const gridOrigin = [
    Math.floor(gridMinX / TERRITORY_GRID_STEP) * TERRITORY_GRID_STEP,
    Math.floor(gridMinY / TERRITORY_GRID_STEP) * TERRITORY_GRID_STEP,
  ];
  const districtsByProvince = new Map();
  for (const province of provinces.features) {
    const provinceId = province.properties.id;
    const associated = [];
    for (const district of districts) {
      const share = district.province_population_shares.find(
        (row) => row.province_id === provinceId
      );
      if (share && share.share > 0) associated.push({ district, share: share.share });
    }
    districtsByProvince.set(provinceId, associated);
  }
  const gridsByProvince = new Map();
  for (const province of provinces.features) {
    const provinceId = province.properties.id;
    if ((districtsByProvince.get(provinceId) ?? []).length <= 1) continue;
    gridsByProvince.set(provinceId, buildProvinceGrid(province, TERRITORY_GRID_STEP, gridOrigin));
  }
  // Choose gateway cells for all border crossings before allocation so both
  // provinces select the same square and never disagree because of local
  // claim state.
  const gatewaySegments = districtGatewaySegments(provinces, districts);
  const usedGatewaySquares = new Set();
  const gatewayCellIdsByProvince = new Map(
    provinces.features.map((province) => [province.properties.id, new Map()])
  );
  const addGatewayCell = (provinceId, districtId, squareId) => {
    const grid = gridsByProvince.get(provinceId);
    const cell = grid?.cells.get(squareId);
    if (!grid || !cell) return;
    cell.gatewayOf = districtId;
    const byDistrict = gatewayCellIdsByProvince.get(provinceId);
    const list = byDistrict.get(districtId) ?? [];
    list.push(squareId);
    byDistrict.set(districtId, list);
  };
  for (const crossing of gatewaySegments.crossings ?? []) {
    const { districtId, provinceA, provinceB, segment } = crossing;
    const gridA = gridsByProvince.get(provinceA);
    const gridB = gridsByProvince.get(provinceB);
    const candidates = [];
    for (let step = 0; step <= 20; step += 1) {
      const t = step / 20;
      const x = segment.a[0] + (segment.b[0] - segment.a[0]) * t;
      const y = segment.a[1] + (segment.b[1] - segment.a[1]) * t;
      const fx = (x - gridOrigin[0]) / TERRITORY_GRID_STEP;
      const fy = (y - gridOrigin[1]) / TERRITORY_GRID_STEP;
      const col = Math.floor(fx);
      const row = Math.floor(fy);
      const margin = Math.min(fx - col, col + 1 - fx, fy - row, row + 1 - fy);
      const id = `${col}:${row}`;
      const existing = candidates.find((candidate) => candidate.id === id);
      if (existing) existing.margin = Math.max(existing.margin, margin);
      else candidates.push({ id, margin });
    }
    candidates.sort((a, b) => b.margin - a.margin);
    // A gateway cell must be a solid piece with at least one neighbour on
    // both sides of the border, otherwise it becomes a detached sliver.
    const usableSquare = (squareId) => {
      if (usedGatewaySquares.has(squareId)) return false;
      for (const grid of [gridA, gridB]) {
        if (!grid) continue;
        const cell = grid.cells.get(squareId);
        if (!cell || cell.area < 1.5e-4 || cell.neighbors.size === 0) return false;
      }
      return true;
    };
    const expanded = [...candidates];
    for (const candidate of candidates.slice(0, 4)) {
      const [col, row] = candidate.id.split(":").map(Number);
      for (let dcol = -1; dcol <= 1; dcol += 1) {
        for (let drow = -1; drow <= 1; drow += 1) {
          const id = `${col + dcol}:${row + drow}`;
          if (!expanded.some((entry) => entry.id === id)) {
            expanded.push({ id, margin: -1 });
          }
        }
      }
    }
    let chosen = null;
    for (const candidate of expanded) {
      if (!usableSquare(candidate.id)) continue;
      chosen = candidate.id;
      break;
    }
    if (!chosen) continue;
    usedGatewaySquares.add(chosen);
    addGatewayCell(provinceA, districtId, chosen);
    addGatewayCell(provinceB, districtId, chosen);
  }

  for (const province of provinces.features) {
    const provinceId = province.properties.id;
    const provinceMulti = toMultiPolygon(province.geometry);
    const provinceTotalPopulation = province.properties.population;
    const associated = districtsByProvince.get(provinceId) ?? [];
    if (associated.length === 0) continue;

    const anchor = provinceAnchor.get(provinceId);
    const siteInfo = chooseCommunitySites(province, associated, cities, anchor);
    const assignments = matchDistrictsToSites(
      province,
      associated,
      siteInfo.sites,
      siteInfo.points,
      anchor
    );
    const targetArea = new Map();
    for (const { district, share } of associated) {
      const absolutePopulation = district.population * share;
      targetArea.set(
        district.id,
        (absolutePopulation / provinceTotalPopulation) * multiArea(provinceMulti)
      );
    }
    let cells;
    if (associated.length === 1) {
      cells = new Map([[associated[0].district.id, provinceMulti]]);
    } else {
      // Offshore islands remain part of the province but are attached to the
      // largest coastal districts after the main landmass is apportioned. This
      // prevents an island from forcing a tiny-share constituency far above its
      // population allocation.
      const inhabited = siteInfo.inhabitedComponents;
      const inhabitedSet = new Set(inhabited);
      const offshore = provinceMulti.filter((polygon) => !inhabitedSet.has(polygon));
      const offshoreByDistrict = new Map(associated.map(({ district }) => [district.id, []]));
      const mainTargetArea = new Map(targetArea);
      const byTarget = [...associated].sort(
        (a, b) =>
          (targetArea.get(b.district.id) ?? 0) - (targetArea.get(a.district.id) ?? 0) ||
          a.district.id.localeCompare(b.district.id)
      );
      for (const component of offshore) {
        const area = polygonArea(component);
        let targetDistrict = byTarget.find(
          ({ district }) =>
            (mainTargetArea.get(district.id) ?? 0) - area >=
            Math.max(0.05 * (targetArea.get(district.id) ?? 0), 0)
        )?.district;
        if (!targetDistrict) {
          targetDistrict = [...associated].sort(
            (a, b) =>
              (mainTargetArea.get(b.district.id) ?? 0) - (mainTargetArea.get(a.district.id) ?? 0)
          )[0].district;
        }
        offshoreByDistrict.get(targetDistrict.id).push(component);
        mainTargetArea.set(
          targetDistrict.id,
          Math.max(0, (mainTargetArea.get(targetDistrict.id) ?? 0) - area)
        );
      }
      const allocated = allocateProvinceCells({
        province,
        provinceId,
        provinceMulti,
        associated,
        targetArea,
        mainTargetArea,
        assignments,
        gatewayCellIds: gatewayCellIdsByProvince.get(provinceId),
        prebuiltGrid: gridsByProvince.get(provinceId),
      });
      cells = allocated.cellsByDistrict;
      const narrowVertices = allocated.narrowVertices;
      for (const { district } of associated) {
        const cell = cells.get(district.id) ?? [];
        for (const component of offshoreByDistrict.get(district.id) ?? []) cell.push(component);
        cells.set(district.id, cell);
      }
      cells = smoothSharedBoundaries(cells, narrowVertices);
    }
    cells = planarizeCells(cells);
    for (const { district, share } of associated) {
      const cell = cells.get(district.id) ?? [];
      const curved = densifyAndCurve(cell, provinceMulti);
      piecesByDistrict.get(district.id).push({
        provinceId,
        share,
        cells: curved,
      });
    }
    if (verbose) {
      console.log(
        `Province ${provinceId}: ${associated.length} constituencies, ${siteInfo.sites.length} community sites`
      );
    }
  }

  const normalizedByDistrict = new Map();
  for (const district of districts) {
    const pieces = piecesByDistrict.get(district.id) ?? [];
    normalizedByDistrict.set(
      district.id,
      pieces.flatMap((piece) =>
        normalizeMultiForOutput(piece.cells).map((polygon) => ({
          provinceId: piece.provinceId,
          polygon,
        }))
      )
    );
  }
  // Tiny detached duplicate-province slivers are clipping artifacts sitting
  // inside a hole of another district. Move them to the surrounding district so
  // the map has no orphan enclaves and the province partition stays complete.
  const absorbedAdditions = new Map();
  for (const [districtId, entries] of normalizedByDistrict) {
    const roughArea = entries.reduce((sum, entry) => sum + multiArea([entry.polygon]), 0);
    const largestByProvince = new Map();
    for (const entry of entries) {
      const area = multiArea([entry.polygon]);
      if (area > (largestByProvince.get(entry.provinceId) ?? 0))
        largestByProvince.set(entry.provinceId, area);
    }
    const kept = entries.filter((entry) => {
      const sameProvince = entries.filter((other) => other.provinceId === entry.provinceId);
      if (sameProvince.length < 2) return true;
      const area = multiArea([entry.polygon]);
      if (!(area < roughArea * 0.005 && area < (largestByProvince.get(entry.provinceId) ?? 0)))
        return true;
      const centroid = ringCentroid(entry.polygon[0]);
      let nearestId = null;
      // Prefer a district polygon that has this sliver inside one of its holes.
      for (const [otherId, otherEntries] of normalizedByDistrict) {
        if (otherId === districtId) continue;
        for (const other of otherEntries) {
          if (other.polygon.length < 2 || !pointInRing(centroid, other.polygon[0])) continue;
          if (!other.polygon.slice(1).some((hole) => pointInRing(centroid, hole))) continue;
          nearestId = otherId;
          break;
        }
        if (nearestId) break;
      }
      // Otherwise attach the sliver to the closest district polygon in the same
      // province so the province partition keeps its full coverage.
      if (!nearestId) {
        let nearestDistance = Infinity;
        for (const [otherId, otherEntries] of normalizedByDistrict) {
          if (otherId === districtId) continue;
          for (const other of otherEntries) {
            if (other.provinceId !== entry.provinceId) continue;
            const d = distanceToMultiBoundary(centroid, [other.polygon]);
            if (d < nearestDistance) {
              nearestDistance = d;
              nearestId = otherId;
            }
          }
        }
      }
      if (nearestId !== null) {
        const additions = absorbedAdditions.get(nearestId) ?? [];
        additions.push({ provinceId: entry.provinceId, polygon: entry.polygon });
        absorbedAdditions.set(nearestId, additions);
        return false;
      }
      return true;
    });
    normalizedByDistrict.set(districtId, kept);
  }
  for (const [districtId, additions] of absorbedAdditions) {
    normalizedByDistrict.get(districtId).push(...additions);
  }

  const features = districts.map((district) => {
    const previousFeature = previousById.get(district.id);
    const entries = normalizedByDistrict.get(district.id) ?? [];
    let polygons = entries.map((entry) => entry.polygon);
    if (polygons.length > 1) {
      // Merge pieces that share a boundary (or overlap after rounding) so a
      // district crossing a province line reads as one district, not duplicate
      // seams. Remove tiny detached slivers left by clipping while keeping
      // inhabited coastal islands.
      let merged = [polygons[0]];
      for (let index = 1; index < polygons.length; index += 1) {
        merged = pc.union(merged, [polygons[index]]);
      }
      polygons = normalizeMultiForOutput(merged);
      const totalArea = multiArea(polygons);
      const kept = polygons.filter((polygon) => multiArea([polygon]) >= totalArea * 0.0002);
      if (kept.length > 0) polygons = kept;
    }
    const isCrossProvince = Boolean(district.crosses_province_boundaries);
    const geometry =
      isCrossProvince || polygons.length !== 1
        ? { type: "MultiPolygon", coordinates: polygons }
        : { type: "Polygon", coordinates: polygons[0] };
    const properties = previousFeature
      ? previousFeature.properties
      : {
          id: district.id,
          district_number: district.district_number,
          population: district.population,
          seats: district.seats,
          country_id: district.country_id,
          plurality_province_id: district.plurality_province_id,
          plurality_province_name: district.plurality_province_name,
          province_population_shares: district.province_population_shares,
          crosses_province_boundaries: district.crosses_province_boundaries,
          svg_path_id: district.svg_path_id,
        };
    // Keep authoritative atlas fields aligned with canon even if a stale
    // feature property disagreed before regeneration.
    return {
      type: "Feature",
      id: district.id,
      properties: {
        ...properties,
        id: district.id,
        district_number: district.district_number,
        population: district.population,
        seats: district.seats,
        country_id: district.country_id,
        plurality_province_id: district.plurality_province_id,
        plurality_province_name: district.plurality_province_name,
        province_population_shares: district.province_population_shares,
        crosses_province_boundaries: district.crosses_province_boundaries,
        svg_path_id: district.svg_path_id,
      },
      geometry,
    };
  });

  // Validate the generated partition before writing.
  const union = features.reduce((acc, feature) => {
    const multi = toMultiPolygon(feature.geometry);
    return acc ? pc.union(acc, multi) : multi;
  }, null);
  const landArea = multiArea(
    provinces.features.reduce((acc, feature) => {
      const multi = toMultiPolygon(feature.geometry);
      return acc ? pc.union(acc, multi) : multi;
    }, null)
  );
  const totalConstituencyArea = features.reduce(
    (sum, feature) => sum + multiArea(toMultiPolygon(feature.geometry)),
    0
  );
  if (!union || union.length === 0) throw new Error("Constituency partition produced no coverage");
  const unionArea = multiArea(union);
  if (Math.abs(unionArea - landArea) / landArea > 0.002) {
    throw new Error(
      `Constituency coverage drifted from province union: ${unionArea.toFixed(4)} vs ${landArea.toFixed(4)}`
    );
  }
  if (Math.abs(totalConstituencyArea - unionArea) / landArea > 0.01) {
    throw new Error(
      `Constituency overlaps detected: summed ${totalConstituencyArea.toFixed(4)} vs union ${unionArea.toFixed(4)}`
    );
  }
  for (const feature of features) {
    if (feature.geometry.type === "Polygon" && feature.geometry.coordinates.length < 1) {
      throw new Error(`Constituency ${feature.id} has empty polygon geometry`);
    }
    if (feature.geometry.type === "MultiPolygon" && feature.geometry.coordinates.length < 1) {
      throw new Error(`Constituency ${feature.id} has empty multipolygon geometry`);
    }
    const district = districtById.get(feature.properties.id);
    if (!district) throw new Error(`Unknown constituency ${feature.properties.id}`);
    if (feature.properties.population !== district.population) {
      throw new Error(`Constituency ${feature.id} population drifted`);
    }
    if (feature.properties.seats !== district.seats) {
      throw new Error(`Constituency ${feature.id} seats drifted`);
    }
  }
  // Reject disconnected mainland fragments before anything is written.
  const landUnion = provinces.features.reduce((acc, province) => {
    const multi = toMultiPolygon(province.geometry);
    return acc ? pc.union(acc, multi) : multi;
  }, null);
  const inhabitedLandmasses = (landUnion ?? [])
    .filter((polygon) => polygonArea(polygon) >= 0.5)
    .sort((left, right) => polygonArea(right) - polygonArea(left));
  const fragmentReport = [];
  for (const feature of features) {
    const multi = toMultiPolygon(feature.geometry);
    for (const [landIndex, landmass] of inhabitedLandmasses.entries()) {
      const pieces = (pc.intersection(multi, [landmass]) ?? []).filter(
        (polygon) => polygonArea(polygon) > 1e-4
      );
      if (pieces.length > 1) {
        const detail = pieces
          .map((polygon) => polygonArea(polygon).toFixed(3))
          .sort()
          .join("+");
        fragmentReport.push(`${feature.id}[land${landIndex}:${detail}]`);
      }
    }
  }
  if (fragmentReport.length > 0) {
    throw new Error(
      `Constituencies with disconnected mainland fragments: ${fragmentReport.join(", ")}`
    );
  }
  if (verbose) {
    console.log(
      `Partition coverage: union ${unionArea.toFixed(3)} / land ${landArea.toFixed(3)}; summed ${totalConstituencyArea.toFixed(3)}`
    );
  }

  return {
    type: "FeatureCollection",
    features,
    content_version: previous.content_version ?? geography.content_version ?? "0.3.1-predev",
  };
}

// ---------------------------------------------------------------------------
// Generate GeoJSON and public map assets.
// ---------------------------------------------------------------------------

const generated = generateConstituencies();
const generatedText = `${JSON.stringify(generated, null, 2)}\n`;

if (check) {
  if (
    !fs.existsSync(constituenciesPath) ||
    fs.readFileSync(constituenciesPath, "utf8") !== generatedText
  ) {
    throw new Error(
      "Regenerate Terena constituency GeoJSON: node scripts/rebase/build-terena-maps.mjs"
    );
  }
} else {
  fs.writeFileSync(constituenciesPath, generatedText);
  console.log(`Generated ${generated.features.length} constituencies`);
}

for (const layer of ["provinces", "constituencies"]) {
  const source = path.join(dataDir, `terena_${layer}.geojson`);
  const destination = path.join(root, `public/maps/ter-${layer}.json`);
  const collection = JSON.parse(fs.readFileSync(source, "utf8"));
  const output =
    JSON.stringify({
      type: collection.type,
      features: collection.features.map(({ id, geometry, properties }) => ({
        type: "Feature",
        id,
        properties: { id: properties.id },
        geometry,
      })),
    }) + "\n";
  if (check) {
    if (!fs.existsSync(destination) || fs.readFileSync(destination, "utf8") !== output) {
      throw new Error(`Regenerate Terena map asset: ${layer}`);
    }
  } else {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, output);
  }
  console.log(`${check ? "Verified" : "Generated"} ${collection.features.length} ${layer}`);
}
