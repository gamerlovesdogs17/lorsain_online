/**
 * Authoritative NPC decision scheduling — tier budgets for monthly agent pass.
 * Pure tier math lives in @lorsain/sim-core (AHD-adapted); this resolves offices
 * in bulk so we do not N+1 resolveOfficeSeniority across ~500 NPCs.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  classifyNpcDecisionTier,
  DEFAULT_MONTHLY_TIER_BUDGETS,
  diagnoseTierSelection,
  maxOfficeSeniority,
  selectTieredAgentsForPass,
  type NpcDecisionTier,
  type ScheduleDiagnostics,
  type TerenaOfficeSeniority,
  type TierBudgets,
  type TieredAgent,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  assemblySeats,
  cabinetAppointments,
  candidacies,
  elections,
  officeHolders,
  offices,
  partyMemberships,
  presidentialTerms,
} from "../schema";

function partyRoleToSeniority(role: string | null | undefined): TerenaOfficeSeniority | null {
  if (!role) return null;
  const r = role.toLowerCase();
  if (r === "leader") return "party_leader";
  if (r === "caucus_leader" || r === "faction_leader" || r === "caucus_chair") {
    return "caucus_leader";
  }
  if (r === "caucus_officer" || r === "faction_officer") return "caucus_officer";
  if (r === "deputy" || r === "whip" || r === "spokesperson" || r === "officer") {
    return "party_officer";
  }
  return null;
}

/** Bulk map politicianId → highest TerenaOfficeSeniority. */
export async function bulkResolveHighestOffices(
  db: Database,
  politicianIds: string[],
): Promise<Map<string, TerenaOfficeSeniority>> {
  const map = new Map<string, TerenaOfficeSeniority>();
  const ids = [...new Set(politicianIds.filter(Boolean))];
  if (!ids.length) return map;

  const officesBy = new Map<string, TerenaOfficeSeniority[]>();
  const push = (id: string, office: TerenaOfficeSeniority) => {
    const cur = officesBy.get(id) ?? [];
    cur.push(office);
    officesBy.set(id, cur);
  };

  const seats = await db
    .select({ politicianId: assemblySeats.politicianId })
    .from(assemblySeats)
    .where(and(inArray(assemblySeats.politicianId, ids), isNull(assemblySeats.vacatedAt)));
  for (const s of seats) {
    if (s.politicianId) push(s.politicianId, "assembly");
  }

  const mems = await db
    .select({ politicianId: partyMemberships.politicianId, role: partyMemberships.role })
    .from(partyMemberships)
    .where(and(inArray(partyMemberships.politicianId, ids), isNull(partyMemberships.leftAt)));
  for (const m of mems) {
    const sr = partyRoleToSeniority(m.role);
    if (sr) push(m.politicianId, sr);
  }

  const cabinet = await db
    .select({ politicianId: cabinetAppointments.politicianId })
    .from(cabinetAppointments)
    .where(
      and(inArray(cabinetAppointments.politicianId, ids), isNull(cabinetAppointments.vacatedAt)),
    );
  for (const c of cabinet) push(c.politicianId, "minister");

  const held = await db
    .select({
      politicianId: officeHolders.politicianId,
      officeType: offices.officeType,
      name: offices.name,
    })
    .from(officeHolders)
    .innerJoin(offices, eq(officeHolders.officeId, offices.id))
    .where(and(inArray(officeHolders.politicianId, ids), isNull(officeHolders.vacatedAt)));
  for (const h of held) {
    const t = (h.officeType ?? "").toLowerCase();
    const n = (h.name ?? "").toLowerCase();
    if (t === "president" || n.includes("president")) push(h.politicianId, "president");
    else if (t === "speaker" || n.includes("speaker")) push(h.politicianId, "speaker");
    else if (t.includes("minister") || n.includes("minister")) push(h.politicianId, "minister");
  }

  const terms = await db
    .select({ politicianId: presidentialTerms.politicianId })
    .from(presidentialTerms)
    .where(
      and(inArray(presidentialTerms.politicianId, ids), isNull(presidentialTerms.endedAt)),
    );
  for (const t of terms) push(t.politicianId, "president");

  for (const id of ids) {
    const list = officesBy.get(id) ?? [];
    map.set(id, list.length ? maxOfficeSeniority(list) : "none");
  }
  return map;
}

async function activeCandidateIds(db: Database, politicianIds: string[]): Promise<Set<string>> {
  const set = new Set<string>();
  if (!politicianIds.length) return set;
  const rows = await db
    .select({ politicianId: candidacies.politicianId })
    .from(candidacies)
    .innerJoin(elections, eq(candidacies.electionId, elections.id))
    .where(
      and(
        inArray(candidacies.politicianId, politicianIds),
        isNull(candidacies.withdrewAt),
        inArray(elections.status, [
          "upcoming",
          "filing",
          "campaign",
          "voting",
          "awaiting_count",
          "counting",
          "open",
          "scheduled",
        ]),
      ),
    );
  for (const r of rows) set.add(r.politicianId);
  return set;
}

export type ScheduledAgentPass<T extends { politicianId: string }> = {
  agents: T[];
  diagnostics: ScheduleDiagnostics;
};

/**
 * Order active NPC agents for the monthly pass using tier budgets.
 */
export async function scheduleMonthlyNpcAgents<T extends { politicianId: string }>(
  db: Database,
  allAgents: readonly T[],
  tickIndex: number,
  budgets: TierBudgets = DEFAULT_MONTHLY_TIER_BUDGETS,
): Promise<ScheduledAgentPass<T>> {
  const ids = allAgents.map((a) => a.politicianId);
  const officeMap = await bulkResolveHighestOffices(db, ids);
  const candidates = await activeCandidateIds(db, ids);

  const tiered: TieredAgent<T>[] = allAgents.map((a) => {
    const office = officeMap.get(a.politicianId) ?? "none";
    const tier: NpcDecisionTier = classifyNpcDecisionTier({
      office,
      isCandidate: candidates.has(a.politicianId),
    });
    return { ...a, tier };
  });

  const agents = selectTieredAgentsForPass(tiered, tickIndex, budgets);
  const diagnostics = diagnoseTierSelection(tiered, agents, tickIndex);
  return { agents, diagnostics };
}

/** Persist scheduling diagnostics on world metadata (admin-facing). */
export function mergeScheduleDiagnosticsIntoMeta(
  metadata: unknown,
  diagnostics: ScheduleDiagnostics,
  tickIndex: number,
): Record<string, unknown> {
  const base =
    metadata && typeof metadata === "object" ? { ...(metadata as Record<string, unknown>) } : {};
  base.npcDecisionSchedule = {
    tickIndex,
    ...diagnostics,
    recordedAt: new Date().toISOString(),
  };
  return base;
}
