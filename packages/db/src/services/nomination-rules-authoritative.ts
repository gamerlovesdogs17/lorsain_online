import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { getPartyById } from "@lorsain/content/parties";
import { getNominationRule } from "@lorsain/content/party-rules";
import { getNominationRulePack, NOMINATION_RULES_PACK } from "@lorsain/content/nomination-rules-pack";
import { countRcv, mulberry32 } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  assemblySeats,
  auditLog,
  candidacies,
  parties,
  partyLeadershipBallots,
  partyLeadershipCandidacies,
  partyLeadershipContests,
  partyMemberships,
  partyNominationBallots,
  partyNominationContestants,
  partyNominationContests,
  partyNominations,
  politicians,
  worldState,
} from "../schema";

/** Server-determined selectorate weight — never trust client-supplied weights. */
export async function selectorateBallotWeight(
  db: Database,
  opts: {
    partyId: string;
    voterPoliticianId: string;
    kind: "leadership" | "nomination";
    method?: string | null;
  },
): Promise<{ ok: true; weight: number; electorate: string } | { ok: false; error: string }> {
  const [party] = await db.select().from(parties).where(eq(parties.id, opts.partyId)).limit(1);
  if (!party) return { ok: false, error: "party_not_found" };
  const canon = getPartyById(party.canonId);
  if (!canon) return { ok: false, error: "unknown_party" };
  const meta = getNominationRule(canon);
  const pack = getNominationRulePack(party.canonId);

  const [mem] = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.partyId, opts.partyId),
        eq(partyMemberships.politicianId, opts.voterPoliticianId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  if (!mem) return { ok: false, error: "not_eligible" };

  const [seat] = await db
    .select({ id: assemblySeats.id })
    .from(assemblySeats)
    .where(
      and(eq(assemblySeats.politicianId, opts.voterPoliticianId), isNull(assemblySeats.vacatedAt)),
    )
    .limit(1);

  const electorate =
    opts.kind === "leadership" ? meta.leadershipElectorate : meta.nominationAuthority;

  if (opts.kind === "leadership") {
    if (meta.leadershipElectorate === "none") {
      return { ok: false, error: "no_leadership_electorate" };
    }
    if (meta.leadershipElectorate === "closed_caucus" && !seat) {
      return { ok: false, error: "caucus_only" };
    }
    // delegates: officers + sitting members weighted higher
    if (meta.leadershipElectorate === "delegates") {
      const officer = ["leader", "deputy", "whip", "spokesperson"].includes(mem.role);
      return { ok: true, weight: officer || seat ? 1.5 : 1, electorate: "delegates" };
    }
    return { ok: true, weight: 1, electorate: meta.leadershipElectorate };
  }

  // Nomination selectorate
  if (meta.nominationAuthority === "self") {
    return { ok: false, error: "no_ballot_for_independents" };
  }
  const method = opts.method ?? pack?.method ?? "";
  if (method === "closed_member_rcv" || method.includes("caucus")) {
    // NU-style: caucus endorsement threshold conceptually — sitting MPs vote with full weight
    if (!seat && mem.role === "member") {
      // Registered members still vote in closed RCV after caucus gate; weight 1
    }
  }
  if (method === "weighted_ranked_choice") {
    const memberW = pack?.memberWeight ?? 0.8;
    // Affiliate/union delegate share approximated for officers
    const affiliate = ["whip", "deputy"].includes(mem.role) ? 1 - memberW : 0;
    return {
      ok: true,
      weight: Number((memberW + affiliate).toFixed(3)),
      electorate: "weighted_members",
    };
  }
  if (method === "weighted_provincial_delegates") {
    return { ok: true, weight: seat ? 1.25 : 1, electorate: "provincial_delegates" };
  }
  return { ok: true, weight: 1, electorate: String(electorate) };
}

/** Public summary of a party's nomination procedure (no hidden coefficients). */
export function describePartyNomination(canonPartyId: string) {
  const party = getPartyById(canonPartyId);
  if (!party) return null;
  const meta = getNominationRule(party);
  const pack = getNominationRulePack(canonPartyId) ?? NOMINATION_RULES_PACK.find((r) => r.id === meta.ruleId);
  return {
    partyId: canonPartyId,
    partyName: party.name,
    ruleId: meta.ruleId,
    label: meta.label,
    description: meta.description,
    leadershipElectorate: meta.leadershipElectorate,
    nominationAuthority: meta.nominationAuthority,
    method: pack?.method ?? null,
    automaticIncumbentRenomination: pack?.automaticIncumbentRenomination ?? null,
    entryRequirements: pack?.entryRequirements ?? null,
  };
}

