import { and, eq, isNull } from "@lorsain/db/drizzle";
import { partyMemberships } from "@lorsain/db/schema";
import { roleHasPermission, type PartyLeadershipPermission } from "@lorsain/content/party-rules";
import { getDb } from "@/lib/db";

export async function getActiveMembership(politicianId: string, partyId?: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(partyMemberships)
    .where(
      partyId
        ? and(
            eq(partyMemberships.politicianId, politicianId),
            eq(partyMemberships.partyId, partyId),
            isNull(partyMemberships.leftAt),
          )
        : and(eq(partyMemberships.politicianId, politicianId), isNull(partyMemberships.leftAt)),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function requirePartyPermission(
  politicianId: string,
  partyId: string,
  permission: PartyLeadershipPermission,
) {
  const mem = await getActiveMembership(politicianId, partyId);
  if (!mem) return { ok: false as const, reason: "not_member" };
  if (!roleHasPermission(mem.role, permission)) {
    return { ok: false as const, reason: "forbidden", role: mem.role };
  }
  return { ok: true as const, membership: mem };
}
