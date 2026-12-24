import type { CountryId } from "@/lib/constants/countries";
import { getRegisteredCountryIds } from "@/lib/country/registeredCountries";
import { getEnabledCountryIdsFromDb } from "@/lib/countryAccess";
import { loadCountryNameOverrides } from "@/lib/country/countryIdentity";
import { getGameStatePreset } from "@/lib/db/collections/gameState";
import { DEFAULT_SEED_PRESET } from "@/lib/constants/seedPreset";
import { getDb } from "@/lib/mongodb";

interface ShellBootstrap {
  registeredCountries: CountryId[];
  enabledCountries: CountryId[];
  activePreset: string;
  countryNameOverrides: Partial<Record<CountryId, string>>;
}

const CACHE_TTL_MS = 10_000;

const fallback = (): ShellBootstrap => ({
  registeredCountries: [],
  enabledCountries: [],
  activePreset: DEFAULT_SEED_PRESET,
  countryNameOverrides: {},
});

let cached: { data: ShellBootstrap; expiresAt: number } | null = null;
let inflight: Promise<ShellBootstrap> | null = null;
let generation = 0;

async function loadFromDb(): Promise<ShellBootstrap> {
  const db = await getDb();
  const [registered, enabled, preset, nameOverrides] = await Promise.all([
    getRegisteredCountryIds(db),
    getEnabledCountryIdsFromDb(db),
    getGameStatePreset(db),
    loadCountryNameOverrides(db),
  ]);
  return {
    registeredCountries: registered,
    enabledCountries: enabled,
    activePreset: preset ?? DEFAULT_SEED_PRESET,
    countryNameOverrides: nameOverrides,
  };
}

/**
 * Drop the cached shell data after a world reset, bootstrap or rename so the
 * next request reads the new preset and country list instead of waiting out
 * the TTL. An older in-flight read cannot repopulate the cache.
 */
export function invalidateShellBootstrap(): void {
  generation += 1;
  cached = null;
  inflight = null;
}

/** Shell-wide country, preset and rename data, shared across requests for a short window. */
export async function loadShellBootstrap(): Promise<ShellBootstrap> {
  const now = Date.now();
  if (cached && now < cached.expiresAt) return cached.data;
  if (inflight) return inflight;
  const requestGeneration = generation;
  const request = loadFromDb()
    .then((data) => {
      if (requestGeneration === generation) {
        cached = { data, expiresAt: Date.now() + CACHE_TTL_MS };
      }
      return data;
    })
    .catch(fallback)
    .finally(() => {
      if (inflight === request) inflight = null;
    });
  inflight = request;
  return request;
}