export function listAllNominationProcedures() {
  return NOMINATION_RULES_PACK.map((r) => describePartyNomination(r.partyId)).filter(Boolean);
}

async function assertActiveMember(db: Database, partyId: string, politicianId: string) {
  const mem = await db
    .select()
    .from(partyMemberships)
    .where(
      and(
        eq(partyMemberships.partyId, partyId),
        eq(partyMemberships.politicianId, politicianId),
        isNull(partyMemberships.leftAt),
      ),
    )
    .limit(1);
  return Boolean(mem[0]);
}

/** File for a party leadership contest (human or NPC). */
export async function fileLeadershipCandidacy(
  db: Database,
  opts: { contestId: string; politicianId: string },
) {
  const [contest] = await db
    .select()
    .from(partyLeadershipContests)
    .where(eq(partyLeadershipContests.id, opts.contestId))
    .limit(1);
  if (!contest || contest.status !== "open" || contest.resolvedAt) {
    return { ok: false as const, error: "contest_closed" };
  }
  if (contest.closesAt && contest.closesAt.getTime() < Date.now()) {
    return { ok: false as const, error: "filing_deadline_passed" };
  }
  const okMember = await assertActiveMember(db, contest.partyId, opts.politicianId);
  if (!okMember) return { ok: false as const, error: "not_party_member" };

  const [row] = await db
    .insert(partyLeadershipCandidacies)
    .values({
      contestId: opts.contestId,
      politicianId: opts.politicianId,
    })
    .onConflictDoNothing()
    .returning();
  return { ok: true as const, candidacyId: row?.id ?? null };
}

/** Cast a ranked leadership ballot. Weight is always server-determined. */
export async function castLeadershipBallot(
  db: Database,
  opts: {
    contestId: string;
    voterPoliticianId: string;
    ranking: string[];
  },
) {
  const [contest] = await db
    .select()
    .from(partyLeadershipContests)
    .where(eq(partyLeadershipContests.id, opts.contestId))
    .limit(1);
  if (!contest || contest.status !== "open" || contest.resolvedAt) {
    return { ok: false as const, error: "contest_closed" };
  }
  if (contest.closesAt && contest.closesAt.getTime() < Date.now()) {
    return { ok: false as const, error: "ballot_deadline_passed" };
  }
  const weightRes = await selectorateBallotWeight(db, {
    partyId: contest.partyId,
    voterPoliticianId: opts.voterPoliticianId,
    kind: "leadership",
  });
  if (!weightRes.ok) return { ok: false as const, error: weightRes.error };

  const cands = await db
    .select({ id: partyLeadershipCandidacies.politicianId })
    .from(partyLeadershipCandidacies)
    .where(eq(partyLeadershipCandidacies.contestId, opts.contestId));
  const allowed = new Set(cands.map((c) => c.id));
  const ranking = [...new Set(opts.ranking.filter((id) => allowed.has(id)))];
  if (!ranking.length) return { ok: false as const, error: "empty_ranking" };

  await db
    .insert(partyLeadershipBallots)
    .values({
      contestId: opts.contestId,
      voterPoliticianId: opts.voterPoliticianId,
      ranking,
      weight: String(weightRes.weight),
    })
    .onConflictDoUpdate({
      target: [partyLeadershipBallots.contestId, partyLeadershipBallots.voterPoliticianId],
      set: { ranking, weight: String(weightRes.weight), castAt: new Date() },
    });

  return { ok: true as const, weight: weightRes.weight, electorate: weightRes.electorate };
}

/**
 * Resolve a leadership contest with RCV. NPC members without ballots receive
 * simulated rankings from ideology affinity to produce a complete authoritative result.
 */
