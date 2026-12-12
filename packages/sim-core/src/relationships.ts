import type { RelationshipBand, RelationshipSignal } from "@lorsain/types";

/** Convert hidden affinity (−100…100) to coarse public band. Never expose raw scores. */
export function relationshipBandFromAffinity(affinity: number): RelationshipBand {
  const a = Math.abs(affinity);
  if (a < 15) return "unknown";
  if (a < 35) return "weak";
  if (a < 65) return "moderate";
  return "strong";
}

export function publicRelationshipSignal(affinity: number): {
  signal: RelationshipSignal;
  band: RelationshipBand;
} {
  const band = relationshipBandFromAffinity(affinity);
  if (band === "unknown") return { signal: "unknown", band };
  if (affinity >= 65) return { signal: "ally", band };
  if (affinity >= 35) return { signal: "friendly", band };
  if (affinity <= -65) return { signal: "rival", band };
  if (affinity <= -35) return { signal: "wary", band };
  return { signal: "neutral", band };
}