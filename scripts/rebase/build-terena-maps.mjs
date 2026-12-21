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

function chooseMicroSites(province, siteInfo, cities, needed) {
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
  return sites;
}

function buildSiteGraph(sites, grid, inhabited) {
  let active = sites.slice();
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

function assignSitesToDistricts(associated, primaryAssignments, graph, targetArea) {
  const { sites, gridCounts, adjacency } = graph;
  const districts = associated.map((entry) => entry.district);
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
      if (usedSeeds.has(index)) continue;
      const value = distance(sites[index], target);
      if (value < bestDistance) {
        bestDistance = value;
        best = index;
      }
    }
    if (best < 0)
      best = Math.max(
        0,
        sites.findIndex((_, index) => !usedSeeds.has(index))
      );
    usedSeeds.add(best);
    seedByDistrict.set(district.id, best);
  }
  const owner = new Array(sites.length).fill(null);
  const current = new Map(districts.map((district) => [district.id, 0]));
  for (const [districtId, index] of seedByDistrict) {
    owner[index] = districtId;
    current.set(districtId, (current.get(districtId) ?? 0) + gridCounts[index]);
  }
  let remaining = sites.filter((_, index) => owner[index] == null).length;
  let guard = 0;
  while (remaining > 0 && guard < sites.length * 8) {
    guard += 1;
    let pick = null;
    for (const district of districts) {
      const target = targetPoints.get(district.id) ?? 0;
      const actual = current.get(district.id) ?? 0;
      const deficit = target - actual;
      const ratio = deficit / Math.max(1, target);
      const seed = sites[seedByDistrict.get(district.id)];
      let candidate = -1;
      let candidateScore = -Infinity;
      for (let index = 0; index < sites.length; index += 1) {
        if (owner[index] != null) continue;
        if (!adjacency[index].has(seed)) {
          let touches = false;
          for (const neighbor of adjacency[index]) {
            if (owner[neighbor] === district.id) {
              touches = true;
              break;
            }
          }
          if (!touches) continue;
        }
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
                  distance(sites[index], sites[seedByDistrict.get(a.id)]) -
                  distance(sites[index], sites[seedByDistrict.get(b.id)])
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
  maxIterations = 36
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
            siteCell = pc.intersection(siteCell, halfPlane);
            if (!siteCell || siteCell.length === 0) {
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

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    buildCells();
    if (iteration === maxIterations - 1) break;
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

  const result = new Map();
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
      result.set(
        entry.districtId,
        normalizeCellsForClipping(pc.intersection(provinceMulti, [ring]))
      );
      continue;
    }
    if (entry.siteCells.length === 1) {
      result.set(entry.districtId, normalizeCellsForClipping(entry.siteCells[0]));
      continue;
    }
    try {
      const snapped = entry.siteCells.map((cell) =>
        cell
          .map((polygon) =>
            polygon
              .map((ring) => {
                const points = [];
                for (const [x, y] of ring) {
                  const sx = Math.round(x * 1e5) / 1e5;
                  const sy = Math.round(y * 1e5) / 1e5;
                  const last = points[points.length - 1];
                  if (last && last[0] === sx && last[1] === sy) continue;
                  points.push([sx, sy]);
                }
                if (points.length > 2) {
                  const first = points[0];
                  const last = points[points.length - 1];
                  if (first[0] !== last[0] || first[1] !== last[1])
                    points.push([first[0], first[1]]);
                }
                return points;
              })
              .filter((ring) => ring.length >= 4)
          )
          .filter((polygon) => polygon.length > 0)
      );
      const merged = pc.union(...snapped);
      result.set(entry.districtId, normalizeCellsForClipping(merged));
    } catch {
      failed = true;
      break;
    }
  }
  const summed = [...result.values()].reduce((sum, cell) => sum + multiArea(cell), 0);
  const provinceArea = multiArea(provinceMulti);
  if (failed || Math.abs(summed - provinceArea) > provinceArea * 0.02) {
    const seedAssignments = new Map(entries.map((entry) => [entry.districtId, entry.sites[0]]));
    return computeUnweightedVoronoi(provinceMulti, seedAssignments, center, extent);
  }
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

  for (const province of provinces.features) {
    const provinceId = province.properties.id;
    const provinceMulti = toMultiPolygon(province.geometry);
    const provinceTotalPopulation = province.properties.population;
    const associated = [];
    for (const district of districts) {
      const share = district.province_population_shares.find(
        (row) => row.province_id === provinceId
      );
      if (share && share.share > 0) associated.push({ district, share: share.share });
    }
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
      const microSites = chooseMicroSites(province, siteInfo, cities, associated.length);
      const siteGraph = buildSiteGraph(microSites, siteInfo.grid, inhabited);
      const sitesByDistrict = assignSitesToDistricts(
        associated,
        assignments,
        siteGraph,
        mainTargetArea
      );
      cells = computeGroupedPowerCells(
        inhabited,
        sitesByDistrict,
        mainTargetArea,
        siteInfo.centroid,
        siteInfo.diagonal
      );
      for (const { district } of associated) {
        const cell = cells.get(district.id) ?? [];
        for (const component of offshoreByDistrict.get(district.id) ?? []) cell.push(component);
        cells.set(district.id, cell);
      }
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
      const kept = polygons.filter((polygon) => multiArea([polygon]) >= totalArea * 0.002);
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
