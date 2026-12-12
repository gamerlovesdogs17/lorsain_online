import { and, eq, isNull } from "drizzle-orm";
import { CANON_ISSUES } from "@lorsain/content/issues";
import { getCanonicalPartyPlatform } from "@lorsain/content/party-platforms";
import { roleHasPermission } from "@lorsain/content/party-rules";
import type { Database } from "../index";
import { partyMemberships, partyPlatformPositions, parties } from "../schema";

/** Seed missing platform rows from canonical party positions. Idempotent. */
export async function ensureCanonicalPartyPlatforms(db: Database) {
  const partyRows = await db.select({ id: parties.id, canonId: parties.canonId }).from(parties);
  let inserted = 0;
  for (const party of partyRows) {
    const existing = await db
      .select({ issueId: partyPlatformPositions.issueId })
      .from(partyPlatformPositions)
      .where(eq(partyPlatformPositions.partyId, party.id));
    const have = new Set(existing.map((r) => r.issueId));
    const canon = getCanonicalPartyPlatform(party.canonId);
    for (const [issueId, position] of Object.entries(canon)) {
      if (have.has(issueId)) continue;
      await db.insert(partyPlatformPositions).values({
        partyId: party.id,
        issueId,
        position: String(position),
        summary: "Canonical founding platform",
      });
      inserted += 1;
    }
  }
  return { inserted, parties: partyRows.length };
}

export async function listPartyPlatform(db: Database, partyId: string) {
  const party = await db
    .select({ id: parties.id, canonId: parties.canonId })
    .from(parties)
    .where(eq(parties.id, partyId))
    .limit(1);
  if (party[0]) {
    const existing = await db
      .select({ issueId: partyPlatformPositions.issueId })
      .from(partyPlatformPositions)
      .where(eq(partyPlatformPositions.partyId, partyId));
    const have = new Set(existing.map((r) => r.issueId));
    const canon = getCanonicalPartyPlatform(party[0].canonId);
    for (const [issueId, position] of Object.entries(canon)) {
      if (have.has(issueId)) continue;
      await db.insert(partyPlatformPositions).values({
        partyId,
        issueId,
        position: String(position),
        summary: "Canonical founding platform",
      });
    }
  }
  const rows = await db
    .select()
    .from(partyPlatformPositions)
    .where(eq(partyPlatformPositions.partyId, partyId));
  return rows.map((r) => ({
    issueId: r.issueId,
    position: Number(r.position),
    summary: r.summary,
    updatedAt: r.updatedAt,
  }));
}

export async function setPartyPlatformPosition(
  db: Database,
  opts: {
    partyId: string;
    politicianId: string;
    issueId: string;
    position: number;
    summary?: string | null;
  },
) {
  if (!CANON_ISSUES.some((i) => i.id === opts.issueId)) {
    return { ok: false as const, error: "unknown_issue" };
  }
  const mem = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, opts.politicianId),
        eq(partyMemberships.partyId, opts.partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  const role = mem[0]?.role ?? "member";
  if (
    !roleHasPermission(role, "manage_branding") &&
    !roleHasPermission(role, "issue_party_comms") &&
    role !== "leader"
  ) {
    return { ok: false as const, error: "not_authorized" };
  }
  const party = await db.select().from(parties).where(eq(parties.id, opts.partyId)).limit(1);
  if (!party[0] || party[0].dissolvedAt) return { ok: false as const, error: "party_not_found" };

  const clamped = Math.max(-1, Math.min(1, opts.position));
  const existing = await db
    .select()
    .from(partyPlatformPositions)
    .where(
      and(
        eq(partyPlatformPositions.partyId, opts.partyId),
        eq(partyPlatformPositions.issueId, opts.issueId),
      ),
    )
    .limit(1);

  const previous = existing[0] ? Number(existing[0].position) : null;

  if (existing[0]) {
    await db
      .update(partyPlatformPositions)
      .set({
        position: String(clamped),
        summary: opts.summary ?? existing[0].summary,
        updatedByPoliticianId: opts.politicianId,
        updatedAt: new Date(),
      })
      .where(eq(partyPlatformPositions.id, existing[0].id));
  } else {
    await db.insert(partyPlatformPositions).values({
      partyId: opts.partyId,
      issueId: opts.issueId,
      position: String(clamped),
      summary: opts.summary ?? null,
      updatedByPoliticianId: opts.politicianId,
    });
  }

  const { worldState } = await import("../schema");
  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const { maybeApplyPartyPlatformChangePenalty } = await import("./ideology-change-penalties");
  await maybeApplyPartyPlatformChangePenalty({
    meta: ws?.metadata,
    partyId: opts.partyId,
    issueId: opts.issueId,
    previous,
    next: clamped,
  });

  return { ok: true as const, position: clamped };
}
