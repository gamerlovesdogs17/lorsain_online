import { describe, expect, it, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { createDb } from "./index";
import { provinces, constituencies, worldState } from "./schema/geography";
import { parties } from "./schema/parties";
import { politicians, accountOwnership } from "./schema/politicians";
import { accounts, sessions } from "./schema/accounts";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("database integration (live Postgres)", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    // Connectivity check
    await db.execute(sql`select 1`);
  });

  it("has seeded canon geography", async () => {
    const p = await db.select().from(provinces);
    const c = await db.select().from(constituencies);
    expect(p).toHaveLength(21);
    expect(c).toHaveLength(48);
    expect(p.some((x) => x.id === "FDV")).toBe(true);
  });

  it("has seeded parties and world state", async () => {
    const partyRows = await db.select().from(parties);
    expect(partyRows).toHaveLength(7);
    const ws = await db.select().from(worldState);
    expect(ws.length).toBeGreaterThanOrEqual(1);
  });

  it("enforces FK: constituency requires province", async () => {
    await expect(
      db.insert(constituencies).values({
        id: "C999",
        districtNumber: 999,
        population: 1,
        seats: 1,
        pluralityProvinceId: "NOPE",
        svgPathId: "x",
        provinceShares: [],
      }),
    ).rejects.toThrow();
  });

  it("rolls back a failed transaction", async () => {
    const before = await db.select().from(politicians);
    const beforeCount = before.length;

    try {
      await db.transaction(async (tx) => {
        await tx.insert(politicians).values({
          fullName: "Rollback Probe",
          slug: `rollback-probe-${Date.now()}`,
          isNpc: true,
          canonSeedId: `ROLLBACK_${Date.now()}`,
        });
        // Force failure
        await tx.execute(sql`select 1 / 0`);
      });
    } catch {
      /* expected */
    }

    const after = await db.select().from(politicians);
    expect(after).toHaveLength(beforeCount);
  });

  it("cascades session delete when account deleted", async () => {
    const [acct] = await db
      .insert(accounts)
      .values({
        username: `cascade_${Date.now()}`,
        email: `cascade_${Date.now()}@example.test`,
        passwordHash: "x",
        emailVerified: true,
      })
      .returning();
    expect(acct).toBeTruthy();

    await db.insert(sessions).values({
      accountId: acct!.id,
      tokenHash: `hash_${Date.now()}`,
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    await db.delete(accounts).where(sql`id = ${acct!.id}`);
    const leftover = await db
      .select()
      .from(sessions)
      .where(sql`account_id = ${acct!.id}`);
    expect(leftover).toHaveLength(0);
  });

  it("seeds representative NPCs without portrait keys", async () => {
    const npcs = await db.select().from(politicians).where(sql`is_npc = true`);
    expect(npcs.length).toBeGreaterThanOrEqual(2);
    expect(npcs.every((n) => n.portraitKey == null)).toBe(true);
  });

  it("ownership table exists and is empty for NPCs", async () => {
    const ownedNpcs = await db
      .select()
      .from(accountOwnership)
      .innerJoin(politicians, sql`${accountOwnership.politicianId} = ${politicians.id}`)
      .where(sql`${politicians.isNpc} = true`);
    expect(ownedNpcs).toHaveLength(0);
  });
});
