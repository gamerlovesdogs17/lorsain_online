/**
 * Authoritative election resolution — claim/finalize protocol.
 *
 * 1. Exclusive lease claim (status → counting + lease timestamp)
 * 2. Pure computation outside the institutional write txn
 * 3. Single transaction applies candidacies + seats + offices + party totals + resolved status
 * 4. On failure before finalize: release claim (awaiting_count) — no partial institutional writes
 * 5. Stale counting leases can be reclaimed by another worker
 */
import { and, asc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Database } from "../index";
import {
  assemblySeatHistory,
  assemblySeats,
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
  officeHolders,
  parties,
  politicians,
  worldState,
  auditLog,
} from "../schema";
import {
  countStv,
  countRcv,
  generateHiddenBallots,
  normalizeSupport,
  pollFromHidden,
  type ElectorateState,
} from "@lorsain/sim-core";
import { recordPresidentialElectionOutcome } from "./executive-authoritative";

export type ResolveElectionResult =
  | { ok: true; electionId: string; elected: string[]; alreadyResolved?: boolean }
  | { ok: false; error: string };

export type ResolveElectionOptions = {
  /** Test hook: throw after claim, before institutional writes. */
  injectFailureAfterClaim?: boolean;
  /** Test hook: throw inside finalization transaction after N writes (1-based). */
  injectFailureAfterWrite?: number;
  leaseMs?: number;
};

const DEFAULT_LEASE_MS = 5 * 60_000;

async function releaseClaim(db: Database, electionId: string) {
  await db
    .update(elections)
    .set({
      status: "awaiting_count",
      countingClaimedAt: null,
      countingClaimedBy: null,
      countingLeaseUntil: null,
    })
    .where(and(eq(elections.id, electionId), isNull(elections.resolvedAt)));
}

/**
 * Atomically claim + resolve an election whose voting window has closed.
 */
/** Claim identities that must never count elections (HTTP/admin abuse surface). */
const FORBIDDEN_RESOLVERS = new Set(["web-admin", "http-admin", "admin-http", "admin-override"]);

/** True when a caller identity is banned from resolving elections (admin HTTP abuse). */
export function isForbiddenElectionResolver(processedBy: string): boolean {
  return FORBIDDEN_RESOLVERS.has(processedBy) || processedBy.startsWith("http-admin:");
}

