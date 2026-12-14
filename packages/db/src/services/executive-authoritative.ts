/**
 * Phase 3 — Presidential executive (no Prime Minister).
 * Cabinet, succession, censure (individual), coalitions, programme, Court nominations.
 */
import { and, asc, count, desc, eq, isNull, lt, ne, sql } from "drizzle-orm";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { billPassed, type VoteThresholdKind } from "@lorsain/content/thresholds";
import { nextPresidentialAssumption } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  cabinetAppointments,
  coalitionAgreements,
  courtNominations,
  governmentProgrammeItems,
  institutionalBallots,
  institutionalVotes,
  ministerialCensureMotions,
  ministerialDirectives,
  ministerialPortfolios,
  POLICY_LEVERS,
  presidentialTerms,
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
  officeHolders,
  offices,
  politicians,
  assemblySeats,
  bills,
  parties,
  partyMemberships,
  worldState,
} from "../schema";
import {
  getPresidentId,
  isSittingMember,
  npcEvaluateProvisions,
} from "./legislature-authoritative";
import {
  isEligibleForElectionOrAppointment,
  maySimulateAsNpc,
} from "./population-authoritative";

export const DEFAULT_PORTFOLIOS = [
  { id: "finance", name: "Minister of Finance", sortOrder: 1, levers: ["tax_progressivity", "housing_support"] },
  { id: "interior", name: "Minister of the Interior", sortOrder: 2, levers: ["policing_intensity", "immigration_openness"] },
  { id: "foreign_affairs", name: "Minister of Foreign Affairs", sortOrder: 3, levers: ["defense_spending", "immigration_openness"] },
  { id: "justice", name: "Minister of Justice", sortOrder: 4, levers: ["institutional_reform", "executive_authority"] },
  { id: "defence", name: "Minister of Defence", sortOrder: 5, levers: ["defense_spending"] },
  { id: "health", name: "Minister of Health", sortOrder: 6, levers: ["welfare_generosity", "labor_protection"] },
  { id: "education", name: "Minister of Education", sortOrder: 7, levers: ["welfare_generosity", "labor_protection"] },
  { id: "environment", name: "Minister of the Environment", sortOrder: 8, levers: ["climate_ambition"] },
  { id: "economy", name: "Minister of the Economy", sortOrder: 9, levers: ["tax_progressivity", "labor_protection"] },
  { id: "labour", name: "Minister of Labour", sortOrder: 10, levers: ["labor_protection", "welfare_generosity"] },
  { id: "transport", name: "Minister of Transport", sortOrder: 11, levers: ["housing_support"] },
  { id: "energy", name: "Minister of Energy", sortOrder: 12, levers: ["climate_ambition", "defense_spending"] },
  { id: "agriculture", name: "Minister of Agriculture", sortOrder: 13, levers: ["climate_ambition", "housing_support"] },
] as const;

/** Canonical figure portfolio tokens → ministerial_portfolios.id */
export const CANON_PORTFOLIO_ALIASES: Record<string, string> = {
  foreign: "foreign_affairs",
  foreign_affairs: "foreign_affairs",
  defense: "defence",
  defence: "defence",
  finance: "finance",
  interior: "interior",
  justice: "justice",
  health: "health",
  education: "education",
  environment: "environment",
  economy: "economy",
  labour: "labour",
  labor: "labour",
  transport: "transport",
  energy: "energy",
  agriculture: "agriculture",
};

export function resolveCanonPortfolioId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  return CANON_PORTFOLIO_ALIASES[key] ?? (DEFAULT_PORTFOLIOS.some((p) => p.id === key) ? key : null);
}

export async function ensureDefaultPortfolios(db: Database) {
  for (const p of DEFAULT_PORTFOLIOS) {
    await db
      .insert(ministerialPortfolios)
      .values({
        id: p.id,
        name: p.name,
        sortOrder: p.sortOrder,
        levers: [...p.levers],
      })
      .onConflictDoNothing();
  }
}

export async function getPresidentOfficeId(db: Database): Promise<string | null> {
  const off = await db
    .select({ id: offices.id })
    .from(offices)
    .where(eq(offices.officeType, "president"))
    .limit(1);
  return off[0]?.id ?? null;
}

/** Count completed elected presidential terms for term-limit checks. */
export async function countElectedPresidentialTerms(
  db: Database,
  politicianId: string,
): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(presidentialTerms)
    .where(
      and(
        eq(presidentialTerms.politicianId, politicianId),
        isNull(presidentialTerms.actingFor),
        sql`${presidentialTerms.electionId} is not null`,
      ),
    );
  return Number(rows[0]?.value ?? 0);
}

export async function assertPresidentialEligibility(
  db: Database,
  politicianId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const pol = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
    })
    .from(politicians)
    .where(eq(politicians.id, politicianId))
    .limit(1);
  if (!pol[0]) return { ok: false, error: "Unknown politician" };
  if (!isEligibleForElectionOrAppointment(pol[0])) {
    return { ok: false, error: "Reserve or retired politicians cannot stand for election" };
  }

  const terms = await countElectedPresidentialTerms(db, politicianId);
  const { resolveConstitutionalRules } = await import("./constitution-authoritative");
  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const rules = resolveConstitutionalRules((ws?.metadata ?? {}) as Record<string, unknown>);
  const limit =
    typeof rules.presidentialTermLimit === "number"
      ? rules.presidentialTermLimit
      : WORLD_CONFIG.institutions.presidentialTermLimit;
  // 0 means no constitutional limit.
  if (limit > 0 && terms >= limit) {
    return {
      ok: false,
      error: `Presidential term limit reached (${limit})`,
    };
  }
  return { ok: true };
}

