/**
 * Central geographic naming registry for player-visible labels.
 * Internal IDs (P01, FDV, C044) remain for data joins; never lead UI with them.
 */
import {
  CANON_CONSTITUENCIES,
  CANON_COUNTRY,
  CANON_PROVINCES,
  getConstituency,
  getProvince,
  type CanonConstituency,
  type CanonProvince,
} from "./geography";
import geographyJson from "../terena/terena_geography.json" with { type: "json" };

export type GeoKind = "country" | "province" | "constituency" | "city" | "river" | "route";

type NamedCity = {
  id: string;
  name: string;
  province_id: string;
};

type NamedRiver = { id: string; name: string };
type NamedRoute = { id: string; name: string };

const geoExtra = geographyJson as {
  cities: NamedCity[];
  rivers: NamedRiver[];
  routes: NamedRoute[];
};

/** Authoritative constituency display names (canon geography `name` field). */
const CONSTITUENCY_NAME_BY_ID: Record<string, string> = Object.fromEntries(
  CANON_CONSTITUENCIES.map((c) => [c.id, c.name]),
);

const CITY_BY_ID = Object.fromEntries(geoExtra.cities.map((c) => [c.id, c]));
const RIVER_BY_ID = Object.fromEntries(geoExtra.rivers.map((r) => [r.id, r]));
const ROUTE_BY_ID = Object.fromEntries(geoExtra.routes.map((r) => [r.id, r]));

export function countryDisplayName(): string {
  return CANON_COUNTRY.name;
}

export function provinceDisplayName(id: string | null | undefined): string {
  if (!id) return "Unknown province";
  const p = getProvince(id);
  if (p) return p.name;
  return "Unknown province";
}

export function constituencyDisplayName(id: string | null | undefined): string {
  if (!id) return "Unknown constituency";
  const named = CONSTITUENCY_NAME_BY_ID[id];
  if (named) return named;
  const c = getConstituency(id);
  if (c?.name) return c.name;
  if (c) return `${c.plurality_province_name} constituency`;
  return "Unknown constituency";
}

export function cityDisplayName(id: string | null | undefined): string {
  if (!id) return "Unknown city";
  return CITY_BY_ID[id]?.name ?? "Unknown city";
}

export function riverDisplayName(id: string | null | undefined): string {
  if (!id) return "Unknown river";
  return RIVER_BY_ID[id]?.name ?? "Unknown river";
}

export function routeDisplayName(id: string | null | undefined): string {
  if (!id) return "Unknown route";
  return ROUTE_BY_ID[id]?.name ?? "Unknown route";
}

/** Resolve any common geographic id to a player-facing name. */
export function geographicDisplayName(
  id: string | null | undefined,
  hint?: GeoKind,
): string {
  if (!id) return "Unknown place";
  if (hint === "country" || id === CANON_COUNTRY.id) return countryDisplayName();
  if (hint === "province" || getProvince(id)) return provinceDisplayName(id);
  if (hint === "constituency" || getConstituency(id)) return constituencyDisplayName(id);
  if (hint === "city" || CITY_BY_ID[id]) return cityDisplayName(id);
  if (hint === "river" || RIVER_BY_ID[id]) return riverDisplayName(id);
  if (hint === "route" || ROUTE_BY_ID[id]) return routeDisplayName(id);
  return "Unknown place";
}

/**
 * Primary label for a constituency in directories and profiles.
 * Does not lead with internal codes.
 */
export function constituencyPrimaryLabel(id: string | null | undefined): string {
  return constituencyDisplayName(id);
}

/** Secondary detail (seats / home province) without exposing codes as the title. */
export function constituencyDetailLabel(c: CanonConstituency): string {
  const cross = c.crosses_province_boundaries ? " · crosses provinces" : "";
  return `${c.seats} seats · ${c.plurality_province_name}${cross}`;
}

export function provinceOptionLabel(p: CanonProvince): string {
  return p.name;
}

export function listNamedProvinces(): Array<{ id: string; name: string }> {
  return CANON_PROVINCES.map((p) => ({ id: p.id, name: p.name }));
}

export function listNamedConstituencies(): Array<{
  id: string;
  name: string;
  seats: number;
  pluralityProvinceName: string;
}> {
  return CANON_CONSTITUENCIES.map((c) => ({
    id: c.id,
    name: c.name,
    seats: c.seats,
    pluralityProvinceName: c.plurality_province_name,
  }));
}

export function listNamedCities(): Array<{ id: string; name: string; provinceId: string }> {
  return geoExtra.cities.map((c) => ({
    id: c.id,
    name: c.name,
    provinceId: c.province_id,
  }));
}

export function listNamedRivers(): Array<{ id: string; name: string }> {
  return geoExtra.rivers.map((r) => ({ id: r.id, name: r.name }));
}

export function listNamedRoutes(): Array<{ id: string; name: string }> {
  return geoExtra.routes.map((r) => ({ id: r.id, name: r.name }));
}