export async function resolveLeadershipContest(db: Database, contestId: string) {
  const [contest] = await db
    .select()
    .from(partyLeadershipContests)
    .where(eq(partyLeadershipContests.id, contestId))
    .limit(1);
  if (!contest) return { ok: false as const, error: "missing_contest" };
  if (contest.resolvedAt) {
    return { ok: true as const, winnerId: contest.winnerPoliticianId, already: true as const };
  }

  const cands = await db
    .select({ politicianId: partyLeadershipCandidacies.politicianId })
    .from(partyLeadershipCandidacies)
    .where(eq(partyLeadershipCandidacies.contestId, contestId));
  if (cands.length === 0) return { ok: false as const, error: "no_candidates" };
  if (cands.length === 1) {
    const winnerId = cands[0]!.politicianId;
    await finalizeLeadershipWinner(db, contest, winnerId, { uncontested: true });
    return { ok: true as const, winnerId };
  }

  const order = cands.map((c) => c.politicianId).sort();
  const ballots = await db
    .select()
    .from(partyLeadershipBallots)
    .where(eq(partyLeadershipBallots.contestId, contestId));

  const cast = ballots.map((b) => ({
    ranking: b.ranking as string[],
    weight: Number(b.weight) || 1,
  }));

  // Fill NPC selectorate ballots that were not cast
  const members = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      traits: politicians.npcTraits,
    })
    .from(partyMemberships)
    .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
    .where(
      and(
        eq(partyMemberships.partyId, contest.partyId),
        isNull(partyMemberships.leftAt),
        eq(politicians.activityStatus, "active"),
      ),
    );
  const voted = new Set(ballots.map((b) => b.voterPoliticianId));
  const rnd = mulberry32(contestId.split("").reduce((a, c) => a + c.charCodeAt(0), 0));
  for (const m of members) {
    if (voted.has(m.id) || !m.isNpc) continue;
    const ranking = [...order].sort((a, b) => {
      // Prefer lower hash distance as stand-in for affinity; jitter for realism
      const sa = (a.charCodeAt(0) + m.id.charCodeAt(0)) % 97 + rnd();
      const sb = (b.charCodeAt(0) + m.id.charCodeAt(0)) % 97 + rnd();
      return sa - sb;
    });
    cast.push({ ranking, weight: 1 });
  }

  if (cast.length === 0) {
    // Degenerate: pick first by id
    const winnerId = order[0]!;
    await finalizeLeadershipWinner(db, contest, winnerId, { degenerate: true });
    return { ok: true as const, winnerId };
  }

  const result = countRcv({ ballots: cast, candidateOrder: order });
  const winnerId = result.winner ?? order[0]!;
  await finalizeLeadershipWinner(db, contest, winnerId, {
    elected: result.elected,
    rounds: result.rounds?.length ?? 0,
  });
  return { ok: true as const, winnerId, result };
}

async function finalizeLeadershipWinner(
  db: Database,
  contest: typeof partyLeadershipContests.$inferSelect,
  winnerId: string,
  result: Record<string, unknown>,
) {
  await db.transaction(async (tx) => {
    await tx
      .update(partyLeadershipContests)
      .set({
        status: "resolved",
        resolvedAt: new Date(),
        winnerPoliticianId: winnerId,
      })
      .where(and(eq(partyLeadershipContests.id, contest.id), isNull(partyLeadershipContests.resolvedAt)));

    // Demote prior leaders in party; promote winner
    await tx
      .update(partyMemberships)
      .set({ role: "member" })
      .where(
        and(
          eq(partyMemberships.partyId, contest.partyId),
          isNull(partyMemberships.leftAt),
          sql`${partyMemberships.role} in ('leader','acting_leader')`,
        ),
      );
    await tx
      .update(partyMemberships)
      .set({ role: "leader" })
      .where(
        and(
          eq(partyMemberships.partyId, contest.partyId),
          eq(partyMemberships.politicianId, winnerId),
          isNull(partyMemberships.leftAt),
        ),
      );

    await tx.insert(auditLog).values({
      eventType: "leadership_contest_resolved",
      targetEntity: "party",
      targetId: contest.partyId,
      payload: { contestId: contest.id, winnerId, result },
    });
  });
}