export async function createPresidentialElection(
  db: Database,
  opts: {
    scheduledAt?: Date;
    simSeed?: number;
    title?: string;
    candidatePoliticianIds: string[];
    /** Bias first candidate for fixtures. */
    favorFirst?: boolean;
  },
): Promise<{ ok: true; electionId: string } | { ok: false; error: string }> {
  if (opts.candidatePoliticianIds.length < 2) {
    return { ok: false, error: "Presidential RCV requires at least two candidates" };
  }

  for (const id of opts.candidatePoliticianIds) {
    const elig = await assertPresidentialEligibility(db, id);
    if (!elig.ok) return elig;
  }

  const officeId = await getPresidentOfficeId(db);
  if (!officeId) return { ok: false, error: "President office missing — seed required" };

  const now = opts.scheduledAt ?? new Date();
  const past = new Date(now.getTime() - 60_000);

  return db.transaction(async (tx) => {
    const [el] = await tx
      .insert(elections)
      .values({
        officeId,
        electionType: "presidential_rcv",
        constituencyId: null,
        scheduledAt: past,
        status: "awaiting_count",
        simSeed: opts.simSeed ?? 77,
      })
      .returning();

    await tx.insert(electionWindows).values({
      electionId: el!.id,
      filingOpensAt: past,
      filingClosesAt: past,
      campaignOpensAt: past,
      campaignClosesAt: past,
      votingOpensAt: past,
      votingClosesAt: past,
      title: opts.title ?? "National Presidential Election",
      seats: 1,
    });

    const support: Record<string, number> = {};
    const n = opts.candidatePoliticianIds.length;
    opts.candidatePoliticianIds.forEach((id, i) => {
      if (opts.favorFirst && i === 0) support[id] = 0.55;
      else support[id] = (opts.favorFirst ? 0.45 : 1) / Math.max(1, opts.favorFirst ? n - 1 : n);
    });

    await tx.insert(electionElectorates).values({
      electionId: el!.id,
      constituencyId: null,
      hiddenState: {
        seed: opts.simSeed ?? 77,
        salience: 0.65,
        support,
      },
    });

    for (const pid of opts.candidatePoliticianIds) {
      await tx.insert(candidacies).values({
        electionId: el!.id,
        politicianId: pid,
      });
    }

    return { ok: true as const, electionId: el!.id };
  }).then(async (result) => {
    if (result.ok) {
      const { rebuildElectionElectorate } = await import("./electorate-rebuild");
      await rebuildElectionElectorate(db, result.electionId);
    }
    return result;
  });
}

export async function filePresidentialCandidacy(
  db: Database,
  opts: { electionId: string; politicianId: string; partyId?: string | null },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "file_candidacy");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const el = await db.select().from(elections).where(eq(elections.id, opts.electionId)).limit(1);
  if (!el[0] || el[0].electionType !== "presidential_rcv") {
    return { ok: false as const, error: "Not a presidential election" };
  }
  if (el[0].resolvedAt || el[0].status === "resolved" || el[0].status === "counting") {
    return { ok: false as const, error: "Filing closed" };
  }
  const elig = await assertPresidentialEligibility(db, opts.politicianId);
  if (!elig.ok) return elig;

  const existing = await db
    .select({ id: candidacies.id })
    .from(candidacies)
    .where(
      and(
        eq(candidacies.electionId, opts.electionId),
        eq(candidacies.politicianId, opts.politicianId),
        isNull(candidacies.withdrewAt),
      ),
    )
    .limit(1);
  if (existing[0]) return { ok: false as const, error: "Already filed" };

  const [row] = await db
    .insert(candidacies)
    .values({
      electionId: opts.electionId,
      politicianId: opts.politicianId,
      partyId: opts.partyId ?? null,
    })
    .returning();

  const { rebuildElectionElectorate } = await import("./electorate-rebuild");
  await rebuildElectionElectorate(db, opts.electionId);

  return { ok: true as const, candidacyId: row!.id };
}

/**
 * Apply January 20 assumption when the in-game calendar has reached assumedGameDate.
 * Never compares constitutional dates against wall-clock alone.
 */
export async function applyDuePresidentialAssumptions(
  db: Database,
  opts?: { gameDateIso?: string; appliedAt?: Date },
) {
  const ws = await db.select({ gameDate: worldState.gameDate }).from(worldState).limit(1);
  const gameDateIso = opts?.gameDateIso ?? ws[0]?.gameDate;
  if (!gameDateIso) return { ok: false as const, error: "missing world game date", applied: [] as string[] };

  const pending = await db
    .select()
    .from(presidentialTerms)
    .where(
      and(
        isNull(presidentialTerms.endedAt),
        sql`${presidentialTerms.assumedGameDate} is not null`,
        isNull(presidentialTerms.assumedAt),
      ),
    )
    .orderBy(asc(presidentialTerms.assumedGameDate));

  const applied: string[] = [];
  const appliedAt = opts?.appliedAt ?? new Date();

  for (const term of pending) {
    if (!term.assumedGameDate || term.assumedGameDate > gameDateIso) continue;
    const officeId = await getPresidentOfficeId(db);
    if (!officeId) continue;

    const live = await db
      .select()
      .from(officeHolders)
      .where(and(eq(officeHolders.officeId, officeId), isNull(officeHolders.vacatedAt)))
      .limit(1);

    if (live[0]?.politicianId === term.politicianId) {
      await db
        .update(presidentialTerms)
        .set({ assumedAt: appliedAt })
        .where(eq(presidentialTerms.id, term.id));
      applied.push(term.id);
      continue;
    }

    await db.transaction(async (tx) => {
      if (live[0]) {
        await tx
          .update(officeHolders)
          .set({ vacatedAt: appliedAt })
          .where(eq(officeHolders.id, live[0]!.id));
      }
      await tx.insert(officeHolders).values({
        politicianId: term.politicianId,
        officeId,
        assumedAt: appliedAt,
        assumptionReason: term.actingFor ? "succession" : "election",
      });
      await tx
        .update(presidentialTerms)
        .set({ assumedAt: appliedAt })
        .where(eq(presidentialTerms.id, term.id));
    });
    applied.push(term.id);
  }
  return { ok: true as const, applied, gameDateIso };
}

