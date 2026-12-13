/**
 * Persist and refresh NPC governing agenda on world metadata.
 */
import { and, eq, isNull } from "drizzle-orm";
import {
  computeGoverningAgenda,
  ideologyFromIssuePositions,
  type GoverningAgenda,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  cabinetAppointments,
  parties,
  partyMemberships,
  presidentialTerms,
  politicians,
  worldState,
} from "../schema";
import { resolvePoliticianIdeology, legislativeIdeologyAxes } from "./ideology-resolution";
import { updateWorldMetadata } from "./world-metadata";

export function readGoverningAgenda(metadata: unknown): GoverningAgenda | null {
  if (!metadata || typeof metadata !== "object") return null;
  const raw = (metadata as Record<string, unknown>).governingAgenda;
  if (!raw || typeof raw !== "object") return null;
  const a = raw as GoverningAgenda;
  if (!Array.isArray(a.items)) return null;
  return a;
}

async function resolveHeadOfGovernment(db: Database): Promise<string | null> {
  const [term] = await db
    .select({ politicianId: presidentialTerms.politicianId })
    .from(presidentialTerms)
    .where(isNull(presidentialTerms.endedAt))
    .limit(1);
  if (term?.politicianId) return term.politicianId;
  const [cab] = await db
    .select({ politicianId: cabinetAppointments.politicianId })
    .from(cabinetAppointments)
    .where(isNull(cabinetAppointments.vacatedAt))
    .limit(1);
  return cab?.politicianId ?? null;
}

/**
 * Recompute governing agenda from HoG ideology + conditions metadata.
 * Influences subsequent NPC bill introduction via metadata.governingAgendaIssues.
 */
export async function refreshGoverningAgenda(
  db: Database,
  opts: { tickIndex: number; force?: boolean },
): Promise<{ ok: true; agenda: GoverningAgenda | null; skipped?: string }> {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: true, agenda: null, skipped: "no_world" };

  const existing = readGoverningAgenda(ws.metadata);
  // Refresh at most every 6 ticks unless forced
  if (
    !opts.force &&
    existing &&
    typeof existing.computedTick === "number" &&
    opts.tickIndex - existing.computedTick < 6
  ) {
    return { ok: true, agenda: existing, skipped: "fresh" };
  }

  const hogId = await resolveHeadOfGovernment(db);
  if (!hogId) return { ok: true, agenda: null, skipped: "no_government" };

  const [hog] = await db
    .select({ isNpc: politicians.isNpc })
    .from(politicians)
    .where(eq(politicians.id, hogId))
    .limit(1);
  // Human president: still publish a soft agenda from their stances for NPC ministers
  const resolved = await resolvePoliticianIdeology(db, hogId);
  const axes = legislativeIdeologyAxes(resolved);
  const fromIssues = ideologyFromIssuePositions(resolved.positions);

  const meta =
    ws.metadata && typeof ws.metadata === "object"
      ? (ws.metadata as Record<string, unknown>)
      : {};
  const conditions =
    meta.economicConditions && typeof meta.economicConditions === "object"
      ? (meta.economicConditions as Record<string, number>)
      : undefined;

  const mem = await db
    .select({ partyId: partyMemberships.partyId, short: parties.shortName })
    .from(partyMemberships)
    .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(eq(partyMemberships.politicianId, hogId), isNull(partyMemberships.leftAt)))
    .limit(1);

  const agenda = computeGoverningAgenda({
    ideology: {
      economic: axes.economic ?? fromIssues.economic ?? 0,
      social: axes.social ?? fromIssues.social ?? 0,
      authority: axes.authority ?? fromIssues.authority ?? 0,
      green: axes.green ?? fromIssues.green ?? 0,
    },
    conditions,
    ambition: hog?.isNpc ? 0.7 : 0.55,
    computedTick: opts.tickIndex,
  });

  await updateWorldMetadata(db, (m) => ({
    ...m,
    governingAgenda: agenda,
    governingAgendaIssues: agenda.issueIds,
    governingPartyShort: mem[0]?.short ?? null,
    governingHeadPoliticianId: hogId,
  }));

  return { ok: true, agenda };
}