/** Open or fetch a nomination contest for an election+party. */
export async function ensureNominationContest(
  db: Database,
  opts: { electionId: string; partyId: string; closesAt?: Date | null },
) {
  const [party] = await db.select().from(parties).where(eq(parties.id, opts.partyId)).limit(1);
  if (!party) return { ok: false as const, error: "party_not_found" };
  const canon = getPartyById(party.canonId);
  const pack = getNominationRulePack(party.canonId);
  const method = pack?.method ?? "direct_member_rcv";

  const existing = await db
    .select()
    .from(partyNominationContests)
    .where(
      and(
        eq(partyNominationContests.electionId, opts.electionId),
        eq(partyNominationContests.partyId, opts.partyId),
      ),
    )
    .limit(1);
  if (existing[0]) return { ok: true as const, contest: existing[0] };

  const [row] = await db
    .insert(partyNominationContests)
    .values({
      electionId: opts.electionId,
      partyId: opts.partyId,
      method,
      closesAt: opts.closesAt ?? null,
      status: "open",
    })
    .returning();

  // Automatic incumbent renomination
  if (pack?.automaticIncumbentRenomination && canon) {
    const seatHolders = await db
      .select({ politicianId: assemblySeats.politicianId })
      .from(assemblySeats)
      .innerJoin(partyMemberships, eq(assemblySeats.politicianId, partyMemberships.politicianId))
      .where(
        and(
          isNull(assemblySeats.vacatedAt),
          eq(partyMemberships.partyId, opts.partyId),
          isNull(partyMemberships.leftAt),
        ),
      )
      .limit(8);
    for (const s of seatHolders) {
      if (!s.politicianId) continue;
      await db
        .insert(partyNominationContestants)
        .values({ contestId: row!.id, politicianId: s.politicianId })
        .onConflictDoNothing();
    }
  }

  return { ok: true as const, contest: row! };
}

export async function fileNominationContestant(
  db: Database,
  opts: { contestId: string; politicianId: string },
) {
  const [contest] = await db
    .select()
    .from(partyNominationContests)
    .where(eq(partyNominationContests.id, opts.contestId))
    .limit(1);
  if (!contest || contest.status !== "open" || contest.resolvedAt) {
    return { ok: false as const, error: "contest_closed" };
  }
  if (contest.closesAt && contest.closesAt.getTime() < Date.now()) {
    return { ok: false as const, error: "filing_deadline_passed" };
  }
  const okMember = await assertActiveMember(db, contest.partyId, opts.politicianId);
  if (!okMember) return { ok: false as const, error: "not_party_member" };

  await db
    .insert(partyNominationContestants)
    .values({ contestId: opts.contestId, politicianId: opts.politicianId })
    .onConflictDoNothing();
  return { ok: true as const };
}

export async function castNominationBallot(
  db: Database,
  opts: {
    contestId: string;
    voterPoliticianId: string;
    ranking: string[];
  },
) {
  const [contest] = await db
    .select()
    .from(partyNominationContests)
    .where(eq(partyNominationContests.id, opts.contestId))
    .limit(1);
  if (!contest || contest.status !== "open" || contest.resolvedAt) {
    return { ok: false as const, error: "contest_closed" };
  }
  if (contest.closesAt && contest.closesAt.getTime() < Date.now()) {
    return { ok: false as const, error: "ballot_deadline_passed" };
  }
  const weightRes = await selectorateBallotWeight(db, {
    partyId: contest.partyId,
    voterPoliticianId: opts.voterPoliticianId,
    kind: "nomination",
    method: contest.method,
  });
  if (!weightRes.ok) return { ok: false as const, error: weightRes.error };

  const cands = await db
    .select({ id: partyNominationContestants.politicianId })
    .from(partyNominationContestants)
    .where(eq(partyNominationContestants.contestId, opts.contestId));
  const allowed = new Set(cands.map((c) => c.id));
  const ranking = [...new Set(opts.ranking.filter((id) => allowed.has(id)))];
  if (!ranking.length) return { ok: false as const, error: "empty_ranking" };

  await db
    .insert(partyNominationBallots)
    .values({
      contestId: opts.contestId,
      voterPoliticianId: opts.voterPoliticianId,
      ranking,
      weight: String(weightRes.weight),
    })
    .onConflictDoUpdate({
      target: [partyNominationBallots.contestId, partyNominationBallots.voterPoliticianId],
      set: { ranking, weight: String(weightRes.weight), castAt: new Date() },
    });
  return { ok: true as const, weight: weightRes.weight, electorate: weightRes.electorate };
}

