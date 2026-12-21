import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import polygonClipping from "polygon-clipping";
import geography from "./data/terena_geography.json";

const pc = ((polygonClipping as unknown as { default?: typeof polygonClipping }).default ??
  polygonClipping) as unknown as {
  union: (a: unknown, b: unknown) => unknown;
  intersection: (a: unknown, b: unknown) => unknown;
};

type Ring = [number, number][];
type Polygon = Ring[];
type MultiPolygon = Polygon[];
type Geometry =
  { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Polygon[] };
type Feature = {
  id: string;
  type: "Feature";
  properties: {
    id: string;
    district_number: number;
    population: number;
    seats: number;
    country_id: string;
    plurality_province_id: string;
    plurality_province_name: string;
    province_population_shares: Array<{ province_id: string; share: number }>;
    crosses_province_boundaries: boolean;
    svg_path_id: string;
  };
  geometry: Geometry;
};

const constituencies = JSON.parse(
  readFileSync("src/lib/countries/ter/data/terena_constituencies.geojson", "utf8")
) as { type: string; features: Feature[] };
const provinces = JSON.parse(
  readFileSync("src/lib/countries/ter/data/terena_provinces.geojson", "utf8")
) as {
  features: Array<{
    id: string;
    properties: { id: string; population: number };
    geometry: Geometry;
  }>;
};

function asMulti(geometry: Geometry): MultiPolygon {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function ringSignedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i]![0] * ring[i + 1]![1] - ring[i + 1]![0] * ring[i]![1];
  }
  return sum / 2;
}

function polygonArea(polygon: Polygon): number {
  return polygon.reduce(
    (sum, ring, index) =>
      sum + (index === 0 ? Math.abs(ringSignedArea(ring)) : -Math.abs(ringSignedArea(ring))),
    0
  );
}

function multiArea(multi: MultiPolygon): number {
  return multi.reduce((sum, polygon) => sum + polygonArea(polygon), 0);
}

function unionAll(geometries: MultiPolygon[]): MultiPolygon {
  let union: unknown = null;
  for (const geometry of geometries) {
    union = union === null ? geometry : pc.union(union, geometry);
  }
  return (union ?? []) as MultiPolygon;
}

function intersect(a: MultiPolygon, b: MultiPolygon): MultiPolygon {
  return ((pc.intersection(a, b) as unknown) ?? []) as MultiPolygon;
}

const provinceById = new Map(provinces.features.map((feature) => [feature.id, feature]));
const land = unionAll(provinces.features.map((feature) => asMulti(feature.geometry)));
const landArea = multiArea(land);

