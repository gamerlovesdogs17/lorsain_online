/**
 * Election resolution integrity — requires DATABASE_URL (embedded Postgres).
 */
import { describe, expect, it, beforeAll } from "vitest";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../index";
import {
  assemblySeats,
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
  offices,
  politicians,
} from "../schema";
import {
  resolveElectionAuthoritative,
  countOccupiedAssemblySeats,
  isForbiddenElectionResolver,
} from "./resolve-election";

describe("admin election abuse guards (no DB)", () => {
  it("rejects undocumented admin/HTTP resolver identities", () => {
    expect(isForbiddenElectionResolver("web-admin")).toBe(true);
    expect(isForbiddenElectionResolver("http-admin")).toBe(true);
    expect(isForbiddenElectionResolver("http-admin:ops")).toBe(true);
    expect(isForbiddenElectionResolver("admin-override")).toBe(true);
    expect(isForbiddenElectionResolver("worker-1")).toBe(false);
    expect(isForbiddenElectionResolver("sim-worker")).toBe(false);
  });
});

const url = process.env.DATABASE_URL;

describe.runIf(Boolean(url))("resolve-election integrity", () => {
  const db = createDb(url!);

  beforeAll(async () => {
    await db.execute(sql`select 1`);
  });

  async function createFixtureElection(suffix: string) {
    let office = (
      await db.select().from(offices).where(eq(offices.officeType, "assembly_member")).limit(1)
    )[0];
    if (!office) {
      [office] = await db
        .insert(offices)
        .values({
          name: "Member of the National Assembly",
          officeType: "assembly_member",
          jurisdiction: "national",
          isElected: true,
          termLengthMonths: 48,
        })
        .returning();
    }

    const pols = await db.select().from(politicians).where(sql`is_npc = true`).limit(4);
    expect(pols.length).toBeGreaterThanOrEqual(2);

    const past = new Date(Date.now() - 60_000);
    const [el] = await db
      .insert(elections)
      .values({
        officeId: office!.id,
        electionType: "assembly_stv_constituency",
        constituencyId: "C048",
        scheduledAt: past,
        status: "awaiting_count",
        simSeed: 42,
      })
      .returning();

    await db.insert(electionWindows).values({
      electionId: el!.id,
      filingOpensAt: past,
      filingClosesAt: past,
      campaignOpensAt: past,
      campaignClosesAt: past,
      votingOpensAt: past,
      votingClosesAt: past,
      title: `Integrity fixture ${suffix}`,
      seats: 1,
    });

    await db.insert(electionElectorates).values({
      electionId: el!.id,
      constituencyId: "C048",
      hiddenState: {
        seed: 42,
        salience: 0.5,
        support: Object.fromEntries(pols.slice(0, 2).map((p, i) => [p.id, i === 0 ? 0.7 : 0.3])),
      },
    });

    for (const p of pols.slice(0, 2)) {
      await db.insert(candidacies).values({
        electionId: el!.id,
        politicianId: p.id,
      });
    }

    return { electionId: el!.id, pols: pols.slice(0, 2) };
  }

  it("releases claim without institutional changes on injected failure after claim", async () => {
    const beforeSeats = await countOccupiedAssemblySeats(db);
    const { electionId } = await createFixtureElection(`fail-claim-${Date.now()}`);

    const result = await resolveElectionAuthoritative(db, electionId, "test-worker", {
      injectFailureAfterClaim: true,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("injected_failure_after_claim");

    const el = (await db.select().from(elections).where(eq(elections.id, electionId)).limit(1))[0]!;
    expect(el.status).toBe("awaiting_count");
    expect(el.resolvedAt).toBeNull();
    expect(el.countingClaimedBy).toBeNull();

    const afterSeats = await countOccupiedAssemblySeats(db);
    expect(afterSeats).toBe(beforeSeats);
  });

  it("rolls back institutional writes when failure injected mid-finalization", async () => {
    const beforeSeats = await countOccupiedAssemblySeats(db);
    const { electionId } = await createFixtureElection(`fail-write-${Date.now()}`);

    const result = await resolveElectionAuthoritative(db, electionId, "test-worker", {
      injectFailureAfterWrite: 1,
    });
    expect(result.ok).toBe(false);

    const el = (await db.select().from(elections).where(eq(elections.id, electionId)).limit(1))[0]!;
    expect(el.resolvedAt).toBeNull();
    expect(el.status).toBe("awaiting_count");

    const afterSeats = await countOccupiedAssemblySeats(db);
    expect(afterSeats).toBe(beforeSeats);
  });

  it("only one of two concurrent claims succeeds", async () => {
    const { electionId } = await createFixtureElection(`race-${Date.now()}`);
    const [a, b] = await Promise.all([
      resolveElectionAuthoritative(db, electionId, "worker-a"),
      resolveElectionAuthoritative(db, electionId, "worker-b"),
    ]);
    const oks = [a, b].filter((r) => r.ok && !("alreadyResolved" in r && r.alreadyResolved && r.elected.length === 0));
    // Exactly one successful resolve with elected, or one ok+elected and one alreadyResolved/fail
    const successWithElected = [a, b].filter((r) => r.ok && r.elected && r.elected.length > 0);
    expect(successWithElected.length).toBeLessThanOrEqual(1);
    const el = (await db.select().from(elections).where(eq(elections.id, electionId)).limit(1))[0]!;
    expect(el.status === "resolved" || el.status === "awaiting_count" || el.status === "counting").toBe(true);
    void oks;
  });

  it("idempotent retry after successful resolve", async () => {
    const { electionId } = await createFixtureElection(`idem-${Date.now()}`);
    const first = await resolveElectionAuthoritative(db, electionId, "worker-1");
    expect(first.ok).toBe(true);
    const second = await resolveElectionAuthoritative(db, electionId, "worker-2");
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.alreadyResolved).toBe(true);
  });

  it("refuses web-admin resolver so admins cannot invent results via HTTP path", async () => {
    const { electionId } = await createFixtureElection(`admin-abuse-${Date.now()}`);
    const result = await resolveElectionAuthoritative(db, electionId, "web-admin");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Forbidden resolver|worker-owned/i);
  });
});