export async function resolveNominationContest(db: Database, contestId: string) {
  const [contest] = await db
    .select()
    .from(partyNominationContests)
    .where(eq(partyNominationContests.id, contestId))
    .limit(1);
  if (!contest) return { ok: false as const, error: "missing_contest" };
  if (contest.resolvedAt) {
    return { ok: true as const, winnerId: contest.winnerPoliticianId, already: true as const };
  }

  const cands = await db
    .select({ politicianId: partyNominationContestants.politicianId })
    .from(partyNominationContestants)
    .where(eq(partyNominationContestants.contestId, contestId));
  if (!cands.length) return { ok: false as const, error: "no_candidates" };

  const order = cands.map((c) => c.politicianId).sort();
  let winnerId = order[0]!;
  let resultPayload: Record<string, unknown> = { uncontested: order.length === 1 };

  if (order.length > 1) {
    const ballots = await db
      .select()
      .from(partyNominationBallots)
      .where(eq(partyNominationBallots.contestId, contestId));
    const cast = ballots.map((b) => ({
      ranking: b.ranking as string[],
      weight: Number(b.weight) || 1,
    }));

    // Simulate remaining NPC member ballots
    const members = await db
      .select({ id: politicians.id, isNpc: politicians.isNpc })
      .from(partyMemberships)
      .innerJoin(politicians, eq(partyMemberships.politicianId, politicians.id))
      .where(
        and(
          eq(partyMemberships.partyId, contest.partyId),
          isNull(partyMemberships.leftAt),
          eq(politicians.activityStatus, "active"),
        ),
      );
    const voted = new Set(ballots.map((b) => b.voterPoliticianId));
    const rnd = mulberry32(contestId.length * 9973);
    for (const m of members) {
      if (voted.has(m.id) || !m.isNpc) continue;
      const ranking = [...order].sort(() => rnd() - 0.5);
      const weight = contest.method.startsWith("weighted") ? 0.8 + rnd() * 0.4 : 1;
      cast.push({ ranking, weight });
    }

    if (cast.length) {
      const result = countRcv({ ballots: cast, candidateOrder: order });
      winnerId = result.winner ?? order[0]!;
      resultPayload = { elected: result.elected, rounds: result.rounds?.length ?? 0, method: contest.method };
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(partyNominationContests)
      .set({
        status: "resolved",
        resolvedAt: new Date(),
        winnerPoliticianId: winnerId,
        result: resultPayload,
      })
      .where(and(eq(partyNominationContests.id, contestId), isNull(partyNominationContests.resolvedAt)));

    // Mark only the winner approved; other pending nominations for this party+election fail
    await tx
      .update(partyNominations)
      .set({ status: "rejected" })
      .where(
        and(
          eq(partyNominations.electionId, contest.electionId),
          eq(partyNominations.partyId, contest.partyId),
          ne(partyNominations.politicianId, winnerId),
        ),
      );

    await tx
      .insert(partyNominations)
      .values({
        electionId: contest.electionId,
        partyId: contest.partyId,
        politicianId: winnerId,
        status: "approved",
      })
      .onConflictDoUpdate({
        target: [partyNominations.electionId, partyNominations.politicianId],
        set: { status: "approved" },
      });

    // Withdraw non-winner party candidacies so the field matches the nomination result
    const losers = order.filter((id) => id !== winnerId);
    if (losers.length) {
      await tx
        .update(candidacies)
        .set({ withdrewAt: new Date() })
        .where(
          and(
            eq(candidacies.electionId, contest.electionId),
            eq(candidacies.partyId, contest.partyId),
            inArray(candidacies.politicianId, losers),
            isNull(candidacies.withdrewAt),
          ),
        );
    }

    await tx.insert(auditLog).values({
      eventType: "nomination_contest_resolved",
      targetEntity: "election",
      targetId: contest.electionId,
      payload: { contestId, winnerId, method: contest.method, result: resultPayload },
    });
  });

  return { ok: true as const, winnerId, result: resultPayload };
}

export async function getOpenLeadershipContestDetail(db: Database, partyId: string) {
  const [contest] = await db
    .select()
    .from(partyLeadershipContests)
    .where(
      and(eq(partyLeadershipContests.partyId, partyId), eq(partyLeadershipContests.status, "open")),
    )
    .orderBy(desc(partyLeadershipContests.openedAt))
    .limit(1);
  if (!contest) {
    const [recent] = await db
      .select()
      .from(partyLeadershipContests)
      .where(eq(partyLeadershipContests.partyId, partyId))
      .orderBy(desc(partyLeadershipContests.openedAt))
      .limit(1);
    if (!recent) return null;
    return loadLeadershipContestView(db, recent);
  }
  return loadLeadershipContestView(db, contest);
}

