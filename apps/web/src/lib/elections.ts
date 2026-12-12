import { and, desc, eq, isNull } from "@lorsain/db/drizzle";
import {
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
  offices,
  partyMemberships,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import {
  baselineSupportForCandidates,
  applyCampaignEffect,
  normalizeSupport,
  pollFromHidden,
  supportFromVoterBlocs,
  type CampaignActionType,
  type ElectorateState,
  addRealDaysIso,
  addRealHoursIso,
  standardActionsPerTick,
} from "@lorsain/sim-core";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getConstituency } from "@lorsain/content/geography";
import { getDb } from "@/lib/db";
import { politicianActionAllowances, campaignActionLog, parties } from "@lorsain/db/schema";
import { sql } from "@lorsain/db/drizzle";
import { resolveAllowanceWhilePaused } from "@/lib/action-allowance-pause";
import { inArray } from "@lorsain/db/drizzle";

/** Single-constituency Assembly STV contest (by-election). */
export const MVP_ELECTION_TYPE = "assembly_stv_constituency";

export async function createConstituencyElection(opts: {
  constituencyId: string;
  title?: string;
  now?: Date;
}) {
  const c = getConstituency(opts.constituencyId);
  if (!c) throw new Error("Unknown constituency");
  const now = opts.now ?? new Date();
  const fast = process.env.DEV_FAST_ELECTIONS === "true" && process.env.NODE_ENV !== "production";
  const filingOpens = now;
  let filingCloses: Date;
  let campaignOpens: Date;
  let campaignCloses: Date;
  let votingOpens: Date;
  let votingCloses: Date;
  if (fast) {
    // Local playtest compression  -  never enabled for ordinary production users
    filingCloses = new Date(now.getTime() + 60_000);
    campaignOpens = filingCloses;
    campaignCloses = new Date(campaignOpens.getTime() + 120_000);
    votingOpens = campaignCloses;
    votingCloses = new Date(votingOpens.getTime() + 60_000);
  } else {
    const filingDays = WORLD_CONFIG.institutions.filingWindowRealDays;
    const campaignDays = WORLD_CONFIG.institutions.campaignWindowRealDays;
    const voteHours = WORLD_CONFIG.institutions.openVoteWindowRealHours;
    filingCloses = new Date(addRealDaysIso(now, filingDays));
    campaignOpens = filingCloses;
    campaignCloses = new Date(addRealDaysIso(campaignOpens, campaignDays));
    votingOpens = campaignCloses;
    votingCloses = new Date(addRealHoursIso(votingOpens, voteHours));
  }

  const db = getDb();
  const officeRows = await db
    .select()
    .from(offices)
    .where(eq(offices.officeType, "assembly_member"))
    .limit(1);
  let officeId = officeRows[0]?.id;
  if (!officeId) {
    const created = await db
      .insert(offices)
      .values({
        name: "Member of the National Assembly",
        officeType: "assembly_member",
        jurisdiction: "national",
        isElected: true,
        termLengthMonths: 48,
      })
      .returning({ id: offices.id });
    officeId = created[0]!.id;
  }

  // Deterministic seed from world tick + constituency (DEF-006)  -  not Date.now()
  const wsSeed = await db.select().from(worldState).limit(1);
  const worldTick = wsSeed[0]?.tickIndex ?? 0;
  let h = 2166136261 ^ worldTick;
  for (let i = 0; i < opts.constituencyId.length; i++) {
    h ^= opts.constituencyId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const simSeed = (h >>> 0) % 1_000_000_000;

  const el = await db
    .insert(elections)
    .values({
      officeId,
      electionType: MVP_ELECTION_TYPE,
      constituencyId: opts.constituencyId,
      scheduledAt: votingCloses,
      status: "filing",
      simSeed,
    })
    .returning();

  const election = el[0]!;
  await db.insert(electionWindows).values({
    electionId: election.id,
    filingOpensAt: filingOpens,
    filingClosesAt: filingCloses,
    campaignOpensAt: campaignOpens,
    campaignClosesAt: campaignCloses,
    votingOpensAt: votingOpens,
    votingClosesAt: votingCloses,
    title: opts.title ?? `Assembly STV  -  ${opts.constituencyId}`,
    seats: c.seats,
  });

  await db.insert(electionElectorates).values({
    electionId: election.id,
    constituencyId: opts.constituencyId,
    hiddenState: {
      support: {},
      salience: 0.55,
      seed: election.simSeed ?? 1,
    },
  });

  return election;
}

export function deriveStatus(windows: typeof electionWindows.$inferSelect, now = new Date()): string {
  const t = now.getTime();
  if (t < windows.filingOpensAt.getTime()) return "upcoming";
  if (t < windows.filingClosesAt.getTime()) return "filing";
  if (t < windows.campaignClosesAt.getTime()) return "campaign";
  if (t < windows.votingClosesAt.getTime()) return "voting";
  return "awaiting_count";
}

export async function ensureActionAllowance(politicianId: string) {
  const db = getDb();
  const ws = await db.select().from(worldState).limit(1);
  const tick = ws[0]?.tickIndex ?? 0;
  const meta =
    ws[0]?.metadata && typeof ws[0].metadata === "object"
      ? (ws[0].metadata as { paused?: boolean })
      : {};
  const paused = meta.paused === true;

  const existing = await db
    .select()
    .from(politicianActionAllowances)
    .where(
      and(
        eq(politicianActionAllowances.politicianId, politicianId),
        eq(politicianActionAllowances.tickIndex, tick),
      ),
    )
    .limit(1);

  let latestPrior = null as (typeof existing)[0] | null;
  if (!existing[0] && paused) {
    const prior = await db
      .select()
      .from(politicianActionAllowances)
      .where(eq(politicianActionAllowances.politicianId, politicianId))
      .orderBy(desc(politicianActionAllowances.tickIndex))
      .limit(1);
    latestPrior = prior[0] ?? null;
  }

  const decision = resolveAllowanceWhilePaused({
    paused,
    currentTick: tick,
    currentTickRow: existing[0]
      ? { tickIndex: existing[0].tickIndex, granted: existing[0].granted, spent: existing[0].spent }
      : null,
    latestPriorRow: latestPrior
      ? { tickIndex: latestPrior.tickIndex, granted: latestPrior.granted, spent: latestPrior.spent }
      : null,
  });
  if (decision.action === "use") {
    return existing[0] ?? latestPrior!;
  }

  const granted = standardActionsPerTick();
  const rows = await db
    .insert(politicianActionAllowances)
    .values({ politicianId, tickIndex: tick, granted, spent: 0 })
    .returning();
  return rows[0]!;
}

export async function spendAction(politicianId: string, cost: number) {
  const allowance = await ensureActionAllowance(politicianId);
  const db = getDb();
  // Atomic conditional spend  -  prevents concurrent overspend (DEF-007 family)
  const updated = await db
    .update(politicianActionAllowances)
    .set({
      spent: sql`${politicianActionAllowances.spent} + ${cost}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(politicianActionAllowances.id, allowance.id),
        sql`${politicianActionAllowances.spent} + ${cost} <= ${politicianActionAllowances.granted}`,
      ),
    )
    .returning({ spent: politicianActionAllowances.spent, granted: politicianActionAllowances.granted });
  if (!updated[0]) {
    return { ok: false as const, reason: "no_actions" };
  }
  return { ok: true as const, remaining: updated[0].granted - updated[0].spent };
}

export async function fileCandidacy(opts: {
  electionId: string;
  politicianId: string;
  accountId: string;
}) {
  const db = getDb();
  const el = await db.select().from(elections).where(eq(elections.id, opts.electionId)).limit(1);
  const election = el[0];
  if (!election) throw new Error("Election not found");
  const win = await db
    .select()
    .from(electionWindows)
    .where(eq(electionWindows.electionId, opts.electionId))
    .limit(1);
  if (!win[0] || deriveStatus(win[0]) !== "filing") {
    throw new Error("Filing window closed");
  }

  const mem = await db
    .select()
    .from(partyMemberships)
    .where(and(eq(partyMemberships.politicianId, opts.politicianId), isNull(partyMemberships.leftAt)))
    .limit(1);

  const existing = await db
    .select()
    .from(candidacies)
    .where(
      and(
        eq(candidacies.electionId, opts.electionId),
        eq(candidacies.politicianId, opts.politicianId),
        isNull(candidacies.withdrewAt),
      ),
    )
    .limit(1);
  if (existing[0]) return existing[0];

  const cand = await db
    .insert(candidacies)
    .values({
      electionId: opts.electionId,
      politicianId: opts.politicianId,
      partyId: mem[0]?.partyId ?? null,
    })
    .returning();

  // Rebuild baselines from the full field  -  filing order invariant (DEF-005)
  const field = await db
    .select({ politicianId: candidacies.politicianId })
    .from(candidacies)
    .where(and(eq(candidacies.electionId, opts.electionId), isNull(candidacies.withdrewAt)));
  const elec = await db
    .select()
    .from(electionElectorates)
    .where(eq(electionElectorates.electionId, opts.electionId))
    .limit(1);
  if (elec[0]) {
    const state = elec[0].hiddenState as ElectorateState;
    const seed = state.seed ?? election.simSeed ?? 1;
    const constituencyId = elec[0].constituencyId ?? election.constituencyId ?? null;
    let support = baselineSupportForCandidates(
      field.map((c) => c.politicianId),
      seed,
    );
    if (constituencyId) {
      const fieldRows = await db
        .select({
          politicianId: candidacies.politicianId,
          partyId: candidacies.partyId,
        })
        .from(candidacies)
        .where(and(eq(candidacies.electionId, opts.electionId), isNull(candidacies.withdrewAt)));
      const partyIds = fieldRows.map((r) => r.partyId).filter((id): id is string => Boolean(id));
      const partyRows =
        partyIds.length > 0
          ? await db.select().from(parties).where(inArray(parties.id, partyIds))
          : [];
      const canonByUuid = Object.fromEntries(partyRows.map((p) => [p.id, p.canonId]));
      const blocSupport = supportFromVoterBlocs({
        constituencyId,
        seed,
        candidates: fieldRows.map((r) => ({
          id: r.politicianId,
          partyId: r.partyId ? (canonByUuid[r.partyId] as string | null) : null,
        })),
      });
      if (blocSupport) support = blocSupport;
    }
    await db
      .update(electionElectorates)
      .set({
        hiddenState: {
          ...state,
          support,
          seed,
          salience: state.salience ?? 0.55,
          model: constituencyId ? "voter_blocs" : "flat",
        },
        updatedAt: new Date(),
      })
      .where(eq(electionElectorates.electionId, opts.electionId));
  }

  return cand[0]!;
}

export async function runCampaignAction(opts: {
  electionId: string;
  politicianId: string;
  action: CampaignActionType;
  idempotencyKey: string;
}) {
  const db = getDb();

  // Fast idempotent short-circuit before any mutation
  const priorKey = await db
    .select({ id: campaignActionLog.id })
    .from(campaignActionLog)
    .where(eq(campaignActionLog.idempotencyKey, opts.idempotencyKey))
    .limit(1);
  if (priorKey[0]) {
    return { ok: true as const, remainingActions: undefined, duplicate: true as const };
  }

  const win = await db
    .select()
    .from(electionWindows)
    .where(eq(electionWindows.electionId, opts.electionId))
    .limit(1);
  if (!win[0] || deriveStatus(win[0]) !== "campaign") {
    return { ok: false as const, error: "Not in campaign window" };
  }

  const cand = await db
    .select()
    .from(candidacies)
    .where(
      and(
        eq(candidacies.electionId, opts.electionId),
        eq(candidacies.politicianId, opts.politicianId),
        isNull(candidacies.withdrewAt),
      ),
    )
    .limit(1);
  if (!cand[0]) return { ok: false as const, error: "Not a candidate" };

  const priorSameType = await db
    .select()
    .from(campaignActionLog)
    .where(
      and(
        eq(campaignActionLog.electionId, opts.electionId),
        eq(campaignActionLog.politicianId, opts.politicianId),
        eq(campaignActionLog.actionType, opts.action),
      ),
    );

  const cost = WORLD_CONFIG.actions.defaultActionCost;

  try {
    const remaining = await db.transaction(async (tx) => {
      const ws = await tx.select().from(worldState).limit(1);
      const tick = ws[0]?.tickIndex ?? 0;

      // DEF-004: claim idempotency key first inside the transaction
      try {
        await tx.insert(campaignActionLog).values({
          electionId: opts.electionId,
          politicianId: opts.politicianId,
          actionType: opts.action,
          cost,
          tickIndex: tick,
          idempotencyKey: opts.idempotencyKey,
          payload: {},
        });
      } catch {
        return { duplicate: true as const, remaining: undefined as number | undefined };
      }

      await ensureActionAllowance(opts.politicianId);
      const allowance = await tx
        .select()
        .from(politicianActionAllowances)
        .where(
          and(
            eq(politicianActionAllowances.politicianId, opts.politicianId),
            eq(politicianActionAllowances.tickIndex, tick),
          ),
        )
        .limit(1);
      if (!allowance[0]) throw new Error("missing allowance");

      const spentRows = await tx
        .update(politicianActionAllowances)
        .set({
          spent: sql`${politicianActionAllowances.spent} + ${cost}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(politicianActionAllowances.id, allowance[0].id),
            sql`${politicianActionAllowances.spent} + ${cost} <= ${politicianActionAllowances.granted}`,
          ),
        )
        .returning({
          spent: politicianActionAllowances.spent,
          granted: politicianActionAllowances.granted,
        });
      if (!spentRows[0]) {
        throw new Error("no_actions");
      }

      const elec = await tx
        .select()
        .from(electionElectorates)
        .where(eq(electionElectorates.electionId, opts.electionId))
        .limit(1);
      if (elec[0]) {
        const state = elec[0].hiddenState as ElectorateState;
        const next = applyCampaignEffect(
          {
            support: state.support ?? {},
            salience: state.salience ?? 0.55,
            seed: state.seed ?? 1,
          },
          opts.politicianId,
          opts.action,
          priorSameType.length,
        );
        await tx
          .update(electionElectorates)
          .set({ hiddenState: next, updatedAt: new Date() })
          .where(eq(electionElectorates.electionId, opts.electionId));
      }

      return {
        duplicate: false as const,
        remaining: spentRows[0].granted - spentRows[0].spent,
      };
    });

    if (remaining.duplicate) {
      return { ok: true as const, remainingActions: remaining.remaining, duplicate: true as const };
    }
    return { ok: true as const, remainingActions: remaining.remaining };
  } catch (err) {
    if (err instanceof Error && err.message === "no_actions") {
      return { ok: false as const, error: "No actions remaining this tick" };
    }
    // Unique violation on idempotency key under race
    return { ok: true as const, remainingActions: undefined, duplicate: true as const };
  }
}

