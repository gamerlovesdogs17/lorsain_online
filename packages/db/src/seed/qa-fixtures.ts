/**
 * Disposable QA fixtures for local/dev seed only.
 * NEVER imported by production-init.
 */
import { eq } from "drizzle-orm";
import type { Database } from "../index";
import { politicians } from "../schema/politicians";

export const QA_POLITICIAN_FIXTURES = [
  {
    canonSeedId: "QA_FIXTURE_SPEAKER_ALIAS",
    fullName: "Emmett Grayne (QA)",
    slug: "emmett-grayne-qa",
    homeConstituencyId: "C001",
    backgroundArchetype: "local_council_veteran",
  },
  {
    canonSeedId: "QA_FIXTURE_LAB_BACK",
    fullName: "Sera Vollen (QA)",
    slug: "sera-vollen-qa",
    homeConstituencyId: "C006",
    backgroundArchetype: "trade_union_organiser",
  },
] as const;

/** Idempotent QA NPC inserts — local/dev seed path only. */
export async function seedQaPoliticianFixtures(db: Database): Promise<number> {
  let inserted = 0;
  for (const npc of QA_POLITICIAN_FIXTURES) {
    const existing = await db
      .select({ id: politicians.id })
      .from(politicians)
      .where(eq(politicians.canonSeedId, npc.canonSeedId))
      .limit(1);
    if (existing[0]) continue;
    await db.insert(politicians).values({
      fullName: npc.fullName,
      slug: npc.slug,
      isNpc: true,
      activityStatus: "active",
      homeConstituencyId: npc.homeConstituencyId,
      backgroundArchetype: npc.backgroundArchetype,
      canonSeedId: npc.canonSeedId,
      bio: "Disposable QA fixture — not part of the canonical political world.",
    });
    inserted += 1;
  }
  return inserted;
}
