/**
 * Phase 3 — Presidential executive (no Prime Minister).
 * Cabinet, succession, censure (individual), coalitions, programme, Court nominations.
 */
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import { ABSOLUTE_MAJORITY } from "@lorsain/content/thresholds";
import { nextPresidentialAssumption } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  cabinetAppointments,
  coalitionAgreements,
  courtNominations,
  governmentProgrammeItems,
  ministerialCensureMotions,
  ministerialPortfolios,
  presidentialTerms,
  candidacies,
  electionElectorates,
  electionWindows,
  elections,
  officeHolders,
  offices,
  politicians,
  assemblySeats,
} from "../schema";
import { getPresidentId, isSittingMember } from "./legislature-authoritative";

export const DEFAULT_PORTFOLIOS = [
  { id: "finance", name: "Minister of Finance", sortOrder: 1, levers: ["tax_progressivity", "housing_support"] },
  { id: "interior", name: "Minister of the Interior", sortOrder: 2, levers: ["policing_intensity", "immigration_openness"] },
  { id: "foreign_affairs", name: "Minister of Foreign Affairs", sortOrder: 3, levers: ["defense_spending", "immigration_openness"] },
  { id: "justice", name: "Minister of Justice", sortOrder: 4, levers: ["institutional_reform", "executive_authority"] },
  { id: "defence", name: "Minister of Defence", sortOrder: 5, levers: ["defense_spending"] },
  { id: "health", name: "Minister of Health", sortOrder: 6, levers: ["welfare_generosity", "labor_protection"] },
  { id: "education", name: "Minister of Education", sortOrder: 7, levers: ["welfare_generosity", "labor_protection"] },
  { id: "environment", name: "Minister of the Environment", sortOrder: 8, levers: ["climate_ambition"] },
] as const;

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
  const [{ value }] = await db
    .select({ value: count() })
    .from(presidentialTerms)
    .where(
      and(
        eq(presidentialTerms.politicianId, politicianId),
        isNull(presidentialTerms.actingFor),
        sql`${presidentialTerms.electionId} is not null`,
      ),
    );
  return Number(value ?? 0);
}

export async function assertPresidentialEligibility(
  db: Database,
  politicianId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const pol = await db
    .select({ id: politicians.id, isNpc: politicians.isNpc })
    .from(politicians)
    .where(eq(politicians.id, politicianId))
    .limit(1);
  if (!pol[0]) return { ok: false, error: "Unknown politician" };

  const terms = await countElectedPresidentialTerms(db, politicianId);
  if (terms >= WORLD_CONFIG.institutions.presidentialTermLimit) {
    return {
      ok: false,
      error: `Presidential term limit reached (${WORLD_CONFIG.institutions.presidentialTermLimit})`,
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
  });
}

export async function filePresidentialCandidacy(
  db: Database,
  opts: { electionId: string; politicianId: string; partyId?: string | null },
) {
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
  return { ok: true as const, candidacyId: row!.id };
}

/**
 * Apply January 20 assumption for elected presidents whose assumedAt has arrived.
 */
export async function applyDuePresidentialAssumptions(db: Database, asOf = new Date()) {
  const pending = await db
    .select()
    .from(presidentialTerms)
    .where(and(isNull(presidentialTerms.endedAt), sql`${presidentialTerms.assumedAt} is not null`))
    .orderBy(asc(presidentialTerms.assumedAt));

  const applied: string[] = [];
  for (const term of pending) {
    if (!term.assumedAt || term.assumedAt.getTime() > asOf.getTime()) continue;
    const officeId = await getPresidentOfficeId(db);
    if (!officeId) continue;

    const live = await db
      .select()
      .from(officeHolders)
      .where(and(eq(officeHolders.officeId, officeId), isNull(officeHolders.vacatedAt)))
      .limit(1);

    if (live[0]?.politicianId === term.politicianId) {
      applied.push(term.id);
      continue;
    }

    await db.transaction(async (tx) => {
      if (live[0]) {
        await tx
          .update(officeHolders)
          .set({ vacatedAt: term.assumedAt })
          .where(eq(officeHolders.id, live[0]!.id));
      }
      await tx.insert(officeHolders).values({
        politicianId: term.politicianId,
        officeId,
        assumedAt: term.assumedAt!,
        assumptionReason: term.actingFor ? "succession" : "election",
      });
    });
    applied.push(term.id);
  }
  return { ok: true as const, applied };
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
  const assumedIso = nextPresidentialAssumption(opts.gameDateIso);
  const assumedAt = new Date(`${assumedIso}T12:00:00.000Z`);
  const prior = await countElectedPresidentialTerms(db, opts.winnerId);

  const [term] = await db
    .insert(presidentialTerms)
    .values({
      politicianId: opts.winnerId,
      electionId: opts.electionId,
      termIndex: prior + 1,
      electedAt: opts.electedAt,
      assumedAt,
    })
    .returning();

  // Immediate assumption when election date is already past the canonical Jan 20
  // relative to wall clock used in tests, or assumedAt <= electedAt.
  if (assumedAt.getTime() <= opts.electedAt.getTime()) {
    await applyDuePresidentialAssumptions(db, opts.electedAt);
  }

  return { ok: true as const, term, assumedIso };
}