export async function resolveElectionAuthoritative(
  db: Database,
  electionId: string,
  processedBy: string,
  opts: ResolveElectionOptions = {},
): Promise<ResolveElectionResult> {
  if (isForbiddenElectionResolver(processedBy)) {
    return {
      ok: false,
      error: "Forbidden resolver — election counting is worker-owned; admin cannot invent results",
    };
  }

  const leaseMs = opts.leaseMs ?? DEFAULT_LEASE_MS;
  const [wsClock] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const { resolveSimulationNow } = await import("@lorsain/sim-core");
  const now = resolveSimulationNow(wsClock?.metadata);

  const el = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
  const election = el[0];
  if (!election) return { ok: false, error: "missing election" };
  if (election.resolvedAt || election.status === "resolved") {
    return { ok: true, electionId, elected: [], alreadyResolved: true };
  }

  const win = await db
    .select()
    .from(electionWindows)
    .where(eq(electionWindows.electionId, electionId))
    .limit(1);
  const windows = win[0];
  if (!windows) return { ok: false, error: "missing windows" };
  if (now.getTime() < windows.votingClosesAt.getTime()) {
    return { ok: false, error: "Voting still open" };
  }

  const leaseUntil = new Date(now.getTime() + leaseMs);

  // Claim: free path OR reclaim expired counting lease
  const claimed = await db
    .update(elections)
    .set({
      status: "counting",
      countingClaimedAt: now,
      countingClaimedBy: processedBy,
      countingLeaseUntil: leaseUntil,
    })
    .where(
      and(
        eq(elections.id, electionId),
        isNull(elections.resolvedAt),
        or(
          and(ne(elections.status, "counting"), ne(elections.status, "resolved")),
          and(
            eq(elections.status, "counting"),
            or(isNull(elections.countingLeaseUntil), lt(elections.countingLeaseUntil, now)),
          ),
        ),
      ),
    )
    .returning({
      id: elections.id,
      officeId: elections.officeId,
      simSeed: elections.simSeed,
      constituencyId: elections.constituencyId,
      electionType: elections.electionType,
    });

  const claimedElection = claimed[0];
  if (!claimedElection) {
    const again = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
    if (again[0]?.resolvedAt) {
      return { ok: true, electionId, elected: [], alreadyResolved: true };
    }
    return { ok: false, error: "Election claim failed (concurrent resolution)" };
  }

  try {
    if (opts.injectFailureAfterClaim) {
      throw new Error("injected_failure_after_claim");
    }

    // Freeze field (stable order by politicianId)
    const cands = await db
      .select({
        id: candidacies.id,
        politicianId: candidacies.politicianId,
        partyId: candidacies.partyId,
      })
      .from(candidacies)
      .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)))
      .orderBy(asc(candidacies.politicianId));

    const order = cands.map((c) => c.politicianId);
    const partyByPolitician = new Map(cands.map((c) => [c.politicianId, c.partyId]));

    const elec = await db
      .select()
      .from(electionElectorates)
      .where(eq(electionElectorates.electionId, electionId))
      .limit(1);

    const state = (elec[0]?.hiddenState ?? {
      support: Object.fromEntries(order.map((id) => [id, 1 / Math.max(1, order.length)])),
      salience: 0.5,
      seed: claimedElection.simSeed ?? 1,
    }) as ElectorateState;

    const support = { ...state.support };
    for (const id of order) support[id] = support[id] ?? 0.05;
    const normalized = { ...state, support: normalizeSupport(support) };
    const isPresidential = claimedElection.electionType === "presidential_rcv";
    const ballotN = isPresidential ? 5000 : 2000;
    const ballots = generateHiddenBallots(normalized, order, ballotN);
    const result = isPresidential
      ? countRcv({ ballots, candidateOrder: order })
      : countStv({ seats: windows.seats, ballots, candidateOrder: order });
    const poll = pollFromHidden(normalized, order);

    // --- Single institutional finalization transaction ---
    let writeStep = 0;
    const bump = () => {
      writeStep += 1;
      if (opts.injectFailureAfterWrite && writeStep === opts.injectFailureAfterWrite) {
        throw new Error(`injected_failure_after_write_${writeStep}`);
      }
    };
    const finishAt = new Date();

    await db.transaction(async (tx) => {
      // Re-verify claim still ours and unresolved
      const live = await tx
        .select({
          status: elections.status,
          resolvedAt: elections.resolvedAt,
          claimedBy: elections.countingClaimedBy,
        })
        .from(elections)
        .where(eq(elections.id, electionId))
        .limit(1);
      if (!live[0] || live[0].resolvedAt || live[0].claimedBy !== processedBy) {
        throw new Error("lost_claim");
      }

      const votesReceivedOf = (pid: string) => {
        const raw = Number(result.finalTallies[pid] ?? 0);
        return Number.isFinite(raw) ? Math.round(raw * 10) : 0;
      };

      let place = 1;
      for (const pid of result.elected) {
        await tx
          .update(candidacies)
          .set({
            finishedPlace: place,
            votesReceived: votesReceivedOf(pid),
          })
          .where(and(eq(candidacies.electionId, electionId), eq(candidacies.politicianId, pid)));
        place += 1;
        bump();
      }
      for (const c of cands) {
        if (!result.elected.includes(c.politicianId)) {
          await tx
            .update(candidacies)
            .set({
              finishedPlace: place,
              votesReceived: votesReceivedOf(c.politicianId),
            })
            .where(eq(candidacies.id, c.id));
          place += 1;
          bump();
        }
      }

      const constituencyId = claimedElection.constituencyId;

      if (constituencyId && result.elected.length > 0) {
        const seats = await tx
          .select()
          .from(assemblySeats)
          .where(eq(assemblySeats.constituencyId, constituencyId))
          .orderBy(asc(assemblySeats.seatIndex));

        if (seats.length > 0) {
          for (const seat of seats) {
            if (seat.politicianId && seat.assumedAt) {
              await tx.insert(assemblySeatHistory).values({
                seatId: seat.id,
                politicianId: seat.politicianId,
                partyId: seat.partyId,
                assumedAt: seat.assumedAt,
                vacatedAt: finishAt,
                vacancyReason: "election",
                sourceElectionId: electionId,
              });
              bump();
              if (claimedElection.officeId) {
                await tx
                  .update(officeHolders)
                  .set({ vacatedAt: finishAt })
                  .where(
                    and(
                      eq(officeHolders.politicianId, seat.politicianId),
                      eq(officeHolders.officeId, claimedElection.officeId),
                      isNull(officeHolders.vacatedAt),
                    ),
                  );
                bump();
              }
            }
          }

          const winners = result.elected.slice(0, seats.length);
          for (let i = 0; i < seats.length; i++) {
            const seat = seats[i]!;
            const winnerId = winners[i] ?? null;
            // Prevent double occupancy: vacate any other seat held by winner
            if (winnerId) {
              const other = await tx
                .select()
                .from(assemblySeats)
                .where(
                  and(
                    eq(assemblySeats.politicianId, winnerId),
                    ne(assemblySeats.id, seat.id),
                    isNull(assemblySeats.vacatedAt),
                  ),
                );
              for (const o of other) {
                await tx
                  .update(assemblySeats)
                  .set({
                    politicianId: null,
                    partyId: null,
                    vacatedAt: finishAt,
                    updatedAt: finishAt,
                  })
                  .where(eq(assemblySeats.id, o.id));
                bump();
              }
            }
            const partyId = winnerId ? (partyByPolitician.get(winnerId) ?? null) : null;
            await tx
              .update(assemblySeats)
              .set({
                politicianId: winnerId,
                partyId,
                assumedAt: winnerId ? finishAt : null,
                vacatedAt: winnerId ? null : finishAt,
                sourceElectionId: electionId,
                updatedAt: finishAt,
              })
              .where(eq(assemblySeats.id, seat.id));
            bump();

            if (winnerId && claimedElection.officeId) {
              await tx.insert(officeHolders).values({
                politicianId: winnerId,
                officeId: claimedElection.officeId,
                assumedAt: finishAt,
                assumptionReason: "election",
              });
              bump();
            }
          }

          const partyRows = await tx.select({ id: parties.id }).from(parties);
          for (const p of partyRows) {
            const seatCountRows = await tx
              .select({ count: sql<number>`count(*)::int` })
              .from(assemblySeats)
              .where(and(eq(assemblySeats.partyId, p.id), isNull(assemblySeats.vacatedAt)));
            const seatCount = Number(seatCountRows[0]?.count ?? 0);
            await tx.update(parties).set({ assemblySeats: seatCount }).where(eq(parties.id, p.id));
            bump();
          }
        } else if (claimedElection.officeId) {
          await tx
            .update(officeHolders)
            .set({ vacatedAt: finishAt })
            .where(
              and(eq(officeHolders.officeId, claimedElection.officeId!), isNull(officeHolders.vacatedAt)),
            );
          bump();
          for (const pid of result.elected) {
            await tx.insert(officeHolders).values({
              politicianId: pid,
              officeId: claimedElection.officeId!,
              assumedAt: finishAt,
              assumptionReason: "election",
            });
            bump();
          }
        }
      } else if (claimedElection.officeId && !isPresidential) {
        // Non-presidential single-office elections assume immediately.
        // Presidential RCV defers assumption to January 20 via presidential_terms.
        await tx
          .update(officeHolders)
          .set({ vacatedAt: finishAt })
          .where(
            and(eq(officeHolders.officeId, claimedElection.officeId!), isNull(officeHolders.vacatedAt)),
          );
        bump();
        for (const pid of result.elected) {
          await tx.insert(officeHolders).values({
            politicianId: pid,
            officeId: claimedElection.officeId!,
            assumedAt: finishAt,
            assumptionReason: "election",
          });
          bump();
        }
      }

      await tx
        .update(elections)
        .set({
          status: "resolved",
          resolvedAt: finishAt,
          countingClaimedAt: null,
          countingClaimedBy: null,
          countingLeaseUntil: null,
          resultSummary: {
            method: isPresidential ? "presidential_rcv" : "assembly_stv",
            quota: result.quota,
            elected: result.elected,
            winner: isPresidential ? (result.elected[0] ?? null) : undefined,
            rounds: result.rounds.slice(0, 40),
            finalTallies: result.finalTallies,
            finalPoll: poll.shares,
            moe: poll.marginOfError,
            seats: windows.seats,
            constituencyId,
            processedBy,
            engineeringFixture: claimedElection.electionType === "assembly_stv_constituency",
          },
        })
        .where(eq(elections.id, electionId));
      bump();
    });

    if (isPresidential && result.elected[0]) {
      const ws = await db.select({ gameDate: worldState.gameDate }).from(worldState).limit(1);
      const gameDateIso = ws[0]?.gameDate ?? finishAt.toISOString().slice(0, 10);
      await recordPresidentialElectionOutcome(db, {
        electionId,
        winnerId: result.elected[0],
        electedAt: finishAt,
        gameDateIso,
      });
    }

    // Clear spent relocation penalties for candidates who contested this constituency.
    const resolvedConstituencyId = claimedElection?.constituencyId ?? election.constituencyId ?? null;
    if (resolvedConstituencyId) {
      const field = await db
        .select({ politicianId: candidacies.politicianId })
        .from(candidacies)
        .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)));
      for (const row of field) {
        const [pol] = await db
          .select({ relocationPenalty: politicians.relocationPenalty })
          .from(politicians)
          .where(eq(politicians.id, row.politicianId))
          .limit(1);
        const pen =
          pol?.relocationPenalty && typeof pol.relocationPenalty === "object"
            ? (pol.relocationPenalty as { constituencyId?: string })
            : null;
        if (pen?.constituencyId !== resolvedConstituencyId) continue;
        await db
          .update(politicians)
          .set({ relocationPenalty: null, updatedAt: new Date() })
          .where(eq(politicians.id, row.politicianId));
      }
    }
    await db.insert(auditLog).values({
      eventType: "election.resolved",
      targetEntity: "election",
      targetId: electionId,
      payload: {
        constituencyId: resolvedConstituencyId,
        elected: result.elected,
        method: isPresidential ? "presidential_rcv" : "assembly_stv",
      },
    });

    return { ok: true, electionId, elected: result.elected };
  } catch (err) {
    await releaseClaim(db, electionId);
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function countOccupiedAssemblySeats(db: Database): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assemblySeats)
    .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`));
  return Number(rows[0]?.count ?? 0);
}

export async function seatsForPoliticians(db: Database, politicianIds: string[]) {
  if (!politicianIds.length) return [];
  return db
    .select()
    .from(assemblySeats)
    .where(inArray(assemblySeats.politicianId, politicianIds));
}
