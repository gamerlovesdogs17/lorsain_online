import type { ReferenceAtlas } from "./rules/referenceAtlas";

const ATLAS_LOADERS: Readonly<Record<string, () => Promise<ReferenceAtlas>>> = {
  TER: () => import("@/lib/countries/ter/atlas").then((module) => module.TER_ATLAS),
};

export function hasReferenceAtlas(countryId: string): boolean {
  return Object.hasOwn(ATLAS_LOADERS, countryId.toUpperCase());
}

export function isReferenceAtlasRoute(countryId: string, pathname: string | null): boolean {
  return (
    hasReferenceAtlas(countryId) &&
    pathname?.toLowerCase().replace(/\/+$/, "") === `/country/${countryId.toLowerCase()}/map`
  );
}

export async function loadReferenceAtlas(countryId: string): Promise<ReferenceAtlas | null> {
  const id = countryId.toUpperCase();
  return hasReferenceAtlas(id) ? ATLAS_LOADERS[id]() : null;
}
