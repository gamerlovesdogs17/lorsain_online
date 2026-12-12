import pollstersJson from "../terena/terena_pollsters.json" with { type: "json" };

export type CanonPollster = {
  id: string;
  name: string;
  scope: string;
  method: string;
  sampleSizeMin: number;
  sampleSizeMax: number;
  quality: number;
  houseEffectsByParty: Record<string, number>;
  cadence: string;
};

type RawPollster = {
  id: string;
  name: string;
  scope: string;
  method: string;
  sample_size_range?: number[] | [number, number];
  sampleSizeMin?: number;
  sampleSizeMax?: number;
  quality: number;
  house_effects?: { by_party?: Record<string, number> };
  houseEffectsByParty?: Record<string, number>;
  cadence: string;
};

function normalize(raw: RawPollster): CanonPollster {
  const range = raw.sample_size_range;
  return {
    id: raw.id,
    name: raw.name,
    scope: raw.scope,
    method: raw.method,
    sampleSizeMin: raw.sampleSizeMin ?? range?.[0] ?? 800,
    sampleSizeMax: raw.sampleSizeMax ?? range?.[1] ?? 1600,
    quality: raw.quality,
    houseEffectsByParty: raw.houseEffectsByParty ?? raw.house_effects?.by_party ?? {},
    cadence: raw.cadence,
  };
}

export const CANON_POLLSTERS: CanonPollster[] = (
  (pollstersJson as unknown as { pollsters: RawPollster[] }).pollsters ?? []
).map(normalize);

export function getPollsterById(id: string): CanonPollster | undefined {
  return CANON_POLLSTERS.find((p) => p.id === id);
}