async function loadLeadershipContestView(
  db: Database,
  contest: typeof partyLeadershipContests.$inferSelect,
) {
  const contestants = await db
    .select({
      politicianId: partyLeadershipCandidacies.politicianId,
      fullName: politicians.fullName,
      declaredAt: partyLeadershipCandidacies.declaredAt,
    })
    .from(partyLeadershipCandidacies)
    .innerJoin(politicians, eq(partyLeadershipCandidacies.politicianId, politicians.id))
    .where(eq(partyLeadershipCandidacies.contestId, contest.id));
  const ballots = await db
    .select({
      voterPoliticianId: partyLeadershipBallots.voterPoliticianId,
      castAt: partyLeadershipBallots.castAt,
    })
    .from(partyLeadershipBallots)
    .where(eq(partyLeadershipBallots.contestId, contest.id));
  return {
    id: contest.id,
    partyId: contest.partyId,
    status: contest.status,
    reason: contest.reason,
    opensAt: contest.openedAt,
    closesAt: contest.closesAt,
    resolvedAt: contest.resolvedAt,
    winnerPoliticianId: contest.winnerPoliticianId,
    contestants,
    ballotCount: ballots.length,
    ballotsCastBy: ballots.map((b) => b.voterPoliticianId),
  };
}

export async function listNominationContestsForParty(db: Database, partyId: string) {
  const rows = await db
    .select()
    .from(partyNominationContests)
    .where(eq(partyNominationContests.partyId, partyId))
    .orderBy(desc(partyNominationContests.opensAt))
    .limit(12);
  const out = [];
  for (const c of rows) {
    const contestants = await db
      .select({
        politicianId: partyNominationContestants.politicianId,
        fullName: politicians.fullName,
        filedAt: partyNominationContestants.filedAt,
      })
      .from(partyNominationContestants)
      .innerJoin(politicians, eq(partyNominationContestants.politicianId, politicians.id))
      .where(eq(partyNominationContestants.contestId, c.id));
    const ballots = await db
      .select({ voterPoliticianId: partyNominationBallots.voterPoliticianId })
      .from(partyNominationBallots)
      .where(eq(partyNominationBallots.contestId, c.id));
    out.push({
      id: c.id,
      electionId: c.electionId,
      status: c.status,
      method: c.method,
      opensAt: c.opensAt,
      closesAt: c.closesAt,
      resolvedAt: c.resolvedAt,
      winnerPoliticianId: c.winnerPoliticianId,
      result: c.result,
      contestants,
      ballotCount: ballots.length,
      ballotsCastBy: ballots.map((b) => b.voterPoliticianId),
    });
  }
  return out;
}

/** Resolve due leadership + nomination contests (worker). */
export async function processDuePartyContests(db: Database) {
  const [ws] = await db.select().from(worldState).limit(1);
  const meta = (ws?.metadata ?? {}) as { officialStartedAt?: string; paused?: boolean };
  if (!meta.officialStartedAt || meta.paused === true) {
    return { leadership: 0, nominations: 0, skipped: "calendar_inactive" as const };
  }

  const now = new Date();
  let leadership = 0;
  let nominations = 0;

  const dueLeadership = await db
    .select({ id: partyLeadershipContests.id })
    .from(partyLeadershipContests)
    .where(
      and(
        eq(partyLeadershipContests.status, "open"),
        isNull(partyLeadershipContests.resolvedAt),
        sql`${partyLeadershipContests.closesAt} is not null and ${partyLeadershipContests.closesAt} <= ${now}`,
      ),
    )
    .limit(20);
  for (const c of dueLeadership) {
    const r = await resolveLeadershipContest(db, c.id);
    if (r.ok) leadership += 1;
  }

  const dueNoms = await db
    .select({ id: partyNominationContests.id })
    .from(partyNominationContests)
    .where(
      and(
        eq(partyNominationContests.status, "open"),
        isNull(partyNominationContests.resolvedAt),
        sql`${partyNominationContests.closesAt} is not null and ${partyNominationContests.closesAt} <= ${now}`,
      ),
    )
    .limit(20);
  for (const c of dueNoms) {
    const r = await resolveNominationContest(db, c.id);
    if (r.ok) nominations += 1;
  }

  return { leadership, nominations };
}
