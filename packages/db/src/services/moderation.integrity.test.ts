import { describe, expect, it, beforeAll } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  accountOwnership,
  accounts,
  contentReports,
  politicians,
  registrationFingerprints,
} from "../schema";
import {
  detectDuplicateRegistrations,
  executeAccountDeletion,
  fileReport,
  hashFingerprint,
  recordRegistrationFingerprint,
  resolveReport,
  submitAppeal,
} from "./moderation-authoritative";

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("Phase 4 moderation integrity", () => {
  const db = createDb(url!);
  const stamp = Date.now();
  let accountId = "";
  let politicianId = "";
  let username = "";

  beforeAll(async () => {
    await db.execute(sql`select 1`);
    username = `mod_${stamp}`;
    const [acc] = await db
      .insert(accounts)
      .values({
        username,
        email: `mod_${stamp}@test.local`,
        passwordHash: "x",
        emailVerified: true,
      })
      .returning();
    accountId = acc!.id;

    // Ensure at least one reserve NPC for retirement restore
    await db.insert(politicians).values({
      fullName: `Reserve NPC ${stamp}`,
      slug: `reserve-npc-${stamp}`,
      isNpc: true,
      activityStatus: "reserve",
      reservedAt: new Date(),
      homeConstituencyId: "C001",
      canonSeedId: `TEST_RESERVE_${stamp}`,
    });

    const [pol] = await db
      .insert(politicians)
      .values({
        fullName: `Mod Test ${stamp}`,
        slug: `mod-test-${stamp}`,
        isNpc: false,
        activityStatus: "active",
        homeConstituencyId: "C001",
      })
      .returning();
    politicianId = pol!.id;

    await db.insert(accountOwnership).values({
      accountId,
      politicianId,
    });
  });

  it("detects duplicate registration fingerprints as soft flags", async () => {
    const ipHash = hashFingerprint(`10.0.0.${stamp % 200}`);
    const deviceHash = hashFingerprint(`device-${stamp}`);
    await recordRegistrationFingerprint(db, {
      accountId,
      ip: `10.0.0.${stamp % 200}`,
      device: `device-${stamp}`,
    });
    const [other] = await db
      .insert(accounts)
      .values({
        username: `mod2_${stamp}`,
        email: `mod2_${stamp}@test.local`,
        passwordHash: "x",
        emailVerified: true,
      })
      .returning();
    await db.insert(registrationFingerprints).values({
      accountId: other!.id,
      ipHash,
      deviceHash: hashFingerprint("other-device"),
    });

    const dup = await detectDuplicateRegistrations(db, {
      ipHash,
      deviceHash,
      excludeAccountId: accountId,
    });
    expect(dup.softFlag).toBe(true);
    expect(dup.candidates.some((c) => c.accountId === other!.id)).toBe(true);
  });

  it("files and dismisses a report", async () => {
    const report = await fileReport(db, {
      reporterAccountId: accountId,
      targetType: "bio",
      category: "spam",
      targetPoliticianId: politicianId,
      details: "test",
    });
    expect(report.status).toBe("open");

    await resolveReport(db, {
      reportId: report.id,
      resolverAccountId: accountId,
      resolution: "dismissed",
      note: "not actionable",
    });
    const [updated] = await db
      .select()
      .from(contentReports)
      .where(eq(contentReports.id, report.id));
    expect(updated!.status).toBe("dismissed");
  });

  it("accepts appeals", async () => {
    const appeal = await submitAppeal(db, {
      accountId,
      reason: "Please review my case",
    });
    expect(appeal.status).toBe("open");
  });

  it("deletes account by retiring human — never NPC convert", async () => {
    const [before] = await db.select().from(politicians).where(eq(politicians.id, politicianId));
    expect(before!.isNpc).toBe(false);

    await executeAccountDeletion(db, {
      accountId,
      confirmUsername: username,
    });

    const [after] = await db.select().from(politicians).where(eq(politicians.id, politicianId));
    expect(after!.isNpc).toBe(false);
    expect(after!.activityStatus).toBe("retired");

    const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
    expect(acc!.deletedAt).not.toBeNull();
    expect(acc!.email.startsWith("deleted+")).toBe(true);
  });
});
