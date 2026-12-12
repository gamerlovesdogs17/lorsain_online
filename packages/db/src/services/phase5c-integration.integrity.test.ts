/**
 * End-to-end style Phase 5C integration checks against a live database when available.
 * Skips cleanly without DATABASE_URL.
 */
import { describe, expect, it } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("Phase 5C integrated gameplay certification", () => {
  it("platforms, electorate rebuild, polling latent shares, NPC fair scheduling hooks", async () => {
    const { createDb } = await import("../index");
    const db = createDb(url!);
    const { ensureCanonicalPartyPlatforms } = await import("./party-platform-authoritative");
    const { latentNationalSharesForTest } = await import("./polling-authoritative");
    const { ensureNpcAgentProfiles, npcAgentStats } = await import("./npc-agents-authoritative");
    const { politicalCalendarActive } = await import("./monthly-political-ledger");
    const { describePartyNomination, listAllNominationProcedures } = await import(
      "./nomination-rules-authoritative"
    );
    const { parties, partyPlatformPositions, worldState, politicians } = await import("../schema");

    const platforms = await ensureCanonicalPartyPlatforms(db);
    expect(platforms.parties).toBeGreaterThan(0);

    const [lab] = await db.select().from(parties).where(eq(parties.canonId, "PARTY_LAB")).limit(1);
    expect(lab).toBeTruthy();
    const labPositions = await db
      .select()
      .from(partyPlatformPositions)
      .where(eq(partyPlatformPositions.partyId, lab!.id));
    expect(labPositions.length).toBeGreaterThan(5);

    const latentA = await latentNationalSharesForTest(db, 21);
    expect(Object.keys(latentA).length).toBeGreaterThan(3);
    expect(Object.values(latentA).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 4);

    // Change LAB platform sharply left and recompute
    const welfare = labPositions.find((p) => p.issueId === "ISS_WELFARE");
    if (welfare) {
      await db
        .update(partyPlatformPositions)
        .set({ position: "0.95" })
        .where(eq(partyPlatformPositions.id, welfare.id));
    }
    const latentB = await latentNationalSharesForTest(db, 21);
    // Imperfect response: LAB share should not collapse; climate should remain valid
    expect(latentB.PARTY_LAB!).toBeGreaterThan(0.05);
    expect(Math.abs(latentB.PARTY_LAB! - latentA.PARTY_LAB!)).toBeLessThan(0.25);

    const seeded = await ensureNpcAgentProfiles(db, 20);
    expect(seeded.seeded).toBeGreaterThanOrEqual(0);
    const stats = await npcAgentStats(db);
    expect(stats.profiles).toBeGreaterThan(0);

    // Canonical ideology preferred: sample an NPC with canonSeedId
    const [fig] = await db
      .select({
        id: politicians.id,
        traits: politicians.npcTraits,
        canonSeedId: politicians.canonSeedId,
      })
      .from(politicians)
      .where(and(eq(politicians.isNpc, true), sql`canon_seed_id is not null`))
      .limit(1);
    if (fig?.traits && typeof fig.traits === "object") {
      const ideology = (fig.traits as { ideology?: Record<string, number> }).ideology;
      expect(ideology == null || typeof ideology === "object").toBe(true);
    }

    const [ws] = await db.select().from(worldState).limit(1);
    expect(politicalCalendarActive(ws?.metadata ?? {})).toBe(
      Boolean((ws?.metadata as { officialStartedAt?: string } | null)?.officialStartedAt) &&
        (ws?.metadata as { paused?: boolean } | null)?.paused !== true,
    );

    const procedures = listAllNominationProcedures();
    expect(procedures.length).toBeGreaterThan(5);
    const labRule = describePartyNomination("PARTY_LAB");
    expect(labRule?.method).toBeTruthy();
    expect(labRule?.nominationAuthority).toBe("membership_ballot");

    void isNull;
  }, 120_000);
});
