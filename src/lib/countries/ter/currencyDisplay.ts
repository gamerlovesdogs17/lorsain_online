/**
 * Terena presentation patterns for stored legislative text that embeds the
 * internal accounting code `TRN`. Stored records are never modified.
 */
export const TERENA_LEGACY_CURRENCY_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\bTRN\s*(?=[-+]?\d)/g, "Ŧ"],
  [/(\d(?:[\d.,]*\d)?)\s+TRN\b/g, "Ŧ$1"],
  [/\bTRN\b/g, "Ŧ"],
];
