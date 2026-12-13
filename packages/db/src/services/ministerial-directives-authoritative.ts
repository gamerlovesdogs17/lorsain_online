/**
 * Player/NPC-facing ministerial directives — wraps executive issueMinisterialDirective
 * with ownership, pause, AP cost, and agenda-aware signed deltas.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  autonomyAllows,
  directivesForPortfolio,
  MINISTERIAL_DIRECTIVES,
  npcAutonomyFromWorldMeta,
  signedDirectiveDelta,
  standardActionsPerTick,
  type MinisterialDirectiveId,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  accountOwnership,
  cabinetAppointments,
  ministerialPortfolios,
  npcAgentDecisionLog,
  politicianActionAllowances,
  politicians,
  worldState,
} from "../schema";
import { assertNotPausedForCompetitiveAction } from "./pause-action-gate";
import { legislativeIdeologyAxes, resolvePoliticianIdeology } from "./ideology-resolution";
import { readGoverningAgenda } from "./government-agenda-authoritative";
import { issueMinisterialDirective as execIssue } from "./executive-authoritative";

async function spendAp(db: Database, politicianId: string, tick: number, cost: number) {
  const [row] = await db
    .select()
    .from(politicianActionAllowances)
    .where(
      and(
        eq(politicianActionAllowances.politicianId, politicianId),
        eq(politicianActionAllowances.tickIndex, tick),
      ),
    )
    .limit(1);
  if (!row) {
    const granted = standardActionsPerTick();
    if (cost > granted) return { ok: false as const, error: "Insufficient political actions" };
    await db.insert(politicianActionAllowances).values({
      politicianId,
      tickIndex: tick,
      granted,
      spent: cost,
    });
    return { ok: true as const, remaining: granted - cost };
  }
  if (row.spent + cost > row.granted) {
    return { ok: false as const, error: "Insufficient political actions" };
  }
  const [upd] = await db
    .update(politicianActionAllowances)
    .set({ spent: sql`${politicianActionAllowances.spent} + ${cost}` })
    .where(
      and(
        eq(politicianActionAllowances.id, row.id),
        sql`${politicianActionAllowances.spent} + ${cost} <= ${politicianActionAllowances.granted}`,
      ),
    )
    .returning();
  if (!upd) return { ok: false as const, error: "Insufficient political actions" };
  return { ok: true as const, remaining: upd.granted - upd.spent };
}

export async function issueCatalogueMinisterialDirective(
  db: Database,
  opts: {
    politicianId: string;
    accountId: string | null;
    directiveId: MinisterialDirectiveId;
    allowNpc?: boolean;
  },
) {
  const pause = await assertNotPausedForCompetitiveAction(db, "ministerial_directive");
  if (!pause.ok) return { ok: false as const, error: pause.error };

  const [pol] = await db
    .select({ id: politicians.id, isNpc: politicians.isNpc })
    .from(politicians)
    .where(eq(politicians.id, opts.politicianId))
    .limit(1);
  if (!pol) return { ok: false as const, error: "Politician not found" };

  if (!pol.isNpc) {
    if (!opts.accountId) return { ok: false as const, error: "Unauthorized" };
    const [owned] = await db
      .select({ id: accountOwnership.id })
      .from(accountOwnership)
      .where(
        and(
          eq(accountOwnership.accountId, opts.accountId),
          eq(accountOwnership.politicianId, opts.politicianId),
          isNull(accountOwnership.releasedAt),
        ),
      )
      .limit(1);
    if (!owned) return { ok: false as const, error: "You do not control that politician" };
  } else if (!opts.allowNpc) {
    return { ok: false as const, error: "NPC ministers act through simulation only" };
  }

  const [seat] = await db
    .select({
      portfolioId: cabinetAppointments.portfolioId,
      name: ministerialPortfolios.name,
      levers: ministerialPortfolios.levers,
    })
    .from(cabinetAppointments)
    .innerJoin(
      ministerialPortfolios,
      eq(ministerialPortfolios.id, cabinetAppointments.portfolioId),
    )
    .where(
      and(eq(cabinetAppointments.politicianId, opts.politicianId), isNull(cabinetAppointments.vacatedAt)),
    )
    .limit(1);
  if (!seat) return { ok: false as const, error: "Not a sitting minister" };

  const directive = MINISTERIAL_DIRECTIVES.find((d) => d.id === opts.directiveId);
  if (!directive) return { ok: false as const, error: "Unknown directive" };

  const portfolioLevers = (seat.levers ?? []) as string[];
  if (!portfolioLevers.includes(directive.lever)) {
    // Fall back to name-based catalogue eligibility
    const byName = directivesForPortfolio(seat.name ?? seat.portfolioId);
    if (!byName.some((d) => d.id === directive.id)) {
      return { ok: false as const, error: "Directive not available for this portfolio" };
    }
  }

  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) return { ok: false as const, error: "World not initialized" };
  const tick = Number(ws.tickIndex);

  if (pol.isNpc) {
    const autonomy = npcAutonomyFromWorldMeta(ws.metadata);
    if (!autonomyAllows(autonomy, "legislative")) {
      return { ok: false as const, error: "NPC legislative autonomy disabled" };
    }
  }

  const spend = await spendAp(db, opts.politicianId, tick, directive.apCost);
  if (!spend.ok) return { ok: false as const, error: spend.error };

  const ideo = await resolvePoliticianIdeology(db, opts.politicianId);
  const axes = legislativeIdeologyAxes(ideo);
  const agenda = readGoverningAgenda(ws.metadata);
  const agendaWantsRaise =
    agenda?.items.some((i) => {
      if (directive.lever === "welfare_generosity" || directive.lever === "housing_support") {
        return i.domain === "welfare" && i.direction === "raise";
      }
      if (directive.lever === "labor_protection") return i.domain === "labor" && i.direction === "raise";
      if (directive.lever === "climate_ambition") return i.domain === "climate" && i.direction === "raise";
      if (directive.lever === "defense_spending") return i.domain === "defense" && i.direction === "raise";
      return false;
    }) ?? true;
  const axis =
    directive.lever === "climate_ambition"
      ? axes.green
      : directive.lever === "defense_spending"
        ? axes.authority
        : axes.economic;
  const signed = signedDirectiveDelta(directive, axis, agendaWantsRaise);
  // Executive API expects integer |delta| ≤ 3
  const delta = signed >= 0 ? 1 : -1;

  const result = await execIssue(db, {
    actorPoliticianId: opts.politicianId,
    portfolioId: seat.portfolioId,
    lever: directive.lever,
    delta,
    title: directive.label,
    note: directive.description,
  });
  if (!result.ok) return result;

  if (pol.isNpc) {
    await db.insert(npcAgentDecisionLog).values({
      politicianId: opts.politicianId,
      decisionType: "ministerial_directive",
      subjectRef: directive.id,
      choice: delta >= 0 ? "raise" : "lower",
      gameDate: ws.gameDate,
      tickIndex: tick,
    });
  }

  return {
    ok: true as const,
    remainingActions: spend.remaining,
    lever: directive.lever,
    delta,
    publicReason: `${directive.label} issued (${delta >= 0 ? "increase" : "decrease"}).`,
  };
}

export function listDirectivesForPortfolioName(portfolioIdOrName: string) {
  return directivesForPortfolio(portfolioIdOrName);
}
