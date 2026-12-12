/**
 * Official caucus/faction platforms.
 *
 * Phase 6.1: organizational and informational only — these positions are NOT
 * consumed by electorate rebuild, polling, or NPC ballot scoring. Distinct from
 * derived member-average ideology (which is not stored here).
 */
import { and, eq, isNull } from "drizzle-orm";
import { CANON_ISSUES } from "@lorsain/content/issues";
import { roleHasPermission } from "@lorsain/content/party-rules";
import type { Database } from "../index";
import {
  factionPlatformPositions,
  partyFactions,
  partyMemberships,
} from "../schema";

export async function getFactionPlatform(db: Database, factionId: string) {
  const rows = await db
    .select()
    .from(factionPlatformPositions)
    .where(eq(factionPlatformPositions.factionId, factionId));
  return rows.map((r) => ({
    issueId: r.issueId,
    position: Number(r.position),
    summary: r.summary,
    updatedAt: r.updatedAt,
  }));
}

export async function setFactionPlatformPosition(
  db: Database,
  opts: {
    factionId: string;
    politicianId: string;
    issueId: string;
    position: number;
    summary?: string | null;
  },
) {
  if (!CANON_ISSUES.some((i) => i.id === opts.issueId)) {
    return { ok: false as const, error: "unknown_issue" };
  }
  const faction = await db
    .select()
    .from(partyFactions)
    .where(eq(partyFactions.id, opts.factionId))
    .limit(1);
  if (!faction[0]) return { ok: false as const, error: "faction_not_found" };

  const mem = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, opts.politicianId),
        eq(partyMemberships.partyId, faction[0].partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  const role = mem[0]?.role ?? "member";
  const inFaction = mem[0]?.factionId === opts.factionId;
  // Party leadership or faction members with branding/comms roles may edit.
  const authorized =
    role === "leader" ||
    roleHasPermission(role, "manage_branding") ||
    roleHasPermission(role, "issue_party_comms") ||
    (inFaction && (role === "whip" || role === "deputy_leader"));
  if (!authorized) return { ok: false as const, error: "not_authorized" };

  const clamped = Math.max(-1, Math.min(1, opts.position));
  const existing = await db
    .select()
    .from(factionPlatformPositions)
    .where(
      and(
        eq(factionPlatformPositions.factionId, opts.factionId),
        eq(factionPlatformPositions.issueId, opts.issueId),
      ),
    )
    .limit(1);

  if (existing[0]) {
    await db
      .update(factionPlatformPositions)
      .set({
        position: String(clamped),
        summary: opts.summary ?? existing[0].summary,
        updatedByPoliticianId: opts.politicianId,
        updatedAt: new Date(),
      })
      .where(eq(factionPlatformPositions.id, existing[0].id));
  } else {
    await db.insert(factionPlatformPositions).values({
      factionId: opts.factionId,
      issueId: opts.issueId,
      position: String(clamped),
      summary: opts.summary ?? null,
      updatedByPoliticianId: opts.politicianId,
    });
  }
  return { ok: true as const, position: clamped };
}