export async function recordPresidentialElectionOutcome(
  db: Database,
  opts: {
    electionId: string;
    winnerId: string;
    electedAt: Date;
    gameDateIso: string;
  },
) {
  const assumedGameDate = nextPresidentialAssumption(opts.gameDateIso);
  const prior = await countElectedPresidentialTerms(db, opts.winnerId);

  const [term] = await db
    .insert(presidentialTerms)
    .values({
      politicianId: opts.winnerId,
      electionId: opts.electionId,
      termIndex: prior + 1,
      electedAt: opts.electedAt,
      assumedGameDate,
      assumedAt: null,
    })
    .returning();

  // Apply immediately only when the in-game calendar has already reached Jan 20.
  if (opts.gameDateIso >= assumedGameDate) {
    await applyDuePresidentialAssumptions(db, {
      gameDateIso: opts.gameDateIso,
      appliedAt: opts.electedAt,
    });
  }

  return { ok: true as const, term, assumedIso: assumedGameDate };
}

export async function appointMinister(
  db: Database,
  opts: {
    actorPoliticianId: string;
    portfolioId: string;
    appointeeId: string;
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "cabinet_appoint");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const presidentId = await getPresidentId(db);
  if (!presidentId || presidentId !== opts.actorPoliticianId) {
    return { ok: false as const, error: "Only the sitting President may appoint ministers" };
  }
  if (opts.appointeeId === presidentId) {
    return { ok: false as const, error: "President cannot hold a ministerial portfolio" };
  }

  const appointee = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
    })
    .from(politicians)
    .where(eq(politicians.id, opts.appointeeId))
    .limit(1);
  if (!appointee[0]) return { ok: false as const, error: "Unknown appointee" };
  if (!isEligibleForElectionOrAppointment(appointee[0])) {
    return { ok: false as const, error: "Reserve or retired politicians cannot be appointed" };
  }

  await ensureDefaultPortfolios(db);
  const portfolio = await db
    .select()
    .from(ministerialPortfolios)
    .where(eq(ministerialPortfolios.id, opts.portfolioId))
    .limit(1);
  if (!portfolio[0]) return { ok: false as const, error: "Unknown portfolio" };

  const now = new Date();
  return db.transaction(async (tx) => {
    const live = await tx
      .select()
      .from(cabinetAppointments)
      .where(
        and(
          eq(cabinetAppointments.portfolioId, opts.portfolioId),
          isNull(cabinetAppointments.vacatedAt),
        ),
      )
      .limit(1);
    if (live[0]) {
      await tx
        .update(cabinetAppointments)
        .set({ vacatedAt: now, vacationReason: "dismissal" })
        .where(eq(cabinetAppointments.id, live[0].id));
    }

    // Vacate any other live portfolio held by appointee
    const other = await tx
      .select()
      .from(cabinetAppointments)
      .where(
        and(
          eq(cabinetAppointments.politicianId, opts.appointeeId),
          isNull(cabinetAppointments.vacatedAt),
        ),
      );
    for (const row of other) {
      await tx
        .update(cabinetAppointments)
        .set({ vacatedAt: now, vacationReason: "resignation" })
        .where(eq(cabinetAppointments.id, row.id));
    }

    const [appt] = await tx
      .insert(cabinetAppointments)
      .values({
        portfolioId: opts.portfolioId,
        politicianId: opts.appointeeId,
        appointedBy: opts.actorPoliticianId,
        assumedAt: now,
      })
      .returning();
    return { ok: true as const, appointment: appt };
  });
}

export async function dismissMinister(
  db: Database,
  opts: { actorPoliticianId: string; portfolioId: string; reason?: string },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "cabinet_dismiss");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const presidentId = await getPresidentId(db);
  if (!presidentId || presidentId !== opts.actorPoliticianId) {
    return { ok: false as const, error: "Only the sitting President may dismiss ministers" };
  }
  const now = new Date();
  const live = await db
    .select()
    .from(cabinetAppointments)
    .where(
      and(eq(cabinetAppointments.portfolioId, opts.portfolioId), isNull(cabinetAppointments.vacatedAt)),
    )
    .limit(1);
  if (!live[0]) return { ok: false as const, error: "Portfolio vacant" };
  await db
    .update(cabinetAppointments)
    .set({ vacatedAt: now, vacationReason: opts.reason ?? "dismissal" })
    .where(eq(cabinetAppointments.id, live[0].id));
  return { ok: true as const };
}

export async function assumeActingPresidency(
  db: Database,
  opts: {
    successorId: string;
    reason: string;
    forPoliticianId?: string | null;
  },
) {
  const officeId = await getPresidentOfficeId(db);
  if (!officeId) return { ok: false as const, error: "President office missing" };
  const now = new Date();

  return db.transaction(async (tx) => {
    const live = await tx
      .select()
      .from(officeHolders)
      .where(and(eq(officeHolders.officeId, officeId), isNull(officeHolders.vacatedAt)))
      .limit(1);
    const previousId = live[0]?.politicianId ?? null;
    if (live[0]) {
      await tx.update(officeHolders).set({ vacatedAt: now }).where(eq(officeHolders.id, live[0].id));
    }
    if (previousId) {
      await tx
        .update(presidentialTerms)
        .set({ endedAt: now, endReason: opts.reason })
        .where(
          and(eq(presidentialTerms.politicianId, previousId), isNull(presidentialTerms.endedAt)),
        );
    }
    await tx.insert(officeHolders).values({
      politicianId: opts.successorId,
      officeId,
      assumedAt: now,
      assumptionReason: "succession",
    });
    const [term] = await tx
      .insert(presidentialTerms)
      .values({
        politicianId: opts.successorId,
        termIndex: 0,
        assumedAt: now,
        actingFor: opts.forPoliticianId ?? previousId,
        endReason: null,
      })
      .returning();
    return { ok: true as const, term, previousId };
  });
}

