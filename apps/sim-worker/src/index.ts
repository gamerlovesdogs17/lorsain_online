/**
 * Simulation worker — Phase 2.
 * Processes pending sim_commands idempotently, advances world_state,
 * and resolves elections whose voting windows have closed (offline-safe).
 * Restart-safe: unfinished work remains pending until claimed.
 * Dev: WORKER_INTERVAL_MS / MANUAL_TICK=1 for accelerated/manual progression.
 * Production never enables DEV_FAST_ELECTIONS / accelerated ticks for ordinary users.
 */
import { createDb } from "@lorsain/db";
import {
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
  officeHolders,
  simCommands,
  worldState,
} from "@lorsain/db/schema";
import {
  advanceGameDateByTicks,
  countStv,
  generateHiddenBallots,
  normalizeSupport,
  pollFromHidden,
  type ElectorateState,
} from "@lorsain/sim-core";
import { and, eq, isNull, lt, ne } from "drizzle-orm";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[sim-worker] DATABASE_URL required");
  process.exit(1);
}

if (process.env.NODE_ENV === "production" && process.env.DEV_FAST_ELECTIONS === "true") {
  console.error("[sim-worker] DEV_FAST_ELECTIONS must not be enabled in production");
  process.exit(1);
}

const db = createDb(url);
const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? 5000);
const MANUAL_ONLY = process.env.MANUAL_TICK === "1";

async function advanceWorld() {
  const ws = await db.select().from(worldState).limit(1);
  if (!ws[0]) return null;
  const nextTick = ws[0].tickIndex + 1;
  const nextDate = advanceGameDateByTicks(ws[0].gameDate, 1);
  await db
    .update(worldState)
    .set({
      tickIndex: nextTick,
      gameDate: nextDate,
      lastTickAt: new Date().toISOString(),
    })
    .where(eq(worldState.id, ws[0].id));
  return { tickIndex: nextTick, gameDate: nextDate };
}

/** Resolve elections past voting close — does not require any player online. */
async function processDueElections() {
  const now = new Date();
  const due = await db
    .select({
      electionId: electionWindows.electionId,
      seats: electionWindows.seats,
      votingClosesAt: electionWindows.votingClosesAt,
    })
    .from(electionWindows)
    .innerJoin(elections, eq(electionWindows.electionId, elections.id))
    .where(and(lt(electionWindows.votingClosesAt, now), isNull(elections.resolvedAt), ne(elections.status, "resolved")))
    .limit(10);

  let resolved = 0;
  for (const row of due) {
    try {
      // Optimistic claim
      const claimed = await db
        .update(elections)
        .set({ status: "counting" })
        .where(and(eq(elections.id, row.electionId), isNull(elections.resolvedAt)))
        .returning({ id: elections.id, officeId: elections.officeId, simSeed: elections.simSeed, constituencyId: elections.constituencyId });
      if (!claimed[0]) continue;

      const election = claimed[0];
      const cands = await db
        .select({
          id: candidacies.id,
          politicianId: candidacies.politicianId,
        })
        .from(candidacies)
        .where(and(eq(candidacies.electionId, row.electionId), isNull(candidacies.withdrewAt)));

      const order = cands.map((c) => c.politicianId);
      const elec = await db
        .select()
        .from(electionElectorates)
        .where(eq(electionElectorates.electionId, row.electionId))
        .limit(1);
      const state = (elec[0]?.hiddenState ?? {
        support: Object.fromEntries(order.map((id) => [id, 1 / Math.max(1, order.length)])),
        salience: 0.5,
        seed: election.simSeed ?? 1,
      }) as ElectorateState;

      const support = { ...state.support };
      for (const id of order) support[id] = support[id] ?? 0.05;
      const normalized = { ...state, support: normalizeSupport(support) };
      const ballots = generateHiddenBallots(normalized, order, 2000);
      const result = countStv({ seats: row.seats, ballots, candidateOrder: order });

      let place = 1;
      for (const pid of result.elected) {
        await db
          .update(candidacies)
          .set({ finishedPlace: place, votesReceived: Math.round((result.finalTallies[pid] ?? 0) * 10) })
          .where(and(eq(candidacies.electionId, row.electionId), eq(candidacies.politicianId, pid)));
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
            finalPoll: poll.shares,
            moe: poll.marginOfError,
            seats: row.seats,
            constituencyId: election.constituencyId,
            processedBy: "sim-worker",
          },
        })
        .where(eq(elections.id, row.electionId));
      resolved += 1;
    } catch (err) {
      console.error("[sim-worker] election resolve failed", row.electionId, err);
      await db
        .update(elections)
        .set({ status: "awaiting_count" })
        .where(and(eq(elections.id, row.electionId), isNull(elections.resolvedAt)));
    }
  }
  return resolved;
}

