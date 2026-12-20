import { TER_ATLAS } from "./atlas";

const NAMES_BY_ID = new Map(
  TER_ATLAS.constituencies.map((district) => [district.id.toUpperCase(), district.name] as const)
);

/**
 * Resolve stored constituency identifiers (C003, CO-03, CO-3) to the public
 * constituency name. Names and unknown free text pass through unchanged.
 */
export function resolveTerenaConstituencyName(raw: string | null | undefined): string {
  if (!raw) return "Unknown";
  const value = raw.trim();
  if (!value) return "Unknown";
  const direct = NAMES_BY_ID.get(value.toUpperCase());
  if (direct) return direct;
  const coMatch = /^CO-?0*(\d{1,2})$/i.exec(value);
  if (coMatch) {
    const id = `C${coMatch[1].padStart(3, "0")}`;
    return NAMES_BY_ID.get(id) ?? value;
  }
  return value;
}