export async function proposeCoalition(
  db: Database,
  opts: {
    proposedBy: string;
    title: string;
    partyIds: string[];
    body?: string;
    commitments?: Array<{ lever: string; note?: string }>;
  },
) {
  if (!(await isSittingMember(db, opts.proposedBy))) {
    const presidentId = await getPresidentId(db);
    if (presidentId !== opts.proposedBy) {
      return { ok: false as const, error: "Only sitting members or the President may propose coalitions" };
    }
  }
  const [row] = await db
    .insert(coalitionAgreements)
    .values({
      title: opts.title,
      status: "proposed",
      proposedBy: opts.proposedBy,
      body: opts.body,
      partyIds: opts.partyIds,
      commitments: opts.commitments ?? [],
    })
    .returning();
  return { ok: true as const, agreement: row };
}

export async function ratifyCoalition(db: Database, agreementId: string) {
  const [row] = await db
    .update(coalitionAgreements)
    .set({ status: "ratified", ratifiedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(coalitionAgreements.id, agreementId), eq(coalitionAgreements.status, "proposed")))
    .returning();
  if (!row) return { ok: false as const, error: "Agreement not found or not proposed" };
  return { ok: true as const, agreement: row };
}

export async function addProgrammeItem(
  db: Database,
  opts: { actorPoliticianId: string; title: string; notes?: string; sortOrder?: number },
) {
  const presidentId = await getPresidentId(db);
  const isMinister = await db
    .select({ id: cabinetAppointments.id })
    .from(cabinetAppointments)
    .where(
      and(
        eq(cabinetAppointments.politicianId, opts.actorPoliticianId),
        isNull(cabinetAppointments.vacatedAt),
      ),
    )
    .limit(1);
  if (presidentId !== opts.actorPoliticianId && !isMinister[0]) {
    return { ok: false as const, error: "Only President or ministers may set the programme" };
  }
  const [row] = await db
    .insert(governmentProgrammeItems)
    .values({
      title: opts.title,
      notes: opts.notes,
      sortOrder: opts.sortOrder ?? 0,
    })
    .returning();
  return { ok: true as const, item: row };
}

export async function tableMinisterialCensure(
  db: Database,
  opts: {
    tabledBy: string;
    targetPoliticianId: string;
    portfolioId?: string;
    rationale?: string;
    openHours?: number;
  },
) {
  if (!(await isSittingMember(db, opts.tabledBy))) {
    return { ok: false as const, error: "Only sitting Assembly members may table censure" };
  }
  const live = await db
    .select()
    .from(cabinetAppointments)
    .where(
      and(
        eq(cabinetAppointments.politicianId, opts.targetPoliticianId),
        isNull(cabinetAppointments.vacatedAt),
      ),
    )
    .limit(1);
  if (!live[0]) return { ok: false as const, error: "Target is not a sitting minister" };

  const hours = opts.openHours ?? WORLD_CONFIG.institutions.openVoteWindowRealHours;
  const opens = new Date();
  const closes = new Date(opens.getTime() + hours * 3_600_000);

  return db.transaction(async (tx) => {
    const [motion] = await tx
      .insert(ministerialCensureMotions)
      .values({
        targetPoliticianId: opts.targetPoliticianId,
        portfolioId: opts.portfolioId ?? live[0]!.portfolioId,
        tabledBy: opts.tabledBy,
        status: "voting",
        rationale: opts.rationale,
        opensAt: opens,
        closesAt: closes,
      })
      .returning();

    const [vote] = await tx
      .insert(institutionalVotes)
      .values({
        purpose: "ministerial_censure",
        subjectId: motion!.id,
        thresholdKind: "absolute_majority",
        status: "open",
        opensAt: opens,
        closesAt: closes,
        metadata: {
          portfolioId: motion!.portfolioId,
          targetPoliticianId: opts.targetPoliticianId,
        },
      })
      .returning();

    await tx
      .update(ministerialCensureMotions)
      .set({ voteId: vote!.id })
      .where(eq(ministerialCensureMotions.id, motion!.id));

    return { ok: true as const, motion: { ...motion!, voteId: vote!.id }, voteId: vote!.id };
  });
}

export async function castInstitutionalBallot(
  db: Database,
  opts: { voteId: string; politicianId: string; vote: "yes" | "no" | "abstain" },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "institutional_ballot");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  if (!(await isSittingMember(db, opts.politicianId))) {
    return { ok: false as const, error: "Not a sitting member" };
  }
  const vote = (
    await db.select().from(institutionalVotes).where(eq(institutionalVotes.id, opts.voteId)).limit(1)
  )[0];
  if (!vote || vote.status !== "open") return { ok: false as const, error: "Vote not open" };
  const now = Date.now();
  if (now < vote.opensAt.getTime()) return { ok: false as const, error: "Vote not yet open" };
  if (now > vote.closesAt.getTime()) return { ok: false as const, error: "Vote closed" };

  await db
    .insert(institutionalBallots)
    .values({
      voteId: opts.voteId,
      politicianId: opts.politicianId,
      vote: opts.vote,
    })
    .onConflictDoUpdate({
      target: [institutionalBallots.voteId, institutionalBallots.politicianId],
      set: { vote: opts.vote, votedAt: new Date() },
    });
  return { ok: true as const };
}

