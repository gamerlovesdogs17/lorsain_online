import economy from "../data/terena_provisional_economy_2028.json";

/** Native regional GDP is millions of TRN; this denominator is full TRN per person. */
export function terenaCampaignGdpBaseline(preset?: string) {
  if (preset !== "2028-default") return undefined;
  return {
    baseline: economy.national.gdpTrnPerYear / economy.national.population,
    era: "2028" as const,
    bundlePreset: preset,
    unit: "local" as const,
  };
}
