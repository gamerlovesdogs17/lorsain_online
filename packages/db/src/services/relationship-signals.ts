/**
 * Public relationship signals — never expose raw affinity/trust.
 */
import { desc, eq, inArray, or } from "drizzle-orm";
import { publicRelationshipSignal } from "@lorsain/sim-core";
import type { Database } from "../index";
import { npcAgentRelationships, politicians } from "../schema";

export type PublicRelationshipRow = {
  otherPoliticianId: string;
  otherName: string;
  otherSlug: string;
  signal: ReturnType<typeof publicRelationshipSignal>["signal"];
  band: ReturnType<typeof publicRelationshipSignal>["band"];
  /** Direction relative to the profile subject */
  direction: "toward" | "from";
};

/**
 * Coarse public political standing toward/from this politician.
 * Affinity scale in DB is −1…1; public helper expects −100…100.
 */
export async function listPublicRelationshipSignals(
  db: Database,
  politicianId: string,
  limit = 12,
): Promise<PublicRelationshipRow[]> {
  const rows = await db
    .select({
      fromId: npcAgentRelationships.fromPoliticianId,
      toId: npcAgentRelationships.toPoliticianId,
      affinity: npcAgentRelationships.affinity,
    })
    .from(npcAgentRelationships)
    .where(
      or(
        eq(npcAgentRelationships.fromPoliticianId, politicianId),
        eq(npcAgentRelationships.toPoliticianId, politicianId),
      ),
    )
    .orderBy(desc(npcAgentRelationships.updatedAt))
    .limit(limit * 2);

  if (!rows.length) return [];

  const otherIds = [
    ...new Set(
      rows.map((r) => (r.fromId === politicianId ? r.toId : r.fromId)).filter(Boolean),
    ),
  ];
  if (!otherIds.length) return [];

  const others = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
    })
    .from(politicians)
    .where(inArray(politicians.id, otherIds));
  const byId = Object.fromEntries(others.map((o) => [o.id, o]));

  const out: PublicRelationshipRow[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const towardSubject = r.toId === politicianId;
    const otherId = towardSubject ? r.fromId : r.toId;
    if (seen.has(otherId)) continue;
    seen.add(otherId);
    const other = byId[otherId];
    if (!other) continue;
    // DB affinity −1…1 → public helper −100…100
    const pub = publicRelationshipSignal(Number(r.affinity) * 100);
    if (pub.signal === "unknown") continue;
    out.push({
      otherPoliticianId: otherId,
      otherName: other.fullName,
      otherSlug: other.slug,
      signal: pub.signal,
      band: pub.band,
      direction: towardSubject ? "from" : "toward",
    });
    if (out.length >= limit) break;
  }
  return out;
}

export function relationshipSignalLabel(signal: PublicRelationshipRow["signal"]): string {
  switch (signal) {
    case "ally":
      return "Allied";
    case "friendly":
      return "Friendly";
    case "neutral":
      return "Neutral";
    case "wary":
      return "Wary";
    case "rival":
      return "Opposed";
    default:
      return "Unknown";
  }
}