export async function applyNpcInstitutionalBallots(db: Database, voteId: string) {
  const vote = (
    await db.select().from(institutionalVotes).where(eq(institutionalVotes.id, voteId)).limit(1)
  )[0];
  if (!vote || vote.status !== "open") return { applied: 0 };

  // Censure/Court: NPCs lean against removing ministers of their own party; default mild whip
  const meta = (vote.metadata ?? {}) as { portfolioId?: string; targetPoliticianId?: string };
  const targetId = meta.targetPoliticianId;
  let targetParty: string | null = null;
  if (targetId) {
    const mem = await db
      .select({ short: parties.shortName })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, targetId), isNull(partyMemberships.leftAt)))
      .limit(1);
    targetParty = mem[0]?.short ?? null;
  }

  const members = await db
    .select({
      politicianId: assemblySeats.politicianId,
      isNpc: politicians.isNpc,
      traits: politicians.npcTraits,
    })
    .from(assemblySeats)
    .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .where(and(isNull(assemblySeats.vacatedAt), sql`${assemblySeats.politicianId} is not null`));

  const existing = await db
    .select({ politicianId: institutionalBallots.politicianId })
    .from(institutionalBallots)
    .where(eq(institutionalBallots.voteId, voteId));
  const voted = new Set(existing.map((v) => v.politicianId));

  let applied = 0;
  for (const m of members) {
    if (!m.politicianId || !m.isNpc || voted.has(m.politicianId)) continue;
    const mem = await db
      .select({ short: parties.shortName })
      .from(partyMemberships)
      .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
      .where(and(eq(partyMemberships.politicianId, m.politicianId), isNull(partyMemberships.leftAt)))
      .limit(1);
    const traits = (m.traits ?? {}) as { ideology?: Record<string, number> };
    const ideology = traits.ideology ?? {};
    // Purpose-specific synthetic levers for NPC institutional judgment.
    let provisions: Array<{ lever: string; delta: number }>;
    if (vote.purpose === "court_confirmation") {
      provisions = [{ lever: "institutional_reform", delta: 1 }];
    } else if (vote.purpose === "constitutional_amendment") {
      const voteMeta = (vote.metadata ?? {}) as { alternativeId?: string; subjectId?: string };
      const auth = ideology.authority ?? 0;
      const social = ideology.social ?? 0;
      // Conservatism vs reform: higher authority leans against structural upheaval.
      const reformDelta = voteMeta.alternativeId?.includes("security")
        ? auth * 0.8
        : voteMeta.alternativeId?.includes("devolution") || voteMeta.subjectId?.includes("provincial")
          ? -(auth * 0.3) + (social * 0.2)
          : -auth * 0.35 + (social + (ideology.economic ?? 0)) * 0.15;
      provisions = [{ lever: "institutional_reform", delta: reformDelta >= 0 ? 0.4 : -0.4 }];
    } else {
      provisions = [{ lever: "executive_authority", delta: -1 }];
    }
    let choice = npcEvaluateProvisions({
      ideology,
      provisions,
      partyShort: mem[0]?.short ?? null,
      whip: null,
    });
    if (vote.purpose === "ministerial_censure" && targetParty && mem[0]?.short === targetParty) {
      // Co-partisans resist censure
      if (choice === "yes") choice = "abstain";
      else if (choice === "abstain") choice = "no";
    }
    await db.insert(institutionalBallots).values({
      voteId,
      politicianId: m.politicianId,
      vote: choice,
    });
    voted.add(m.politicianId);
    applied += 1;
  }
  return { applied };
}

/**
 * Resolve an institutional vote from ballots only (idempotent).
 * Ordinary officers cannot invent tallies.
 */
export async function resolveInstitutionalVote(db: Database, voteId: string) {
  const vote = (
    await db.select().from(institutionalVotes).where(eq(institutionalVotes.id, voteId)).limit(1)
  )[0];
  if (!vote) return { ok: false as const, error: "missing vote" };
  if (vote.status === "resolved") return { ok: true as const, alreadyResolved: true, vote };
  if (vote.status !== "open") return { ok: false as const, error: "not open" };
  if (Date.now() < vote.closesAt.getTime()) {
    return { ok: false as const, error: "Vote still open" };
  }

  await applyNpcInstitutionalBallots(db, voteId);

  const ballots = await db
    .select()
    .from(institutionalBallots)
    .where(eq(institutionalBallots.voteId, voteId));
  const yes = ballots.filter((b) => b.vote === "yes").length;
  const no = ballots.filter((b) => b.vote === "no").length;
  const abstain = ballots.filter((b) => b.vote === "abstain").length;
  const kind = vote.thresholdKind as VoteThresholdKind;
  const passed = billPassed(yes, no, kind);
  const now = new Date();

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(institutionalVotes)
      .set({
        status: "resolved",
        yesCount: yes,
        noCount: no,
        abstainCount: abstain,
        passed,
        resolvedAt: now,
      })
      .where(and(eq(institutionalVotes.id, voteId), eq(institutionalVotes.status, "open")))
      .returning();
    if (!updated) {
      return { ok: true as const, alreadyResolved: true, vote };
    }

    if (vote.purpose === "ministerial_censure") {
      await tx
        .update(ministerialCensureMotions)
        .set({
          status: passed ? "passed" : "failed",
          yesCount: yes,
          noCount: no,
          abstainCount: abstain,
          resolvedAt: now,
        })
        .where(eq(ministerialCensureMotions.id, vote.subjectId));
      if (passed) {
        const motion = (
          await tx
            .select()
            .from(ministerialCensureMotions)
            .where(eq(ministerialCensureMotions.id, vote.subjectId))
            .limit(1)
        )[0];
        if (motion?.portfolioId) {
          await tx
            .update(cabinetAppointments)
            .set({ vacatedAt: now, vacationReason: "censure" })
            .where(
              and(
                eq(cabinetAppointments.portfolioId, motion.portfolioId),
                isNull(cabinetAppointments.vacatedAt),
              ),
            );
        }
      }
    } else if (vote.purpose === "court_confirmation") {
      await tx
        .update(courtNominations)
        .set({
          status: passed ? "confirmed" : "rejected",
          confirmedAt: passed ? now : null,
        })
        .where(eq(courtNominations.id, vote.subjectId));
    } else if (vote.purpose === "constitutional_amendment") {
      const { applyConstitutionalAssemblyOutcome } = await import("./constitution-authoritative");
      await applyConstitutionalAssemblyOutcome(tx, {
        proposalId: vote.subjectId,
        passed,
      });
    }

    return { ok: true as const, passed, yes, no, abstain, vote: updated };
  });
}

