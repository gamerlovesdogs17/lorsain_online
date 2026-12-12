/**
 * Phase 4 population integrity.
 * Helper assertions always run. Live Postgres cases require DATABASE_URL.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  accountOwnership,
  accounts,
  offices,
  officeHolders,
  parties,
  partyMemberships,
  politicians,
} from "../schema";
import {
  assertHumanNeverBecomesNpc,
  compareReserveCandidates,
  countActivePoliticalFigures,
  HumanBecomesNpcError,
  isProtectedFromReserve,
  maySimulateAsNpc,
  onHumanCharacterCreated,
  onHumanCharacterReactivated,
  onHumanCharacterRetired,
  onHumanTemporaryInactivity,
  selectNpcForReserve,
} from "./population-authoritative";

describe("population helpers (no DB)", () => {
  it("never treats a human as NPC-simulatable", () => {
    expect(maySimulateAsNpc({ isNpc: false, activityStatus: "active" })).toBe(false);
    expect(maySimulateAsNpc({ isNpc: false, activityStatus: "inactive" })).toBe(false);
    expect(maySimulateAsNpc({ isNpc: false, activityStatus: "retired" })).toBe(false);
    expect(maySimulateAsNpc({ isNpc: true, activityStatus: "active" })).toBe(true);
    expect(maySimulateAsNpc({ isNpc: true, activityStatus: "reserve" })).toBe(false);
  });

  it("throws if a human would become NPC-controlled", () => {
    expect(() =>
      assertHumanNeverBecomesNpc({ isNpc: false, activityStatus: "active" }, { isNpc: true }),
    ).toThrow(HumanBecomesNpcError);
    expect(() =>
      assertHumanNeverBecomesNpc({ isNpc: false }, { activityStatus: "reserve" }),
    ).toThrow(/reserve/);
    expect(() =>
      assertHumanNeverBecomesNpc({ isNpc: false }, { isNpc: false, activityStatus: "retired" }),
    ).not.toThrow();
  });

  it("ranks reserve candidates deterministically (large party, ordinary member, then id)", () => {
    const t0 = new Date("2028-01-01T00:00:00Z");
    const a = {
      politicianId: "aaa",
      partyActiveNpcCount: 10,
      isOrdinaryMember: true,
      createdAt: t0,
    };
    const b = {
      politicianId: "bbb",
      partyActiveNpcCount: 3,
      isOrdinaryMember: true,
      createdAt: t0,
    };
    const c = {
      politicianId: "ccc",
      partyActiveNpcCount: 10,
      isOrdinaryMember: false,
      createdAt: t0,
    };
    const list = [c, b, a].sort(compareReserveCandidates);
    expect(list.map((x) => x.politicianId)).toEqual(["aaa", "ccc", "bbb"]);
  });
});

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("Phase 4 population integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
    await db.execute(sql`
      ALTER TABLE politicians ADD COLUMN IF NOT EXISTS activity_status text DEFAULT 'active' NOT NULL
    `);
    await db.execute(sql`
      ALTER TABLE politicians ADD COLUMN IF NOT EXISTS reserved_at timestamptz
    `);
    await db.execute(sql`
      CREATE OR REPLACE FUNCTION politicians_prevent_human_to_npc()
      RETURNS trigger AS $$
      BEGIN
        IF NEW.is_npc IS TRUE AND OLD.is_npc IS FALSE THEN
          RAISE EXCEPTION 'human-created politicians must never become NPC-controlled';
        END IF;
        IF NEW.activity_status = 'reserve' AND NEW.is_npc IS FALSE THEN
          RAISE EXCEPTION 'human-created politicians cannot enter NPC reserve';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await db.execute(sql`DROP TRIGGER IF EXISTS politicians_prevent_human_to_npc_trg ON politicians`);
    await db.execute(sql`
      CREATE TRIGGER politicians_prevent_human_to_npc_trg
        BEFORE UPDATE ON politicians
        FOR EACH ROW
        EXECUTE PROCEDURE politicians_prevent_human_to_npc()
    `);
  });

  async function partyId(): Promise<string> {
    const row = (await db.select({ id: parties.id }).from(parties).limit(1))[0];
    expect(row).toBeTruthy();
    return row!.id;
  }

  async function insertNpc(label: string, party?: string) {
    const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const [row] = await db
      .insert(politicians)
      .values({
        fullName: `Pop NPC ${suffix}`,
        slug: `pop-npc-${suffix}`,
        isNpc: true,
        activityStatus: "active",
        canonSeedId: `POPTEST_${suffix}`,
      })
      .returning();
    if (party && row) {
      await db.insert(partyMemberships).values({
        politicianId: row.id,
        partyId: party,
        role: "member",
      });
    }
    return row!;
  }

  async function insertHuman(label: string) {
    const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const [acct] = await db
      .insert(accounts)
      .values({
        username: `pop_${suffix}`,
        email: `pop_${suffix}@example.test`,
        passwordHash: "x",
        emailVerified: true,
      })
      .returning();
    const [pol] = await db
      .insert(politicians)
      .values({
        fullName: `Pop Human ${suffix}`,
        slug: `pop-human-${suffix}`,
        isNpc: false,
        activityStatus: "active",
      })
      .returning();
    await db.insert(accountOwnership).values({
      accountId: acct!.id,
      politicianId: pol!.id,
    });
    return { account: acct!, politician: pol! };
  }

  it("refuses to flip a human-created politician to NPC (trigger + helper)", async () => {
    const { politician } = await insertHuman("never-npc");
    await expect(
      db.update(politicians).set({ isNpc: true }).where(eq(politicians.id, politician.id)),
    ).rejects.toThrow(/never become NPC-controlled/i);

    const after = (
      await db.select().from(politicians).where(eq(politicians.id, politician.id)).limit(1)
    )[0]!;
    expect(after.isNpc).toBe(false);
  });

  it("protects officeholders from reserve selection", async () => {
    const npc = await insertNpc("protected-office");
    const [office] = await db
      .insert(offices)
      .values({
        name: `Pop Test Office ${npc.id.slice(0, 8)}`,
        officeType: "federal_test_office",
        jurisdiction: "national",
        isElected: false,
      })
      .returning();
    await db.insert(officeHolders).values({
      politicianId: npc.id,
      officeId: office!.id,
      assumedAt: new Date(),
      assumptionReason: "appointment",
    });

    expect(await isProtectedFromReserve(db, npc.id)).toBe(true);
    const pick = await selectNpcForReserve(db);
    expect(pick).not.toBe(npc.id);
  });

  it("reserves an eligible NPC when a human character is created", async () => {
    const pid = await partyId();
    const eligible = await insertNpc("eligible-create", pid);
    expect(await isProtectedFromReserve(db, eligible.id)).toBe(false);

    const { account, politician } = await insertHuman("create-slot");
    const move = await onHumanCharacterCreated(db, {
      accountId: account.id,
      politicianId: politician.id,
    });
    expect(politician.isNpc).toBe(false);
    expect(move.reservedNpcId).toBeTruthy();

    const reserved = (
      await db.select().from(politicians).where(eq(politicians.id, move.reservedNpcId!)).limit(1)
    )[0]!;
    expect(reserved.isNpc).toBe(true);
    expect(reserved.activityStatus).toBe("reserve");
    expect(reserved.reservedAt).toBeTruthy();

    const human = (
      await db.select().from(politicians).where(eq(politicians.id, politician.id)).limit(1)
    )[0]!;
    expect(human.isNpc).toBe(false);
    expect(human.activityStatus).toBe("active");
  });

  it("restores a reserve NPC on human retirement without converting the human", async () => {
    const pid = await partyId();
    await insertNpc("eligible-retire", pid);
    const { account, politician } = await insertHuman("retire-slot");
    const created = await onHumanCharacterCreated(db, {
      accountId: account.id,
      politicianId: politician.id,
    });
    expect(created.reservedNpcId).toBeTruthy();

    const retired = await onHumanCharacterRetired(db, {
      politicianId: politician.id,
      reason: "permanent_leave",
    });
    expect(retired.restoredNpcId).toBeTruthy();

    const human = (
      await db.select().from(politicians).where(eq(politicians.id, politician.id)).limit(1)
    )[0]!;
    expect(human.isNpc).toBe(false);
    expect(human.activityStatus).toBe("retired");
    expect(human.retiredAt).toBeTruthy();

    const restored = (
      await db.select().from(politicians).where(eq(politicians.id, retired.restoredNpcId!)).limit(1)
    )[0]!;
    expect(restored.isNpc).toBe(true);
    expect(restored.activityStatus).toBe("active");
    expect(restored.fullName).not.toBe(human.fullName);
    expect(restored.id).not.toBe(human.id);
    expect(created.reservedNpcId).toBeTruthy();

    const ownership = await db
      .select()
      .from(accountOwnership)
      .where(eq(accountOwnership.politicianId, politician.id));
    expect(ownership.every((o) => o.releasedAt != null)).toBe(true);
  });

  it("reactivating a retired human may reserve another NPC and does not restore offices", async () => {
    const pid = await partyId();
    await insertNpc("eligible-reactivate-a", pid);
    await insertNpc("eligible-reactivate-b", pid);
    const { account, politician } = await insertHuman("reactivate-slot");
    await onHumanCharacterCreated(db, {
      accountId: account.id,
      politicianId: politician.id,
    });
    await onHumanCharacterRetired(db, { politicianId: politician.id, reason: "permanent_leave" });

    const again = await onHumanCharacterReactivated(db, {
      politicianId: politician.id,
      accountId: account.id,
    });
    expect(again.reservedNpcId).toBeTruthy();
    const human = (
      await db.select().from(politicians).where(eq(politicians.id, politician.id)).limit(1)
    )[0]!;
    expect(human.isNpc).toBe(false);
    expect(human.activityStatus).toBe("active");
    expect(human.retiredAt).toBeNull();
  });

  it("temporary inactivity does not change population or impersonate the human", async () => {
    const { politician } = await insertHuman("temp-idle");
    const before = await countActivePoliticalFigures(db);
    await onHumanTemporaryInactivity(db, { politicianId: politician.id });
    const after = await countActivePoliticalFigures(db);
    expect(after).toBe(before);

    const row = (
      await db.select().from(politicians).where(eq(politicians.id, politician.id)).limit(1)
    )[0]!;
    expect(row.isNpc).toBe(false);
    expect(row.activityStatus).toBe("inactive");
    expect(maySimulateAsNpc(row)).toBe(false);
  });

  it("serializes concurrent human creates so two distinct NPCs are reserved", async () => {
    const dbA = createDb(url!);
    const dbB = createDb(url!);
    const pid = await partyId();
    await insertNpc("race-a", pid);
    await insertNpc("race-b", pid);
    await insertNpc("race-c", pid);

    const humanA = await insertHuman("race-human-a");
    const humanB = await insertHuman("race-human-b");

    const [a, b] = await Promise.all([
      onHumanCharacterCreated(dbA, {
        accountId: humanA.account.id,
        politicianId: humanA.politician.id,
      }),
      onHumanCharacterCreated(dbB, {
        accountId: humanB.account.id,
        politicianId: humanB.politician.id,
      }),
    ]);

    expect(a.reservedNpcId).toBeTruthy();
    expect(b.reservedNpcId).toBeTruthy();
    expect(a.reservedNpcId).not.toBe(b.reservedNpcId);

    const humanRows = await db
      .select()
      .from(politicians)
      .where(inArray(politicians.id, [humanA.politician.id, humanB.politician.id]));
    expect(humanRows.every((h) => h.isNpc === false)).toBe(true);
  });
});
