import { and, eq, isNull } from "@lorsain/db/drizzle";
import {
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
  officeHolders,
  offices,
  partyMemberships,
  partyNominations,
  politicians,
  worldState,
} from "@lorsain/db/schema";
import {
  applyCampaignEffect,
  generateHiddenBallots,
  countStv,
  normalizeSupport,
  pollFromHidden,
  type CampaignActionType,
  type ElectorateState,
  addRealDaysIso,
  addRealHoursIso,
  standardActionsPerTick,
} from "@lorsain/sim-core";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { getConstituency } from "@lorsain/content/geography";
import { getDb } from "@/lib/db";
import { politicianActionAllowances, campaignActionLog } from "@lorsain/db/schema";

/** Phase 2 MVP election type: single-constituency Assembly STV contest. */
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
    // Local playtest compression — never enabled for ordinary production users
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

  const el = await db
    .insert(elections)
    .values({
      officeId,
      electionType: MVP_ELECTION_TYPE,
      constituencyId: opts.constituencyId,
      scheduledAt: votingCloses,
      status: "filing",
      simSeed: (Date.now() % 1_000_000) ^ opts.constituencyId.charCodeAt(1),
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
    title: opts.title ?? `Assembly STV — ${opts.constituencyId}`,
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
  if (existing[0]) return existing[0];
  const granted = standardActionsPerTick();
  const rows = await db
    .insert(politicianActionAllowances)
    .values({ politicianId, tickIndex: tick, granted, spent: 0 })
    .returning();
  return rows[0]!;
}

export async function spendAction(politicianId: string, cost: number) {
  const allowance = await ensureActionAllowance(politicianId);
  if (allowance.spent + cost > allowance.granted) {
    return { ok: false as const, reason: "no_actions" };
  }
  const db = getDb();
  await db
    .update(politicianActionAllowances)
    .set({ spent: allowance.spent + cost, updatedAt: new Date() })
    .where(eq(politicianActionAllowances.id, allowance.id));
  return { ok: true as const, remaining: allowance.granted - allowance.spent - cost };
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

  // Init hidden support entry
  const elec = await db
    .select()
    .from(electionElectorates)
    .where(eq(electionElectorates.electionId, opts.electionId))
    .limit(1);
  if (elec[0]) {
    const state = elec[0].hiddenState as ElectorateState;
    const support = { ...(state.support ?? {}) };
    support[opts.politicianId] = support[opts.politicianId] ?? 0.08 + Math.random() * 0.05;
    await db
      .update(electionElectorates)
      .set({
        hiddenState: {
          ...state,
          support: normalizeSupport(support),
          seed: state.seed ?? election.simSeed ?? 1,
          salience: state.salience ?? 0.55,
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

  const spent = await spendAction(opts.politicianId, WORLD_CONFIG.actions.defaultActionCost);
  if (!spent.ok) return { ok: false as const, error: "No actions remaining this tick" };

  const prior = await db
    .select()
    .from(campaignActionLog)
    .where(
      and(
        eq(campaignActionLog.electionId, opts.electionId),
        eq(campaignActionLog.politicianId, opts.politicianId),
        eq(campaignActionLog.actionType, opts.action),
      ),
    );

  const ws = await db.select().from(worldState).limit(1);
  try {
    await db.insert(campaignActionLog).values({
      electionId: opts.electionId,
      politicianId: opts.politicianId,
      actionType: opts.action,
      cost: WORLD_CONFIG.actions.defaultActionCost,
      tickIndex: ws[0]?.tickIndex ?? 0,
      idempotencyKey: opts.idempotencyKey,
      payload: {},
    });
  } catch {
    return { ok: false as const, error: "Duplicate action" };
  }

  const elec = await db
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
      prior.length,
    );
    await db
      .update(electionElectorates)
      .set({ hiddenState: next, updatedAt: new Date() })
      .where(eq(electionElectorates.electionId, opts.electionId));
  }

  return { ok: true as const, remainingActions: spent.remaining };
}

export async function resolveElection(electionId: string) {
  const db = getDb();
  const el = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
  const election = el[0];
  if (!election) throw new Error("missing election");
  if (election.resolvedAt) return election;

  const win = await db
    .select()
    .from(electionWindows)
    .where(eq(electionWindows.electionId, electionId))
    .limit(1);
  const windows = win[0];
  if (!windows) throw new Error("missing windows");
  if (Date.now() < windows.votingClosesAt.getTime()) {
    throw new Error("Voting still open");
  }

  const cands = await db
    .select({
      id: candidacies.id,
      politicianId: candidacies.politicianId,
      fullName: politicians.fullName,
    })
    .from(candidacies)
    .innerJoin(politicians, eq(candidacies.politicianId, politicians.id))
    .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)));

  const order = cands.map((c) => c.politicianId);
  const elec = await db
    .select()
    .from(electionElectorates)
    .where(eq(electionElectorates.electionId, electionId))
    .limit(1);
  const state = (elec[0]?.hiddenState ?? {
    support: Object.fromEntries(order.map((id) => [id, 1 / Math.max(1, order.length)])),
    salience: 0.5,
    seed: election.simSeed ?? 1,
  }) as ElectorateState;

  // Ensure all candidates present in support
  const support = { ...state.support };
  for (const id of order) support[id] = support[id] ?? 0.05;
  const normalized = { ...state, support: normalizeSupport(support) };

  const ballots = generateHiddenBallots(normalized, order, 2000);
  const result = countStv({ seats: windows.seats, ballots, candidateOrder: order });

  let place = 1;
  for (const pid of result.elected) {
    await db
      .update(candidacies)
      .set({ finishedPlace: place, votesReceived: Math.round((result.finalTallies[pid] ?? 0) * 10) })
      .where(and(eq(candidacies.electionId, electionId), eq(candidacies.politicianId, pid)));
    place += 1;
  }
  for (const c of cands) {
    if (!result.elected.includes(c.politicianId)) {
      await db
        .update(candidacies)
        .set({
          finishedPlace: place,
          votesReceived: Math.round((result.finalTallies[c.politicianId] ?? 0) * 10),
        })
        .where(eq(candidacies.id, c.id));
      place += 1;
    }
  }

  // Office transition for winners (career continues for losers — no deletion)
  if (election.officeId) {
    for (const pid of result.elected) {
      await db.insert(officeHolders).values({
        politicianId: pid,
        officeId: election.officeId,
        assumedAt: new Date(),
        assumptionReason: "election",
      });
    }
  }

  const poll = pollFromHidden(normalized, order);
  await db
    .update(elections)
    .set({
      status: "resolved",
      resolvedAt: new Date(),
      resultSummary: {
        quota: result.quota,
        elected: result.elected,
        rounds: result.rounds.slice(0, 40),
        // Public poll snapshot only — not raw hidden support
        finalPoll: poll.shares,
        moe: poll.marginOfError,
        seats: windows.seats,
        constituencyId: election.constituencyId,
      },
    })
    .where(eq(elections.id, electionId));

  return (await db.select().from(elections).where(eq(elections.id, electionId)).limit(1))[0]!;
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