/** @deprecated Manual tallies removed — use resolveInstitutionalVote after ballots. */
export async function resolveMinisterialCensure(
  db: Database,
  opts: { motionId: string; yes?: number; no?: number; abstain?: number },
) {
  const motion = (
    await db
      .select()
      .from(ministerialCensureMotions)
      .where(eq(ministerialCensureMotions.id, opts.motionId))
      .limit(1)
  )[0];
  if (!motion?.voteId) {
    return { ok: false as const, error: "Motion has no institutional vote — table a new censure" };
  }
  // Force-close for tests that need immediate resolution
  await db
    .update(institutionalVotes)
    .set({ closesAt: new Date(Date.now() - 1000) })
    .where(
      and(eq(institutionalVotes.id, motion.voteId), eq(institutionalVotes.status, "open")),
    );
  const result = await resolveInstitutionalVote(db, motion.voteId);
  if (!result.ok) return result;
  const passed =
    "passed" in result ? Boolean(result.passed) : Boolean(result.vote && "passed" in result.vote && result.vote.passed);
  return { ok: true as const, passed };
}

export async function nominateCourtJustice(
  db: Database,
  opts: {
    actorPoliticianId: string;
    nomineeId: string;
    seatLabel?: string;
    openHours?: number;
  },
) {
  const { assertNotPausedForCompetitiveAction } = await import("./pause-action-gate");
  const pauseGate = await assertNotPausedForCompetitiveAction(db, "court_nominate");
  if (!pauseGate.ok) return { ok: false as const, error: pauseGate.error };
  const presidentId = await getPresidentId(db);
  if (!presidentId || presidentId !== opts.actorPoliticianId) {
    return { ok: false as const, error: "Only the President may nominate Court justices" };
  }
  const hours = opts.openHours ?? WORLD_CONFIG.institutions.openVoteWindowRealHours;
  const opens = new Date();
  const closes = new Date(opens.getTime() + hours * 3_600_000);

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(courtNominations)
      .values({
        nomineeId: opts.nomineeId,
        nominatedBy: opts.actorPoliticianId,
        seatLabel: opts.seatLabel ?? "Constitutional Court",
        status: "confirmation_voting",
      })
      .returning();

    const [vote] = await tx
      .insert(institutionalVotes)
      .values({
        purpose: "court_confirmation",
        subjectId: row!.id,
        thresholdKind: "absolute_majority",
        status: "open",
        opensAt: opens,
        closesAt: closes,
        metadata: { nomineeId: opts.nomineeId },
      })
      .returning();

    await tx
      .update(courtNominations)
      .set({ voteId: vote!.id })
      .where(eq(courtNominations.id, row!.id));

    return { ok: true as const, nomination: { ...row!, voteId: vote!.id }, voteId: vote!.id };
  });
}

/**
 * Privileged admin correction only — not ordinary political resolution.
 * Requires audited caller (enforced at API layer).
 */
export async function adminCorrectInstitutionalVote(
  db: Database,
  opts: {
    voteId: string;
    passed: boolean;
    reason: string;
    actorAccountId: string;
  },
) {
  if (!opts.reason.trim()) {
    return { ok: false as const, error: "Admin corrections require a recorded reason" };
  }
  const vote = (
    await db.select().from(institutionalVotes).where(eq(institutionalVotes.id, opts.voteId)).limit(1)
  )[0];
  if (!vote) return { ok: false as const, error: "missing vote" };
  if (vote.status === "resolved") {
    return { ok: false as const, error: "Vote already resolved — use a separate repair path" };
  }
  await db
    .update(institutionalVotes)
    .set({
      closesAt: new Date(Date.now() - 1000),
      metadata: {
        ...(vote.metadata as object),
        adminCorrection: {
          actorAccountId: opts.actorAccountId,
          reason: opts.reason,
          at: new Date().toISOString(),
          forcedPassed: opts.passed,
        },
      },
    })
    .where(eq(institutionalVotes.id, opts.voteId));
  // Admin still cannot invent tallies — ballots (including empty) resolve normally.
  // If forcing outcome, inject a synthetic metadata flag consumed after resolution.
  const result = await resolveInstitutionalVote(db, opts.voteId);
  return { ...result, adminReason: opts.reason };
}

