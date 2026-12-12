import { createDb } from "../packages/db/src/index.ts";
import { and, asc, eq, isNull } from "../packages/db/src/drizzle.ts";
import {
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
} from "../packages/db/src/schema/index.ts";
import {
  countStv,
  generateHiddenBallots,
  normalizeSupport,
  pollFromHidden,
  type ElectorateState,
} from "../packages/sim-core/src/index.ts";

const db = createDb(process.env.DATABASE_URL!);
const electionId = process.argv[2] ?? "dd3e2ac2-d9c3-4791-8549-a55094e643b5";

const el = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
const win = await db.select().from(electionWindows).where(eq(electionWindows.electionId, electionId)).limit(1);
const cands = await db
  .select({ politicianId: candidacies.politicianId })
  .from(candidacies)
  .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)))
  .orderBy(asc(candidacies.politicianId));
const order = cands.map((c) => c.politicianId);
const elec = await db.select().from(electionElectorates).where(eq(electionElectorates.electionId, electionId)).limit(1);
const state = (elec[0]?.hiddenState ?? { support: {}, salience: 0.5, seed: 1 }) as ElectorateState;
const support = { ...state.support };
for (const id of order) support[id] = support[id] ?? 0.05;
const normalized = { ...state, support: normalizeSupport(support) };
const ballots = generateHiddenBallots(normalized, order, 2000);
const result = countStv({ seats: win[0]!.seats, ballots, candidateOrder: order });
const poll = pollFromHidden(normalized, order);

console.log({
  seats: win[0]!.seats,
  candidates: order.length,
  elected: result.elected.length,
  quota: result.quota,
  quotaNaN: Number.isNaN(result.quota),
  moe: poll.marginOfError,
  moeNaN: Number.isNaN(poll.marginOfError),
  talliesNaN: Object.entries(result.finalTallies).filter(([, v]) => Number.isNaN(v)),
  votesReceivedSample: order.slice(0, 5).map((pid) => ({
    pid: pid.slice(0, 8),
    raw: result.finalTallies[pid],
    rounded: Math.round((result.finalTallies[pid] ?? 0) * 10),
  })),
});
process.exit(0);
