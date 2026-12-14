/**
 * Shared election window refresh + due resolution for worker and headless.
 * Uses resolveSimulationNow so injected clocks close races correctly.
 */
import { and, eq, isNull, lt, ne } from "drizzle-orm";
import { resolveSimulationNow } from "@lorsain/sim-core";
import type { Database } from "../index";
import { elections, electionWindows, worldState } from "../schema";

export async function refreshElectionStatusesAuthoritative(db: Database): Promise<{
  updated: number;
}> {
  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const nowMs = resolveSimulationNow(ws?.metadata).getTime();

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
    .limit(80);

  let updated = 0;
  for (const e of open) {
    let next = e.status;
    if (nowMs < e.filingOpensAt.getTime()) next = "upcoming";
    else if (nowMs < e.filingClosesAt.getTime()) next = "filing";
    else if (nowMs < e.campaignClosesAt.getTime()) next = "campaign";
    else if (nowMs < e.votingClosesAt.getTime()) next = "voting";
    else next = "awaiting_count";
    if (next !== e.status && e.status !== "counting") {
      await db.update(elections).set({ status: next }).where(eq(elections.id, e.id));
      updated += 1;
    }
  }
  return { updated };
}

export async function processDueElectionsAuthoritative(
  db: Database,
  workerId: string,
): Promise<{ resolved: number; failed: number }> {
  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const now = resolveSimulationNow(ws?.metadata);

  const due = await db
    .select({ electionId: electionWindows.electionId })
    .from(electionWindows)
    .innerJoin(elections, eq(electionWindows.electionId, elections.id))
    .where(
      and(
        lt(electionWindows.votingClosesAt, now),
        isNull(elections.resolvedAt),
        ne(elections.status, "resolved"),
        ne(elections.status, "counting"),
      ),
    )
    .limit(10);

  const { resolveElectionAuthoritative } = await import("./resolve-election");
  let resolved = 0;
  let failed = 0;
  for (const row of due) {
    const result = await resolveElectionAuthoritative(db, row.electionId, workerId);
    if (result.ok && !result.alreadyResolved) resolved += 1;
    else if (!result.ok) failed += 1;
  }
  return { resolved, failed };
}

/** Refresh statuses then resolve any races whose voting window has closed. */
export async function runElectionLifecyclePass(
  db: Database,
  opts?: { workerId?: string },
): Promise<{ updated: number; resolved: number; failed: number }> {
  const refreshed = await refreshElectionStatusesAuthoritative(db);
  const due = await processDueElectionsAuthoritative(
    db,
    opts?.workerId ?? "election-lifecycle",
  );
  return { updated: refreshed.updated, resolved: due.resolved, failed: due.failed };
}
