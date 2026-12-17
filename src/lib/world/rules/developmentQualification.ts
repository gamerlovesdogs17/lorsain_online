/**
 * Default development admission stays closed; bounded opening turns have a separate contract.
 */
export const TER_DEVELOPMENT_PROCESSING_BLOCKERS = [
  "Native processing requires explicit exact isolated opening-target qualification.",
  "Constitutional nomination, Assembly transition and general succession hosts remain incomplete.",
  "Ministry appropriations and essential continuing supply beyond native opening funding remain incomplete.",
  "Physical national dispatch and broader autonomous economic processing remain unqualified.",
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