/**
 * @deprecated HTTP/admin resolve is disabled. Counting is worker-owned only.
 * Kept as a hard-fail stub so callers cannot invent results via the web process.
 */
export async function resolveElection(_electionId: string): Promise<never> {
  throw new Error(
    "Election resolution is worker-owned; admin/web HTTP resolve is forbidden",
  );
}

export async function publicPoll(electionId: string) {
  const db = getDb();
  const cands = await db
    .select({ politicianId: candidacies.politicianId, fullName: politicians.fullName })
    .from(candidacies)
    .innerJoin(politicians, eq(candidacies.politicianId, politicians.id))
    .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)));
  const elec = await db
    .select()
    .from(electionElectorates)
    .where(eq(electionElectorates.electionId, electionId))
    .limit(1);
  const order = cands.map((c) => c.politicianId);
  const state = (elec[0]?.hiddenState ?? { support: {}, salience: 0.5, seed: 1 }) as ElectorateState;
  const poll = pollFromHidden(
    {
      support: normalizeSupport(
        Object.fromEntries(order.map((id) => [id, state.support?.[id] ?? 0.05])),
      ),
      salience: state.salience ?? 0.5,
      seed: state.seed ?? 1,
    },
    order,
  );
  return {
    marginOfError: poll.marginOfError,
    candidates: cands.map((c) => ({
      politicianId: c.politicianId,
      fullName: c.fullName,
      share: poll.shares[c.politicianId] ?? 0,
    })),
  };
}
