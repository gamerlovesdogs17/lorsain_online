/**
 * Terena's development qualification permits explicit initialization only.
 * developmentProcessingRefusal keeps native turns closed while dependencies remain.
 */
export const TER_DEVELOPMENT_PROCESSING_BLOCKERS = [
  "Native turn country dispatch must be qualified for the isolated TER-only presence roster.",
  "Constitutional nomination, Assembly transition and general succession hosts remain incomplete.",
  "Ministry appropriations and essential continuing supply must authorize native spending.",
  "National grid, transport and recurring household-income host dependencies must be qualified.",
] as const;

export function developmentWorldQualification(preset: string) {
  if (preset !== "2028-default") return null;
  return {
    initialization: "explicit-development-only",
    processing: "blocked",
    player: "blocked",
    autonomous: "blocked",
    shipping: "blocked",
    processingBlockers: TER_DEVELOPMENT_PROCESSING_BLOCKERS,
  } as const;
}

export function developmentProcessingRefusal(preset: string | undefined): string | null {
  if (preset !== "2028-default") return null;
  return `Terena development processing is not qualified: ${TER_DEVELOPMENT_PROCESSING_BLOCKERS.join(" ")}`;
}