describe("Terena constituency geography", () => {
  it("preserves every constituency identity, allocation and province association", () => {
    expect(constituencies.features).toHaveLength(48);
    expect(provinces.features).toHaveLength(21);
    expect(constituencies.features.map((feature) => feature.id)).toEqual(
      geography.constituencies.map((district) => district.id)
    );

    let seats = 0;
    let population = 0;
    for (const [index, feature] of constituencies.features.entries()) {
      const district = geography.constituencies[index]!;
      const props = feature.properties;
      expect(feature.id).toBe(district.id);
      expect(props).toMatchObject({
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
      });
      expect(props.province_population_shares.length).toBeGreaterThan(0);
      for (const row of props.province_population_shares) {
        expect(provinceById.has(row.province_id)).toBe(true);
        expect(row.share).toBeGreaterThan(0);
      }
      seats += props.seats;
      population += props.population;
      if (props.crosses_province_boundaries) {
        expect(feature.geometry.type).toBe("MultiPolygon");
      }
      expect(["Polygon", "MultiPolygon"]).toContain(feature.geometry.type);
    }
    expect(seats).toBe(420);
    expect(population).toBe(72_000_000);
  });

  it("uses organic district shapes instead of rectangular grid subdivisions", () => {
    let totalVertices = 0;
    let totalFill = 0;
    for (const feature of constituencies.features) {
      const multi = asMulti(feature.geometry);
      expect(multi.length).toBeGreaterThan(0);
      let vertices = 0;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const polygon of multi) {
        expect(polygon.length).toBeGreaterThan(0);
        for (const [ringIndex, ring] of polygon.entries()) {
          expect(ring.length).toBeGreaterThanOrEqual(4);
          expect(ring[0]).toEqual(ring[ring.length - 1]);
          // Source d3-geo polygons use clockwise outer rings and opposite holes.
          if (ringIndex === 0) expect(ringSignedArea(ring)).toBeLessThan(0);
          else expect(ringSignedArea(ring)).toBeGreaterThan(0);
          for (const [x, y] of ring) {
            expect(Number.isFinite(x)).toBe(true);
            expect(Number.isFinite(y)).toBe(true);
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
          vertices += ring.length;
        }
      }
      expect(vertices).toBeGreaterThanOrEqual(16);
      expect(multiArea(multi)).toBeGreaterThan(0);
      const fill = multiArea(multi) / Math.max(1e-9, (maxX - minX) * (maxY - minY));
      expect(fill).toBeLessThan(0.85);
      totalVertices += vertices;
      totalFill += fill;
    }
    expect(totalVertices).toBeGreaterThan(2000);
    expect(totalFill / constituencies.features.length).toBeLessThan(0.65);
  });

  it("partitions the province coastline without gaps or overlaps", () => {
    const constituenciesUnion = unionAll(
      constituencies.features.map((feature) => asMulti(feature.geometry))
    );
    const summedArea = constituencies.features.reduce(
      (sum, feature) => sum + multiArea(asMulti(feature.geometry)),
      0
    );
    const unionArea = multiArea(constituenciesUnion);
    expect(Math.abs(unionArea - landArea) / landArea).toBeLessThan(0.001);
    expect(Math.abs(summedArea - unionArea) / landArea).toBeLessThan(0.001);
  });

  it("keeps each constituency piece inside its listed provinces and proportional to its population share", () => {
    let maxRelativeError = 0;
    for (const province of provinces.features) {
      const provinceMulti = asMulti(province.geometry);
      const provinceArea = multiArea(provinceMulti);
      let covered = 0;
      for (const feature of constituencies.features) {
        const share = feature.properties.province_population_shares.find(
          (row) => row.province_id === province.id
        );
        if (!share) continue;
        const piece = intersect(asMulti(feature.geometry), provinceMulti);
        const pieceArea = multiArea(piece);
        expect(pieceArea).toBeGreaterThan(0);
        covered += pieceArea;
        const expected =
          ((feature.properties.population * share.share) / province.properties.population) *
          provinceArea;
        const relativeError = Math.abs(pieceArea - expected) / expected;
        expect(relativeError).toBeLessThan(0.35);
        maxRelativeError = Math.max(maxRelativeError, relativeError);
      }
      expect(Math.abs(covered - provinceArea) / provinceArea).toBeLessThan(0.001);
    }
    expect(maxRelativeError).toBeGreaterThan(0);

    for (const feature of constituencies.features) {
      const multi = asMulti(feature.geometry);
      const listed = feature.properties.province_population_shares.map((row) => row.province_id);
      let listedArea = 0;
      for (const provinceId of listed) {
        const province = provinceById.get(provinceId)!;
        const piece = intersect(multi, asMulti(province.geometry));
        expect(multiArea(piece)).toBeGreaterThan(0);
        listedArea += multiArea(piece);
      }
      expect(Math.abs(listedArea - multiArea(multi)) / multiArea(multi)).toBeLessThan(0.001);
    }
  });

  it("keeps every district contiguous on inhabited land while allowing offshore islands", () => {
    const inhabitedLandmasses = [...land]
      .filter((polygon) => polygonArea(polygon) >= 0.5)
      .sort((left, right) => polygonArea(right) - polygonArea(left));
    expect(inhabitedLandmasses.length).toBeGreaterThan(0);
    for (const feature of constituencies.features) {
      const multi = asMulti(feature.geometry);
      for (const landmass of inhabitedLandmasses) {
        const pieces = intersect(multi, [landmass]).filter(
          (polygon) => polygonArea(polygon) > 1e-4
        );
        expect(
          pieces.length,
          `${feature.id} has ${pieces.length} disconnected mainland pieces`
        ).toBeLessThanOrEqual(1);
      }
    }
  });

  it("connects cross-region districts across real shared province boundaries", () => {
    const crossRegion = constituencies.features.filter(
      (feature) => feature.properties.province_population_shares.length > 1
    );
    expect(crossRegion.length).toBeGreaterThan(0);
    for (const feature of crossRegion) {
      const multi = asMulti(feature.geometry);
      const touched = feature.properties.province_population_shares
        .map((row) => provinceById.get(row.province_id)!)
        .filter((province) => multiArea(intersect(multi, asMulti(province.geometry))) > 1e-4);
      expect(touched.length, `${feature.id} must touch each listed province`).toBe(
        feature.properties.province_population_shares.length
      );
      // The pieces in the listed provinces must join across shared borders:
      // their union is one geometry and contains a boundary crossing.
      const pieces = touched.map((province) => intersect(multi, asMulti(province.geometry)));
      const merged = unionAll(pieces);
      expect(Math.abs(multiArea(merged) - multiArea(multi)) / multiArea(multi)).toBeLessThan(0.001);
    }
  });

  it("keeps generated public map assets synchronized with the source GeoJSON", () => {
    for (const layer of ["provinces", "constituencies"] as const) {
      const source = JSON.parse(
        readFileSync(`src/lib/countries/ter/data/terena_${layer}.geojson`, "utf8")
      ) as { features: Feature[] };
      const asset = JSON.parse(readFileSync(`public/maps/ter-${layer}.json`, "utf8")) as {
        features: Array<{ id: string; geometry: Geometry; properties: { id: string } }>;
      };
      expect(asset.features.map((feature) => feature.id)).toEqual(
        source.features.map((feature) => feature.id)
      );
      for (const [index, feature] of source.features.entries()) {
        expect(asset.features[index]!.geometry).toEqual(feature.geometry);
        expect(asset.features[index]!.properties).toEqual({ id: feature.properties.id });
      }
    }
    execFileSync(process.execPath, ["scripts/rebase/build-terena-maps.mjs", "--check"], {
      cwd: process.cwd(),
      stdio: "pipe",
    });
  });
});
