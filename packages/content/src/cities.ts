import citiesJson from "../terena/terena_cities.json" with { type: "json" };

export type CanonCity = {
  id: string;
  name: string;
  provinceId: string;
  capital: boolean;
  port: boolean;
  x?: number;
  y?: number;
};

export const CANON_CITIES: CanonCity[] = (
  (citiesJson as {
    cities: Array<{
      id: string;
      name: string;
      province_id: string;
      capital?: boolean;
      port?: boolean;
      x?: number;
      y?: number;
    }>;
  }).cities ?? []
).map((c) => ({
  id: c.id,
  name: c.name,
  provinceId: c.province_id,
  capital: Boolean(c.capital),
  port: Boolean(c.port),
  x: c.x,
  y: c.y,
}));

export function getCityById(id: string): CanonCity | undefined {
  return CANON_CITIES.find((c) => c.id === id);
}

export function listCitiesByProvince(provinceId: string): CanonCity[] {
  return CANON_CITIES.filter((c) => c.provinceId === provinceId);
}
