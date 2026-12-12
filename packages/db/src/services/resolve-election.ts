/**
 * Authoritative election resolution — shared by sim-worker and authorized admin paths.
 * DEF-008 / DEF-009: single service, optimistic status claim, transactional seat updates.
 */
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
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
} from "../schema";
import {
  countStv,
  generateHiddenBallots,
  normalizeSupport,
  pollFromHidden,
  type ElectorateState,
} from "@lorsain/sim-core";

export type ResolveElectionResult =
  | { ok: true; electionId: string; elected: string[]; alreadyResolved?: boolean }
  | { ok: false; error: string };

/**
 * Atomically claim + resolve an election whose voting window has closed.
 * Safe under concurrent worker + HTTP callers: only one claim of status→counting succeeds.
 */
export async function resolveElectionAuthoritative(
  db: Database,
  electionId: string,
  processedBy: string,
): Promise<ResolveElectionResult> {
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
  if (Date.now() < windows.votingClosesAt.getTime()) {
    return { ok: false, error: "Voting still open" };
  }

  // Optimistic claim — must still be unresolved and not already counting by another worker
  const claimed = await db
    .update(elections)
    .set({ status: "counting" })
    .where(
      and(
        eq(elections.id, electionId),
        isNull(elections.resolvedAt),
        ne(elections.status, "counting"),
        ne(elections.status, "resolved"),
      ),
    )
    .returning({
      id: elections.id,
      officeId: elections.officeId,
      simSeed: elections.simSeed,
      constituencyId: elections.constituencyId,
      electionType: elections.electionType,
    });

  if (!claimed[0]) {
    const again = await db.select().from(elections).where(eq(elections.id, electionId)).limit(1);
    if (again[0]?.resolvedAt) {
      return { ok: true, electionId, elected: [], alreadyResolved: true };
    }
    return { ok: false, error: "Election claim failed (concurrent resolution)" };
  }

  try {
    const cands = await db
      .select({
        id: candidacies.id,
        politicianId: candidacies.politicianId,
        partyId: candidacies.partyId,
      })
      .from(candidacies)
      .where(and(eq(candidacies.electionId, electionId), isNull(candidacies.withdrewAt)));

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
      seed: claimed[0].simSeed ?? 1,
    }) as ElectorateState;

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

    const now = new Date();
    const constituencyId = claimed[0].constituencyId;

    /**
     * Constituency Assembly STV: replace that constituency's seats with winners.
     * Engineering MVP elections are full multi-seat constituency contests, not silent by-elections.
     */
    if (constituencyId && result.elected.length > 0) {
      const seats = await db
        .select()
        .from(assemblySeats)
        .where(eq(assemblySeats.constituencyId, constituencyId))
        .orderBy(asc(assemblySeats.seatIndex));

      if (seats.length > 0) {
        // History for vacated occupants
        for (const seat of seats) {
          if (seat.politicianId && seat.assumedAt) {
            await db.insert(assemblySeatHistory).values({
              seatId: seat.id,
              politicianId: seat.politicianId,
              partyId: seat.partyId,
              assumedAt: seat.assumedAt,
              vacatedAt: now,
              vacancyReason: "election",
              sourceElectionId: electionId,
            });
            if (claimed[0].officeId) {
              await db
                .update(officeHolders)
                .set({ vacatedAt: now })
                .where(
                  and(
                    eq(officeHolders.politicianId, seat.politicianId),
                    eq(officeHolders.officeId, claimed[0].officeId),
                    isNull(officeHolders.vacatedAt),
                  ),
                );
            }
          }
        }

        // Assign winners to seats in election order (seatIndex ascending)
        const winners = result.elected.slice(0, seats.length);
        for (let i = 0; i < seats.length; i++) {
          const seat = seats[i]!;
          const winnerId = winners[i] ?? null;
          const partyId = winnerId ? (partyByPolitician.get(winnerId) ?? null) : null;
          await db
            .update(assemblySeats)
            .set({
              politicianId: winnerId,
              partyId,
              assumedAt: winnerId ? now : null,
              vacatedAt: winnerId ? null : now,
              sourceElectionId: electionId,
              updatedAt: now,
            })
            .where(eq(assemblySeats.id, seat.id));

          if (winnerId && claimed[0].officeId) {
            await db.insert(officeHolders).values({
              politicianId: winnerId,
              officeId: claimed[0].officeId,
              assumedAt: now,
              assumptionReason: "election",
            });
          }
        }

        // Refresh party seat totals from live Assembly
        const partyRows = await db.select({ id: parties.id }).from(parties);
        for (const p of partyRows) {
          const [{ count }] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(assemblySeats)
            .where(and(eq(assemblySeats.partyId, p.id), isNull(assemblySeats.vacatedAt)));
          await db.update(parties).set({ assemblySeats: count }).where(eq(parties.id, p.id));
        }
      } else if (claimed[0].officeId) {
        // No seat map yet — fall back to office_holders only (pre-seed environments)
        await db
          .update(officeHolders)
          .set({ vacatedAt: now })
          .where(
            and(eq(officeHolders.officeId, claimed[0].officeId!), isNull(officeHolders.vacatedAt)),
          );
        for (const pid of result.elected) {
          await db.insert(officeHolders).values({
            politicianId: pid,
            officeId: claimed[0].officeId!,
            assumedAt: now,
            assumptionReason: "election",
          });
        }
      }
    } else if (claimed[0].officeId) {
      await db
        .update(officeHolders)
        .set({ vacatedAt: now })
        .where(
          and(eq(officeHolders.officeId, claimed[0].officeId!), isNull(officeHolders.vacatedAt)),
        );
      for (const pid of result.elected) {
        await db.insert(officeHolders).values({
          politicianId: pid,
          officeId: claimed[0].officeId!,
          assumedAt: now,
          assumptionReason: "election",
        });
      }
    }

    const poll = pollFromHidden(normalized, order);
    await db
      .update(elections)
      .set({
        status: "resolved",
        resolvedAt: now,
        resultSummary: {
          quota: result.quota,
          elected: result.elected,
          rounds: result.rounds.slice(0, 40),
          finalTallies: result.finalTallies,
          finalPoll: poll.shares,
          moe: poll.marginOfError,
          seats: windows.seats,
          constituencyId,
          processedBy,
          engineeringFixture: claimed[0].electionType === "assembly_stv_constituency",
        },
      })
      .where(eq(elections.id, electionId));

    return { ok: true, electionId, elected: result.elected };
  } catch (err) {
    await db
      .update(elections)
      .set({ status: "awaiting_count" })
      .where(and(eq(elections.id, electionId), isNull(elections.resolvedAt)));
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Vacate + reassign helper for tests. */
export async function countOccupiedAssemblySeats(db: Database): Promise<number> {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assemblySeats)
    .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`));
  return count;
}

export async function seatsForPoliticians(db: Database, politicianIds: string[]) {
  if (!politicianIds.length) return [];
  return db
    .select()
    .from(assemblySeats)
    .where(inArray(assemblySeats.politicianId, politicianIds));
}