/** Advance derived election status labels without resolving. */
async function refreshElectionStatuses() {
  const open = await db
    .select({
      id: elections.id,
      status: elections.status,
      filingOpensAt: electionWindows.filingOpensAt,
      filingClosesAt: electionWindows.filingClosesAt,
      campaignClosesAt: electionWindows.campaignClosesAt,
      votingClosesAt: electionWindows.votingClosesAt,
    })
    .from(elections)
    .innerJoin(electionWindows, eq(elections.id, electionWindows.electionId))
    .where(isNull(elections.resolvedAt))
    .limit(50);

  const now = Date.now();
  for (const e of open) {
    let next = e.status;
    if (now < e.filingOpensAt.getTime()) next = "upcoming";
    else if (now < e.filingClosesAt.getTime()) next = "filing";
    else if (now < e.campaignClosesAt.getTime()) next = "campaign";
    else if (now < e.votingClosesAt.getTime()) next = "voting";
    else next = "awaiting_count";
    if (next !== e.status && e.status !== "counting") {
      await db.update(elections).set({ status: next }).where(eq(elections.id, e.id));
    }
  }
}

async function processPendingCommands() {
  const pending = await db
    .select()
    .from(simCommands)
    .where(eq(simCommands.status, "pending"))
    .limit(25);

  for (const cmd of pending) {
    try {
      const claimed = await db
        .update(simCommands)
        .set({ status: "processing" })
        .where(and(eq(simCommands.id, cmd.id), eq(simCommands.status, "pending")))
        .returning({ id: simCommands.id });
      if (!claimed[0]) continue;

      if (cmd.type === "manual_tick" || cmd.type === "advance_tick") {
        const advanced = await advanceWorld();
        await db
          .update(simCommands)
          .set({
            status: "done",
            processedAt: new Date(),
            result: { ok: true, type: cmd.type, ...advanced },
          })
          .where(eq(simCommands.id, cmd.id));
        continue;
      }

      if (cmd.type === "resolve_election") {
        // Only resolves elections whose voting window has already closed.
        const count = await processDueElections();
        await db
          .update(simCommands)
          .set({
            status: "done",
            processedAt: new Date(),
            result: { ok: true, type: cmd.type, resolved: count },
          })
          .where(eq(simCommands.id, cmd.id));
        continue;
      }

      await db
        .update(simCommands)
        .set({
          status: "done",
          processedAt: new Date(),
          result: { ok: true, type: cmd.type },
        })
        .where(eq(simCommands.id, cmd.id));
    } catch (err) {
      await db
        .update(simCommands)
        .set({
          status: "failed",
          processedAt: new Date(),
          errorMessage: err instanceof Error ? err.message : String(err),
        })
        .where(eq(simCommands.id, cmd.id));
    }
  }

  return pending.length;
}

async function processTick() {
  const pendingCount = await processPendingCommands();
  await refreshElectionStatuses();
  const electionsResolved = await processDueElections();
  let advanced = null as Awaited<ReturnType<typeof advanceWorld>>;
  if (!MANUAL_ONLY) {
    advanced = await advanceWorld();
  }
  console.log(
    `[sim-worker] commands=${pendingCount} elections=${electionsResolved} tick=${advanced?.tickIndex ?? "manual"} date=${advanced?.gameDate ?? "-"}`,
  );
}

console.log(
  "[sim-worker] starting — interval",
  INTERVAL_MS,
  "ms",
  MANUAL_ONLY ? "(manual ticks only)" : "(auto advance)",
);

if (MANUAL_ONLY) {
  await processPendingCommands();
  await refreshElectionStatuses();
  await processDueElections();
  setInterval(() => {
    processPendingCommands()
      .then(() => refreshElectionStatuses())
      .then(() => processDueElections())
      .catch((err) => console.error("[sim-worker]", err));
  }, INTERVAL_MS);
} else {
  await processTick();
  setInterval(() => {
    processTick().catch((err) => console.error("[sim-worker]", err));
  }, INTERVAL_MS);
}

process.on("SIGINT", () => {
  console.log("[sim-worker] shutdown");
  process.exit(0);
});
