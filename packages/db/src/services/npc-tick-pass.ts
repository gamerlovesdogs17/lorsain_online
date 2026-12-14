/**
 * Per-processing-tick NPC decision pass — event/immediate + frequent strategic.
 * Monthly career/relationship remain in runMonthlyNpcAgentPass.
 */
import { and, asc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import {
  autonomyAllows,
  campaignActionCost,
  applyCampaignEffect,
  DEFAULT_TICK_PASS_BUDGETS,
  mulberry32,
  npcAutonomyFromWorldMeta,
  resolveSimulationNow,
  type CampaignActionType,
  type ElectorateState,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  assemblySeats,
  bills,
  cabinetAppointments,
  candidacies,
  campaignActionLog,
  electionElectorates,
  elections,
  electionWindows,
  legislativeVotes,
  npcAgentDecisionLog,
  partyMemberships,
  politicianActionAllowances,
  politicians,
  presidentialTerms,
  worldState,
} from "../schema";
import { claimNpcDecisionSlot } from "./npc-decision-claims";
import { refreshGoverningAgenda } from "./government-agenda-authoritative";
import { refreshOppositionAgenda } from "./opposition-agenda-authoritative";
import { politicalCalendarActive } from "./monthly-political-ledger";
import { updateWorldMetadata } from "./world-metadata";

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

async function revalidateNpc(
  db: Database,
  politicianId: string,
): Promise<boolean> {
  const [p] = await db
    .select({ isNpc: politicians.isNpc, activityStatus: politicians.activityStatus })
    .from(politicians)
    .where(eq(politicians.id, politicianId))
    .limit(1);
  return Boolean(p?.isNpc && p.activityStatus === "active");
}

const CAMPAIGN_ACTIONS: CampaignActionType[] = [
  "canvass",
  "rally",
  "advertise",
  "fundraise",
  "issue_position",
  "regional_tour",
];

/**
 * Bounded per-tick NPC activity. Safe for worker + headless.
 */
export async function runProcessingTickNpcPass(
  db: Database,
  opts: { tickIndex: number; gameDate: string },
): Promise<{
  ok: true;
  immediate: number;
  campaign: number;
  government: number;
  opposition: number;
  ministerial: number;
  skipped?: string;
}> {
  const [ws] = await db.select().from(worldState).limit(1);
  if (!ws) {
    return {
      ok: true,
      immediate: 0,
      campaign: 0,
      government: 0,
      opposition: 0,
      ministerial: 0,
      skipped: "no_world",
    };
  }
  if (!politicalCalendarActive(ws.metadata)) {
    return {
      ok: true,
      immediate: 0,
      campaign: 0,
      government: 0,
      opposition: 0,
      ministerial: 0,
      skipped: "calendar_inactive",
    };
  }

  const autonomy = npcAutonomyFromWorldMeta(ws.metadata);
  const budgets = DEFAULT_TICK_PASS_BUDGETS;
  const now = resolveSimulationNow(ws.metadata);
  const tick = opts.tickIndex;

  let immediate = 0;
  let campaign = 0;
  let government = 0;
  let opposition = 0;
  let ministerial = 0;

  // --- Government + opposition agenda refresh ---
  if (autonomyAllows(autonomy, "legislative") || autonomyAllows(autonomy, "career")) {
    const g = await refreshGoverningAgenda(db, { tickIndex: tick });
    if (g.agenda) government += 1;
    const o = await refreshOppositionAgenda(db, { tickIndex: tick });
    if (o.agenda) government += 1;
  }

  // --- Immediate: presidential NPC review of awaiting bills ---
  if (autonomyAllows(autonomy, "legislative")) {
    const [term] = await db
      .select({ politicianId: presidentialTerms.politicianId })
      .from(presidentialTerms)
      .where(isNull(presidentialTerms.endedAt))
      .limit(1);
    if (term?.politicianId && (await revalidateNpc(db, term.politicianId))) {
      const claim = await claimNpcDecisionSlot(db, {
        politicianId: term.politicianId,
        kind: "immediate",
        tick,
        autonomyAllowed: true,
        intervalTicks: 1,
      });
      if (claim.run) {
        const awaiting = await db
          .select({ id: bills.id })
          .from(bills)
          .where(eq(bills.status, "passed_assembly"))
          .limit(3);
        if (awaiting[0]) {
          const { npcPresidentialDecision } = await import("./legislature-authoritative");
          for (const b of awaiting) {
            if (immediate >= budgets.immediate) break;
            if (!(await revalidateNpc(db, term.politicianId))) break;
            await npcPresidentialDecision(db, b.id);
            await db.insert(npcAgentDecisionLog).values({
              politicianId: term.politicianId,
              decisionType: "tick_presidential_review",
              subjectRef: b.id,
              choice: "reviewed",
              gameDate: opts.gameDate,
              tickIndex: tick,
            });
            immediate += 1;
          }
        }
      }
    }
  }

  // --- Immediate: approaching filing deadlines → nudge career filers ---
  if (autonomyAllows(autonomy, "campaign")) {
    const soon = new Date(now.getTime() + 72 * 3600 * 1000);
    const closing = await db
      .select({
        electionId: electionWindows.electionId,
        electionType: elections.electionType,
        constituencyId: elections.constituencyId,
      })
      .from(electionWindows)
      .innerJoin(elections, eq(elections.id, electionWindows.electionId))
      .where(
        and(
          isNull(elections.resolvedAt),
          lte(electionWindows.filingOpensAt, now),
          gt(electionWindows.filingClosesAt, now),
          lte(electionWindows.filingClosesAt, soon),
        ),
      )
      .limit(20);
    if (closing.length) {
      const { attemptNpcCareerFilings } = await import("./npc-agents-authoritative");
      const filed = await attemptNpcCareerFilings(db, {
        tick,
        gameDate: opts.gameDate,
        cap: Math.min(8, budgets.immediate),
      });
      immediate += filed.filed;
    }
  }

  // --- Campaign: active NPC candidates ---
  if (autonomyAllows(autonomy, "campaign")) {
    const openCampaign = await db
      .select({
        electionId: elections.id,
        politicianId: candidacies.politicianId,
      })
      .from(candidacies)
      .innerJoin(elections, eq(candidacies.electionId, elections.id))
      .innerJoin(electionWindows, eq(electionWindows.electionId, elections.id))
      .innerJoin(politicians, eq(politicians.id, candidacies.politicianId))
      .where(
        and(
          isNull(candidacies.withdrewAt),
          isNull(elections.resolvedAt),
          eq(politicians.isNpc, true),
          eq(politicians.activityStatus, "active"),
          lte(electionWindows.campaignOpensAt, now),
          gt(electionWindows.campaignClosesAt, now),
        ),
      )
      .orderBy(asc(candidacies.politicianId))
      .limit(40);

    for (const row of openCampaign) {
      if (campaign >= budgets.campaign) break;
      if (!(await revalidateNpc(db, row.politicianId))) continue;
      const claim = await claimNpcDecisionSlot(db, {
        politicianId: row.politicianId,
        kind: "campaign",
        tick,
        autonomyAllowed: true,
      });
      if (!claim.run) continue;

      const rnd = mulberry32((hashId(row.politicianId) ^ tick * 97) >>> 0);
      const action = CAMPAIGN_ACTIONS[Math.floor(rnd() * CAMPAIGN_ACTIONS.length)]!;
      const cost = campaignActionCost(action);

      const [allowance] = await db
        .select()
        .from(politicianActionAllowances)
        .where(
          and(
            eq(politicianActionAllowances.politicianId, row.politicianId),
            eq(politicianActionAllowances.tickIndex, tick),
          ),
        )
        .limit(1);
      if (!allowance) {
        await db.insert(politicianActionAllowances).values({
          politicianId: row.politicianId,
          tickIndex: tick,
          granted: 5,
          spent: 0,
        }).onConflictDoNothing();
      }
      const [spent] = await db
        .update(politicianActionAllowances)
        .set({
          spent: sql`${politicianActionAllowances.spent} + ${cost}`,
        })
        .where(
          and(
            eq(politicianActionAllowances.politicianId, row.politicianId),
            eq(politicianActionAllowances.tickIndex, tick),
            sql`${politicianActionAllowances.spent} + ${cost} <= ${politicianActionAllowances.granted}`,
          ),
        )
        .returning({ id: politicianActionAllowances.id });
      if (!spent) continue;

      const priorSame = await db
        .select({ id: campaignActionLog.id })
        .from(campaignActionLog)
        .where(
          and(
            eq(campaignActionLog.electionId, row.electionId),
            eq(campaignActionLog.politicianId, row.politicianId),
            eq(campaignActionLog.actionType, action),
          ),
        );

      const {
        applyCampaignResourceYield,
        campaignResourceIntensityBonus,
        DEFAULT_CAMPAIGN_RESOURCES,
        standingRecognitionScore,
      } = await import("@lorsain/sim-core");
      const { campaignResources, politicianPoliticalStanding } = await import("../schema");
      const [resRow] = await db
        .select()
        .from(campaignResources)
        .where(
          and(
            eq(campaignResources.electionId, row.electionId),
            eq(campaignResources.politicianId, row.politicianId),
          ),
        )
        .limit(1);
      let resources = resRow
        ? { funds: Number(resRow.funds), volunteers: Number(resRow.volunteers) }
        : { ...DEFAULT_CAMPAIGN_RESOURCES };
      const spentRes = campaignResourceIntensityBonus(action, resources);
      const [standingRow] = await db
        .select()
        .from(politicianPoliticalStanding)
        .where(eq(politicianPoliticalStanding.politicianId, row.politicianId))
        .limit(1);
      const recognition = standingRow
        ? standingRecognitionScore({
            publicRecognition: Number(standingRow.publicRecognition),
            constituencyFamiliarity: Number(standingRow.constituencyFamiliarity),
            partyInfluence: Number(standingRow.partyInfluence),
          })
        : 0.2;
      resources = applyCampaignResourceYield(spentRes.next, action, {
        recognition,
        partyInfluence: standingRow ? Number(standingRow.partyInfluence) : 0.15,
      });
      await db
        .insert(campaignResources)
        .values({
          electionId: row.electionId,
          politicianId: row.politicianId,
          funds: String(resources.funds),
          volunteers: String(resources.volunteers),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [campaignResources.electionId, campaignResources.politicianId],
          set: {
            funds: String(resources.funds),
            volunteers: String(resources.volunteers),
            updatedAt: new Date(),
          },
        });

      const [elec] = await db
        .select()
        .from(electionElectorates)
        .where(eq(electionElectorates.electionId, row.electionId))
        .limit(1);
      if (elec) {
        const state = elec.hiddenState as ElectorateState;
        const next = applyCampaignEffect(
          {
            support: state.support ?? {},
            salience: state.salience ?? 0.55,
            seed: state.seed ?? 1,
          },
          row.politicianId,
          action,
          priorSame.length,
          spentRes.intensityMul,
        );
        await db
          .update(electionElectorates)
          .set({ hiddenState: next })
          .where(eq(electionElectorates.electionId, row.electionId));
      }
      await db.insert(campaignActionLog).values({
        electionId: row.electionId,
        politicianId: row.politicianId,
        actionType: action,
        cost,
        tickIndex: tick,
        idempotencyKey: `npc-tick:${row.politicianId}:${row.electionId}:${tick}:${action}`,
        payload: {
          via: "tick_pass",
          resources,
          resourceMul: spentRes.intensityMul,
          spentFunds: spentRes.spentFunds,
        },
      });
      await db.insert(npcAgentDecisionLog).values({
        politicianId: row.politicianId,
        decisionType: "tick_campaign",
        subjectRef: row.electionId,
        choice: action,
        gameDate: opts.gameDate,
        tickIndex: tick,
      });
      campaign += 1;
    }
  }

  // --- Opposition: counter-agenda bill sponsorship (not blind anti-government) ---
  if (autonomyAllows(autonomy, "legislative")) {
    const meta =
      ws.metadata && typeof ws.metadata === "object"
        ? (ws.metadata as Record<string, unknown>)
        : {};
    const oppositionPartyId =
      typeof meta.oppositionPartyId === "string" ? meta.oppositionPartyId : null;
    if (oppositionPartyId) {
      const oppMps = await db
        .select({ politicianId: politicians.id })
        .from(politicians)
        .innerJoin(
          partyMemberships,
          and(
            eq(partyMemberships.politicianId, politicians.id),
            eq(partyMemberships.partyId, oppositionPartyId),
            isNull(partyMemberships.leftAt),
          ),
        )
        .innerJoin(
          assemblySeats,
          and(
            eq(assemblySeats.politicianId, politicians.id),
            isNull(assemblySeats.vacatedAt),
          ),
        )
        .where(and(eq(politicians.isNpc, true), eq(politicians.activityStatus, "active")))
        .orderBy(asc(politicians.id))
        .limit(24);

      const { npcIntroducePriorityBill } = await import("./executive-authoritative");
      for (const mp of oppMps) {
        if (opposition >= budgets.opposition) break;
        if (!(await revalidateNpc(db, mp.politicianId))) continue;
        const claim = await claimNpcDecisionSlot(db, {
          politicianId: mp.politicianId,
          kind: "opposition",
          tick,
          autonomyAllowed: true,
        });
        if (!claim.run) continue;
        const intro = await npcIntroducePriorityBill(db, {
          politicianId: mp.politicianId,
          agendaSource: "opposition",
        });
        const billId =
          intro.ok && "bill" in intro && intro.bill && typeof intro.bill === "object"
            ? String((intro.bill as { id?: string }).id ?? "ok")
            : "skip";
        await db.insert(npcAgentDecisionLog).values({
          politicianId: mp.politicianId,
          decisionType: "tick_opposition_legislation",
          subjectRef: billId,
          choice: intro.ok ? "introduce" : "no_proposal",
          gameDate: opts.gameDate,
          tickIndex: tick,
        });
        if (intro.ok) opposition += 1;
      }
    }
  }

  // --- Ministerial: NPC ministers log portfolio attention (directives expanded separately) ---
  if (autonomyAllows(autonomy, "legislative")) {
    const ministers = await db
      .select({
        politicianId: cabinetAppointments.politicianId,
        portfolioId: cabinetAppointments.portfolioId,
      })
      .from(cabinetAppointments)
      .innerJoin(politicians, eq(politicians.id, cabinetAppointments.politicianId))
      .where(
        and(
          isNull(cabinetAppointments.vacatedAt),
          eq(politicians.isNpc, true),
          eq(politicians.activityStatus, "active"),
        ),
      )
      .limit(20);
    for (const m of ministers) {
      if (ministerial >= budgets.ministerial) break;
      if (!(await revalidateNpc(db, m.politicianId))) continue;
      const claim = await claimNpcDecisionSlot(db, {
        politicianId: m.politicianId,
        kind: "ministerial",
        tick,
        autonomyAllowed: true,
      });
      if (!claim.run) continue;
      const { issueCatalogueMinisterialDirective, listDirectivesForPortfolioName } = await import(
        "./ministerial-directives-authoritative"
      );
      const options = listDirectivesForPortfolioName(m.portfolioId);
      if (options[0]) {
        const issued = await issueCatalogueMinisterialDirective(db, {
          politicianId: m.politicianId,
          accountId: null,
          directiveId: options[0].id,
          allowNpc: true,
        });
        if (issued.ok) {
          ministerial += 1;
          continue;
        }
      }
      await db.insert(npcAgentDecisionLog).values({
        politicianId: m.politicianId,
        decisionType: "tick_ministerial_attention",
        subjectRef: m.portfolioId,
        choice: "review_portfolio",
        gameDate: opts.gameDate,
        tickIndex: tick,
      });
      ministerial += 1;
    }
  }

  // Open legislative votes — ensure NPC ballots applied when due soon
  if (autonomyAllows(autonomy, "legislative")) {
    const openVotes = await db
      .select({ id: legislativeVotes.id })
      .from(legislativeVotes)
      .where(and(eq(legislativeVotes.status, "open"), lte(legislativeVotes.closesAt, new Date(now.getTime() + 48 * 3600 * 1000))))
      .limit(5);
    if (openVotes.length) {
      const { applyNpcBallots } = await import("./legislature-authoritative");
      for (const v of openVotes) {
        await applyNpcBallots(db, v.id);
        immediate += 1;
        if (immediate >= budgets.immediate + 5) break;
      }
    }
  }

  // Interest-group autonomous endorsements (bounded)
  let interestGroups = 0;
  if (autonomyAllows(autonomy, "relationships") || autonomyAllows(autonomy, "career")) {
    try {
      const { runInterestGroupTickPass } = await import(
        "./interest-group-runtime-authoritative"
      );
      const ig = await runInterestGroupTickPass(db, { limit: 6 });
      interestGroups = ig.endorsed;
    } catch {
      /* schema may lag in isolated DBs */
    }
  }

  let caucus = 0;
  if (autonomyAllows(autonomy, "career") || autonomyAllows(autonomy, "legislative")) {
    try {
      const { runNpcCaucusTickPass } = await import("./caucus-activity-authoritative");
      const c = await runNpcCaucusTickPass(db, { limit: 3 });
      caucus = c.recommendations;
    } catch {
      /* non-fatal */
    }
  }

  await updateWorldMetadata(db, (meta) => ({
    ...meta,
    npcTickSchedule: {
      tickIndex: tick,
      gameDate: opts.gameDate,
      immediate,
      campaign,
      government,
      opposition,
      ministerial,
      interestGroups,
      caucus,
      recordedAt: new Date().toISOString(),
    },
  }));

  return { ok: true, immediate, campaign, government, opposition, ministerial };
}
