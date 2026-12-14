/**
 * Ideology distance over overlapping *set* issue positions only.
 * Missing/unset issues are never treated as centrism (0).
 */

/** Canonical ISS_* stance map (−1…1). Distinct from axis IdeologyVector in voter-blocs. */
export type IssueStanceVector = Record<string, number>;

/** Clamp a stored stance to the canonical −1…1 range. */
export function normalizeStanceValue(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  return Math.max(-1, Math.min(1, raw));
}

/**
 * Mean absolute distance on issues present in *both* vectors.
 * Returns null when there is no overlapping evidence (do not invent centrism).
 */
export function ideologyDistanceOverlapping(
  a: IssueStanceVector,
  b: IssueStanceVector,
  issueIds?: readonly string[],
): { distance: number; comparedIssues: number } | null {
  const keys = issueIds?.length
    ? issueIds.filter((id) => id in a && id in b)
    : Object.keys(a).filter((id) => id in b);
  if (keys.length === 0) return null;
  let dist = 0;
  for (const k of keys) {
    const av = normalizeStanceValue(a[k]);
    const bv = normalizeStanceValue(b[k]);
    if (av == null || bv == null) continue;
    dist += Math.abs(av - bv);
  }
  const n = keys.filter((k) => normalizeStanceValue(a[k]) != null && normalizeStanceValue(b[k]) != null)
    .length;
  if (n === 0) return null;
  // Mean abs difference on −1…1 stances → 0…2; report normalised 0…1 distance
  return { distance: (dist / n) / 2, comparedIssues: n };
}

/** Compatibility 1 − normalised distance when comparable; otherwise null. */
export function ideologyCompatibility(
  a: IssueStanceVector,
  b: IssueStanceVector,
  issueIds?: readonly string[],
): { compatibility: number; comparedIssues: number } | null {
  const d = ideologyDistanceOverlapping(a, b, issueIds);
  if (!d) return null;
  return { compatibility: 1 - d.distance, comparedIssues: d.comparedIssues };
}
