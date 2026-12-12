/** Parse allocated ids like ECOFX000001 → 1. */
export function parseCanonicalAllocatedId(prefix: string, id: string): number | null {
  if (!id.startsWith(prefix)) return null;
  const n = Number(id.slice(prefix.length));
  return Number.isInteger(n) && n > 0 ? n : null;
}