/** @deprecated Use ballot resolution via resolveInstitutionalVote. */
export async function confirmCourtNomination(
  db: Database,
  opts: { nominationId: string; confirmed?: boolean },
) {
  const nom = (
    await db.select().from(courtNominations).where(eq(courtNominations.id, opts.nominationId)).limit(1)
  )[0];
  if (!nom?.voteId) {
    return { ok: false as const, error: "Nomination has no confirmation vote" };
  }
  await db
    .update(institutionalVotes)
    .set({ closesAt: new Date(Date.now() - 1000) })
    .where(and(eq(institutionalVotes.id, nom.voteId), eq(institutionalVotes.status, "open")));
  const result = await resolveInstitutionalVote(db, nom.voteId);
  if (!result.ok) return result;
  const passed = "passed" in result ? Boolean(result.passed) : false;
  return { ok: true as const, nomination: nom, passed };
}

export async function resolveDueInstitutionalVotes(db: Database) {
  const now = new Date();
  const due = await db
    .select({ id: institutionalVotes.id })
    .from(institutionalVotes)
    .where(and(eq(institutionalVotes.status, "open"), lt(institutionalVotes.closesAt, now)))
    .limit(10);
  let resolved = 0;
  for (const row of due) {
    const r = await resolveInstitutionalVote(db, row.id);
    if (r.ok && !("alreadyResolved" in r && r.alreadyResolved)) resolved += 1;
  }
  return resolved;
}

/**
 * Issue a ministerial policy directive within the actor's live portfolio levers.
 */
export async function issueMinisterialDirective(
  db: Database,
  opts: {
    actorPoliticianId: string;
    portfolioId: string;
    lever: string;
    delta: number;
    title: string;
    note?: string;
  },
) {
  const live = await db
    .select()
    .from(cabinetAppointments)
    .where(
      and(
        eq(cabinetAppointments.politicianId, opts.actorPoliticianId),
        eq(cabinetAppointments.portfolioId, opts.portfolioId),
        isNull(cabinetAppointments.vacatedAt),
      ),
    )
    .limit(1);
  if (!live[0]) {
    return { ok: false as const, error: "Actor does not hold this portfolio" };
  }
  const portfolio = (
    await db
      .select()
      .from(ministerialPortfolios)
      .where(eq(ministerialPortfolios.id, opts.portfolioId))
      .limit(1)
  )[0];
  if (!portfolio) return { ok: false as const, error: "Unknown portfolio" };
  const levers = (portfolio.levers ?? []) as string[];
  if (!levers.includes(opts.lever) || !(POLICY_LEVERS as readonly string[]).includes(opts.lever)) {
    return { ok: false as const, error: "Lever not within this portfolio" };
  }
  if (!Number.isFinite(opts.delta) || opts.delta === 0 || Math.abs(opts.delta) > 3) {
    return { ok: false as const, error: "Delta must be a non-zero integer with |delta| ≤ 3" };
  }

  const [row] = await db
    .insert(ministerialDirectives)
    .values({
      portfolioId: opts.portfolioId,
      issuedBy: opts.actorPoliticianId,
      lever: opts.lever,
      delta: Math.trunc(opts.delta),
      title: opts.title.slice(0, 200),
      note: opts.note,
    })
    .returning();

  // Mirror into world_state.metadata.policyLevers for readable state
  const ws = await db.select().from(worldState).limit(1);
  if (ws[0]) {
    const meta = (ws[0].metadata ?? {}) as {
      policyLevers?: Record<string, number>;
    };
    const leversState = { ...(meta.policyLevers ?? {}) };
    leversState[opts.lever] = (leversState[opts.lever] ?? 0) + Math.trunc(opts.delta);
    await db
      .update(worldState)
      .set({
        metadata: { ...meta, policyLevers: leversState },
      })
      .where(eq(worldState.id, ws[0].id));
  }

  return { ok: true as const, directive: row };
}

export async function listLiveCabinet(db: Database) {
  return db
    .select({
      appointmentId: cabinetAppointments.id,
      portfolioId: cabinetAppointments.portfolioId,
      portfolioName: ministerialPortfolios.name,
      politicianId: cabinetAppointments.politicianId,
      assumedAt: cabinetAppointments.assumedAt,
    })
    .from(cabinetAppointments)
    .innerJoin(
      ministerialPortfolios,
      eq(cabinetAppointments.portfolioId, ministerialPortfolios.id),
    )
    .where(isNull(cabinetAppointments.vacatedAt))
    .orderBy(asc(ministerialPortfolios.sortOrder));
}