export async function appointMinister(
  db: Database,
  opts: {
    actorPoliticianId: string;
    portfolioId: string;
    appointeeId: string;
  },
) {
  const presidentId = await getPresidentId(db);
  if (!presidentId || presidentId !== opts.actorPoliticianId) {
    return { ok: false as const, error: "Only the sitting President may appoint ministers" };
  }
  if (opts.appointeeId === presidentId) {
    return { ok: false as const, error: "President cannot hold a ministerial portfolio" };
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

  const opens = new Date();
  const closes = new Date(opens.getTime() + (opts.openHours ?? 36) * 3_600_000);
  const [row] = await db
    .insert(ministerialCensureMotions)
    .values({
      targetPoliticianId: opts.targetPoliticianId,
      portfolioId: opts.portfolioId ?? live[0].portfolioId,
      tabledBy: opts.tabledBy,
      status: "voting",
      rationale: opts.rationale,
      opensAt: opens,
      closesAt: closes,
    })
    .returning();
  return { ok: true as const, motion: row };
}

export async function resolveMinisterialCensure(
  db: Database,
  opts: { motionId: string; yes: number; no: number; abstain?: number },
) {
  const motion = (
    await db
      .select()
      .from(ministerialCensureMotions)
      .where(eq(ministerialCensureMotions.id, opts.motionId))
      .limit(1)
  )[0];
  if (!motion || motion.status !== "voting") {
    return { ok: false as const, error: "Motion not open for resolution" };
  }
  const passed = opts.yes >= ABSOLUTE_MAJORITY;
  const now = new Date();
  await db
    .update(ministerialCensureMotions)
    .set({
      status: passed ? "passed" : "failed",
      yesCount: opts.yes,
      noCount: opts.no,
      abstainCount: opts.abstain ?? 0,
      resolvedAt: now,
    })
    .where(eq(ministerialCensureMotions.id, opts.motionId));

  if (passed && motion.portfolioId) {
    await db
      .update(cabinetAppointments)
      .set({ vacatedAt: now, vacationReason: "censure" })
      .where(
        and(
          eq(cabinetAppointments.portfolioId, motion.portfolioId),
          isNull(cabinetAppointments.vacatedAt),
        ),
      );
  }
  return { ok: true as const, passed };
}

export async function nominateCourtJustice(
  db: Database,
  opts: { actorPoliticianId: string; nomineeId: string; seatLabel?: string },
) {
  const presidentId = await getPresidentId(db);
  if (!presidentId || presidentId !== opts.actorPoliticianId) {
    return { ok: false as const, error: "Only the President may nominate Court justices" };
  }
  const [row] = await db
    .insert(courtNominations)
    .values({
      nomineeId: opts.nomineeId,
      nominatedBy: opts.actorPoliticianId,
      seatLabel: opts.seatLabel ?? "Constitutional Court",
      status: "nominated",
    })
    .returning();
  return { ok: true as const, nomination: row };
}

export async function confirmCourtNomination(
  db: Database,
  opts: { nominationId: string; confirmed: boolean },
) {
  const [row] = await db
    .update(courtNominations)
    .set({
      status: opts.confirmed ? "confirmed" : "rejected",
      confirmedAt: opts.confirmed ? new Date() : null,
    })
    .where(
      and(eq(courtNominations.id, opts.nominationId), eq(courtNominations.status, "nominated")),
    )
    .returning();
  if (!row) return { ok: false as const, error: "Nomination not pending" };
  return { ok: true as const, nomination: row };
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
  opts: { politicianId: string; title: string; summary?: string },
) {
  // Delegates to legislature introduceBill via dynamic import to avoid circular deps at module load
  const { introduceBill } = await import("./legislature-authoritative");
  return introduceBill(db, {
    politicianId: opts.politicianId,
    title: opts.title,
    summary: opts.summary ?? "NPC-initiated legislative priority",
    provisions: [{ lever: "institutional_reform", delta: 1 }],
  });
}

export async function pickNpcLegislativeInitiator(db: Database): Promise<string | null> {
  const rows = await db
    .select({ id: assemblySeats.politicianId })
    .from(assemblySeats)
    .innerJoin(politicians, eq(assemblySeats.politicianId, politicians.id))
    .where(and(isNull(assemblySeats.vacatedAt), eq(politicians.isNpc, true)))
    .orderBy(desc(politicians.id))
    .limit(5);
  return rows[0]?.id ?? null;
}
