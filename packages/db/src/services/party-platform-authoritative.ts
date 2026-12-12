import { and, eq, isNull } from "drizzle-orm";
import { CANON_ISSUES } from "@lorsain/content/issues";
import { roleHasPermission } from "@lorsain/content/party-rules";
import type { Database } from "../index";
import { partyMemberships, partyPlatformPositions, parties } from "../schema";

export async function listPartyPlatform(db: Database, partyId: string) {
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
  return { ok: true as const, position: clamped };
}
