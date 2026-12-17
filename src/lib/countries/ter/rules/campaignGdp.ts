/** Native regional GDP is millions of TRN; this denominator is full TRN per person. */
export function terenaCampaignGdpBaseline(preset?: string) {
  if (preset !== "2028-default") return undefined;
  return {
    baseline: 45_000,
    era: "2028" as const,
    bundlePreset: preset,
    unit: "local" as const,
  };
}
