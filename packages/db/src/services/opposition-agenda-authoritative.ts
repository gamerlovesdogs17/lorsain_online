/**
 * Persist opposition party + counter-agenda on world metadata.
 * Adapted from AHD oppositionBehavior + governingAgenda pairing.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  computeOppositionAgenda,
  identifyOppositionParty,
  ideologyFromIssuePositions,
  type GoverningAgenda,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  assemblySeats,
  parties,
  partyMemberships,
  politicians,
  worldState,
} from "../schema";
import { readGoverningAgenda } from "./government-agenda-authoritative";
import { resolvePoliticianIdeology, legislativeIdeologyAxes } from "./ideology-resolution";
import { updateWorldMetadata } from "./world-metadata";

export function readOppositionMeta(metadata: unknown): {
  oppositionPartyId: string | null;
  oppositionAgenda: GoverningAgenda | null;
  governingPartyId: string | null;
} {
  if (!metadata || typeof metadata !== "object") {
    return { oppositionPartyId: null, oppositionAgenda: null, governingPartyId: null };
  }
  const m = metadata as Record<string, unknown>;
  const agenda =
    m.oppositionAgenda && typeof m.oppositionAgenda === "object"
      ? (m.oppositionAgenda as GoverningAgenda)
      : null;
  return {
    oppositionPartyId: typeof m.oppositionPartyId === "string" ? m.oppositionPartyId : null,
    oppositionAgenda: agenda && Array.isArray(agenda.items) ? agenda : null,
    governingPartyId: typeof m.governingPartyId === "string" ? m.governingPartyId : null,
  };
}

async function seatsByParty(db: Database): Promise<Record<string, number>> {
  const rows = await db
    .select({
      partyId: partyMemberships.partyId,
      c: sql<number>`count(*)::int`,
    })
    .from(assemblySeats)
    .innerJoin(
      partyMemberships,
      and(
        eq(partyMemberships.politicianId, assemblySeats.politicianId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`))
    .groupBy(partyMemberships.partyId);
  const out: Record<string, number> = {};
  for (const r of rows) out[r.partyId] = Number(r.c);
  return out;
}

async function governingPartyId(db: Database, metadata: unknown): Promise<string | null> {
  if (metadata && typeof metadata === "object") {
    const m = metadata as Record<string, unknown>;
    if (typeof m.governingPartyId === "string") return m.governingPartyId;
    if (typeof m.governingHeadPoliticianId === "string") {
      const [mem] = await db
        .select({ partyId: partyMemberships.partyId })
        .from(partyMemberships)
        .where(
          and(
            eq(partyMemberships.politicianId, m.governingHeadPoliticianId),
            isNull(partyMemberships.leftAt),
          ),
        )
        .limit(1);
      if (mem?.partyId) return mem.partyId;
    }
  }
  return null;
}

/**
 * Refresh opposition identity + counter-agenda (at most every 6 ticks).
 */
export async function refreshOppositionAgenda(
  db: Database,
  opts: { tickIndex: number; force?: boolean },
): Promise<{
  ok: true;
  oppositionPartyId: string | null;
  agenda: GoverningAgenda | null;
  skipped?: string;
}> {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: true, oppositionPartyId: null, agenda: null, skipped: "no_world" };

  const existing = readOppositionMeta(ws.metadata);
  if (
    !opts.force &&
    existing.oppositionAgenda &&
    typeof existing.oppositionAgenda.computedTick === "number" &&
    opts.tickIndex - existing.oppositionAgenda.computedTick < 6
  ) {
    return {
      ok: true,
      oppositionPartyId: existing.oppositionPartyId,
      agenda: existing.oppositionAgenda,
      skipped: "fresh",
    };
  }

  const seats = await seatsByParty(db);
  const govPartyId = await governingPartyId(db, ws.metadata);
  const opp = identifyOppositionParty(seats, govPartyId);
  if (!opp) {
    await updateWorldMetadata(db, (m) => ({
      ...m,
      oppositionPartyId: null,
      oppositionAgenda: null,
      oppositionAgendaIssues: [],
      governingPartyId: govPartyId,
    }));
    return { ok: true, oppositionPartyId: null, agenda: null, skipped: "no_opposition" };
  }

  // Lead opposition MP for ideology — first seat holder in that party
  const [leader] = await db
    .select({ politicianId: assemblySeats.politicianId })
    .from(assemblySeats)
    .innerJoin(
      partyMemberships,
      and(
        eq(partyMemberships.politicianId, assemblySeats.politicianId),
        eq(partyMemberships.partyId, opp.partyId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .innerJoin(politicians, eq(politicians.id, assemblySeats.politicianId))
    .where(and(isNull(assemblySeats.vacatedAt), eq(politicians.isNpc, true)))
    .limit(1);

  let ideology = { economic: -0.2, social: 0, authority: 0, green: 0 };
  if (leader?.politicianId) {
    const resolved = await resolvePoliticianIdeology(db, leader.politicianId);
    const axes = legislativeIdeologyAxes(resolved);
    const fromIssues = ideologyFromIssuePositions(resolved.positions);
    ideology = {
      economic: axes.economic ?? fromIssues.economic ?? 0,
      social: axes.social ?? fromIssues.social ?? 0,
      authority: axes.authority ?? fromIssues.authority ?? 0,
      green: axes.green ?? fromIssues.green ?? 0,
    };
  }

  const govAgenda = readGoverningAgenda(ws.metadata);
  const agenda = computeOppositionAgenda({
    ideology,
    governmentAgenda: govAgenda,
    ambition: 0.65,
    computedTick: opts.tickIndex,
  });

  const [partyRow] = await db
    .select({ short: parties.shortName, name: parties.name })
    .from(parties)
    .where(eq(parties.id, opp.partyId))
    .limit(1);

  await updateWorldMetadata(db, (m) => ({
    ...m,
    governingPartyId: govPartyId,
    oppositionPartyId: opp.partyId,
    oppositionPartyShort: partyRow?.short ?? null,
    oppositionPartyName: partyRow?.name ?? null,
    oppositionAgenda: agenda,
    oppositionAgendaIssues: agenda.issueIds,
  }));

  const { auditLog } = await import("../schema");
  await db.insert(auditLog).values({
    eventType: "opposition.agenda_refreshed",
    targetEntity: "party",
    targetId: opp.partyId,
    payload: {
      seats: opp.seats,
      issueIds: agenda.issueIds,
      domains: agenda.items.map((i) => i.domain),
      tick: opts.tickIndex,
    },
  });

  return { ok: true, oppositionPartyId: opp.partyId, agenda };
}
