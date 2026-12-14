/**
 * Party leadership electoral / legislative priorities — authoritative metadata.
 */
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../index";
import { auditLog, parties, partyMemberships, worldState } from "../schema";
import { assertNotPausedForCompetitiveAction } from "./pause-action-gate";
import { updateWorldMetadata } from "./world-metadata";

export type PartyElectoralPriority = {
  constituencyId: string;
  weight: number;
  note?: string;
};

export async function setPartyElectoralPriorities(
  db: Database,
  opts: {
    accountId: string;
    politicianId: string;
    partyId: string;
    priorities: PartyElectoralPriority[];
  },
) {
  const pause = await assertNotPausedForCompetitiveAction(db, "party_priorities");
  if (!pause.ok) return { ok: false as const, error: pause.error };

  if (opts.priorities.length > 12) {
    return { ok: false as const, error: "At most 12 constituency priorities" };
  }
  for (const p of opts.priorities) {
    if (!p.constituencyId || typeof p.weight !== "number" || p.weight < 0 || p.weight > 1) {
      return { ok: false as const, error: "Invalid priority entry" };
    }
  }

  const [mem] = await db
    .select({ role: partyMemberships.role })
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.politicianId, opts.politicianId),
        eq(partyMemberships.partyId, opts.partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!mem || !["leader", "whip", "floor_leader"].includes(mem.role)) {
    return { ok: false as const, error: "Only party leadership may set electoral priorities" };
  }

  const [party] = await db
    .select({ id: parties.id, short: parties.shortName })
    .from(parties)
    .where(eq(parties.id, opts.partyId))
    .limit(1);
  if (!party) return { ok: false as const, error: "Unknown party" };

  const [ws] = await db.select().from(worldState).limit(1);
  const tick = ws ? Number(ws.tickIndex) : 0;

  const cleaned = opts.priorities
    .map((p) => ({
      constituencyId: p.constituencyId,
      weight: Number(p.weight.toFixed(3)),
      note: p.note?.slice(0, 120),
    }))
    .sort((a, b) => b.weight - a.weight || a.constituencyId.localeCompare(b.constituencyId));

  await updateWorldMetadata(db, (m) => {
    const map =
      m.partyElectoralPriorities && typeof m.partyElectoralPriorities === "object"
        ? { ...(m.partyElectoralPriorities as Record<string, unknown>) }
        : {};
    map[opts.partyId] = {
      priorities: cleaned,
      setBy: opts.politicianId,
      tick,
      short: party.short,
    };
    return { ...m, partyElectoralPriorities: map };
  });

  await db.insert(auditLog).values({
    eventType: "party.electoral_priorities",
    actorAccountId: opts.accountId,
    targetEntity: "party",
    targetId: opts.partyId,
    payload: { priorities: cleaned, tick },
  });

  return { ok: true as const, priorities: cleaned };
}