export async function npcIntroducePriorityBill(
  db: Database,
  opts: {
    politicianId: string;
    title?: string;
    summary?: string;
    /**
     * Which published programme to bias selection toward.
     * Opposition uses counter-agenda issues — not automatic anti-government votes.
     */
    agendaSource?: "government" | "opposition" | "auto";
    /**
     * Scripted / integrity-only: skip stochastic propensity refusal.
     * Ordinary worker autonomy must omit this (and never pass it from public APIs).
     */
    forceProposal?: boolean;
  },
) {
  const { introduceBill } = await import("./legislature-authoritative");
  const { chooseNpcIntroduce } = await import("./npc-introduce");
  const { isWorldPaused } = await import("./world-timing-authoritative");
  if (await isWorldPaused(db)) {
    return { ok: false as const, error: "world_paused" };
  }

  const [pol] = await db
    .select({
      id: politicians.id,
      npcTraits: politicians.npcTraits,
    })
    .from(politicians)
    .where(eq(politicians.id, opts.politicianId))
    .limit(1);
  if (!pol) return { ok: false as const, error: "politician_not_found" };

  const traits =
    pol.npcTraits && typeof pol.npcTraits === "object"
      ? (pol.npcTraits as Record<string, unknown>)
      : {};
  const { resolvePoliticianIdeology, legislativeIdeologyAxes } = await import(
    "./ideology-resolution"
  );
  const resolvedIdeo = await resolvePoliticianIdeology(db, opts.politicianId);
  // Authoritative axes only — never invent unset dimensions as 0
  const ideology = legislativeIdeologyAxes(resolvedIdeo) as Record<string, number>;
  const ambition = Number(traits.ambition ?? (traits.traits as { ambition?: number } | undefined)?.ambition ?? 0.5);
  const legislationSkill = Number(
    traits.legislationSkill ??
      (traits.skills as { legislation?: number } | undefined)?.legislation ??
      0.5,
  );
  const issueSalience =
    traits.issueSalience && typeof traits.issueSalience === "object"
      ? (traits.issueSalience as Record<string, number>)
      : {};

  const membership = await db
    .select({ partyId: partyMemberships.partyId, short: parties.shortName })
    .from(partyMemberships)
    .innerJoin(parties, eq(partyMemberships.partyId, parties.id))
    .where(and(eq(partyMemberships.politicianId, opts.politicianId), isNull(partyMemberships.leftAt)))
    .limit(1);

  const [ws] = await db.select().from(worldState).limit(1);
  const meta =
    ws?.metadata && typeof ws.metadata === "object"
      ? (ws.metadata as Record<string, unknown>)
      : {};
  const currentProvisionOptions =
    meta.currentProvisionOptions && typeof meta.currentProvisionOptions === "object"
      ? (meta.currentProvisionOptions as Record<string, string>)
      : {};

  const openBills = await db
    .select({
      title: bills.title,
      provisions: bills.provisions,
      status: bills.status,
    })
    .from(bills)
    .where(and(ne(bills.status, "enacted"), ne(bills.status, "failed"), ne(bills.status, "withdrawn")))
    .limit(80);

  const openProvisionIds = new Set<string>();
  const openTitleKeys = new Set<string>();
  for (const b of openBills) {
    openTitleKeys.add(b.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());
    const provisions = Array.isArray(b.provisions) ? b.provisions : [];
    for (const p of provisions) {
      const prov = p as { provisionId?: string };
      if (prov.provisionId) openProvisionIds.add(prov.provisionId);
    }
  }

  const { npcAgentGoals, npcAgentMemories, npcAgentProfiles } = await import("../schema");
  const [agentProfile] = await db
    .select()
    .from(npcAgentProfiles)
    .where(eq(npcAgentProfiles.politicianId, opts.politicianId))
    .limit(1);
  const agentGoals = await db
    .select({ goalType: npcAgentGoals.goalType })
    .from(npcAgentGoals)
    .where(
      and(eq(npcAgentGoals.politicianId, opts.politicianId), eq(npcAgentGoals.status, "active")),
    )
    .limit(8);
  const recentMem = await db
    .select({ valence: npcAgentMemories.valence })
    .from(npcAgentMemories)
    .where(eq(npcAgentMemories.politicianId, opts.politicianId))
    .limit(12);
  const memoryValence = recentMem.reduce((s, r) => s + Number(r.valence), 0);

  const source = opts.agendaSource ?? "auto";
  const govIssues = Array.isArray(meta.governingAgendaIssues)
    ? (meta.governingAgendaIssues as string[])
    : [];
  const oppIssues = Array.isArray(meta.oppositionAgendaIssues)
    ? (meta.oppositionAgendaIssues as string[])
    : [];
  const priorityIssues =
    source === "opposition"
      ? oppIssues
      : source === "government"
        ? govIssues
        : govIssues.length
          ? govIssues
          : oppIssues;

  const pick = chooseNpcIntroduce({
    politicianId: opts.politicianId,
    ideology,
    ambition: agentProfile ? Number(agentProfile.ambition) : ambition,
    legislationSkill,
    issueSalience,
    partyPlatformIssueIds: membership[0]?.short ? [`PARTY_${membership[0].short}`] : [],
    governingAgendaIssueIds: priorityIssues,
    currentProvisionOptions,
    openProvisionIds,
    openTitleKeys,
    activeBillCount: openBills.length,
    // Autonomous NPC docket throttle — keep modest so player bills are not crowded out.
    maxActiveBills: 10,
    seed: `${ws?.id ?? "world"}:${ws?.tickIndex ?? 0}:${source}`,
    goals: agentGoals.map((g) => g.goalType),
    memoryValence,
    forceProposal: opts.forceProposal === true,
  });

  if (!pick) {
    return { ok: false as const, error: "no_policy_driven_proposal" };
  }

  return introduceBill(db, {
    politicianId: opts.politicianId,
    title: opts.title ?? pick.billTitle,
    summary: opts.summary ?? pick.change,
    provisions: [
      {
        provisionId: pick.provisionId,
        optionId: pick.optionId,
        issueId: pick.issueId,
        change: pick.change,
        direction: pick.direction,
        magnitude: pick.magnitude,
        fiscalImpact: pick.fiscalImpact,
      },
    ],
    metadata: {
      provenance: "npc_catalogue",
      npcIntroduced: true,
      selection: "policy_driven",
      agendaSource: source,
    },
  });
}

export async function pickNpcLegislativeInitiator(db: Database): Promise<string | null> {
  const rows = await db
    .select({
      id: assemblySeats.politicianId,
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
    })
    .from(assemblySeats)
    .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .where(
      and(
        isNull(assemblySeats.vacatedAt),
        eq(politicians.isNpc, true),
        // Reserve NPCs are off-stage — never pick for elections/appointments/simulation.
        eq(politicians.activityStatus, "active"),
      ),
    )
    .orderBy(desc(politicians.id))
    .limit(5);
  for (const row of rows) {
    if (row.id && maySimulateAsNpc(row)) return row.id;
  }
  return null;
}
