/**
 * Phase 4 — NPC population management (foundation).
 *
 * Soft target ≈ WORLD_CONFIG.population.softActiveTarget active figures
 * (humans + on-stage NPCs). Human join/reactivate reserves one eligible NPC.
 * Permanent human leave retires the human (never isNpc=true) and restores a
 * reserve NPC who does **not** inherit identity or office.
 *
 * `isNpc` and `activityStatus` are independent. Logout / temporary inactivity
 * does not change population and must not impersonate humans.
 */
import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { WORLD_CONFIG } from "@lorsain/content/world-config";
import type { Database } from "../index";
import {
  accountOwnership,
  accounts,
  assemblySeatHistory,
  assemblySeats,
  auditLog,
  bills,
  cabinetAppointments,
  candidacies,
  committeeMemberships,
  courtNominations,
  elections,
  ministerialCensureMotions,
  notifications,
  officeHolders,
  offices,
  parties,
  partyLeadershipCandidacies,
  partyLeadershipContests,
  partyMemberships,
  politicians,
  presidentialTerms,
  worldState,
  type PoliticianActivityStatus,
} from "../schema";

/** Transaction-scoped advisory lock — serializes reserve/restore. */
export const POPULATION_ADVISORY_LOCK_KEY = 530_420_48;

export const PROTECTED_PARTY_ROLES = ["leader", "whip", "floor_leader"] as const;

const OPEN_ELECTION_STATUSES = ["upcoming", "filing", "campaign", "voting", "awaiting_count", "counting"];
const OPEN_BILL_STATUSES = [
  "draft",
  "introduced",
  "in_committee",
  "committee_reported",
  "floor",
  "voting",
  "passed_assembly",
  "returned",
  "override_voting",
];
const OPEN_CENSURE_STATUSES = ["tabled", "voting"];
const OPEN_CONTEST_STATUSES = ["open"];
const PENDING_COURT_STATUSES = ["nominated"];
const CONFIRMED_COURT_STATUSES = ["confirmed"];
const PRESIDENTIAL_SUCCESSION_PORTFOLIOS = ["justice", "finance", "foreign_affairs"] as const;

export type PopulationDb = Database;

export type HumanNpcGuardInput = {
  isNpc: boolean;
  activityStatus?: PoliticianActivityStatus | string | null;
};

export type ReserveCandidateRank = {
  politicianId: string;
  /** Active NPCs currently in the same party (0 if unaffiliated). */
  partyActiveNpcCount: number;
  /** True when the only live party role is ordinary member (or unaffiliated). */
  isOrdinaryMember: boolean;
  createdAt: Date;
};

export type PopulationMove = {
  reservedNpcId: string | null;
  restoredNpcId: string | null;
};

export class HumanBecomesNpcError extends Error {
  constructor(message = "Human-created politicians must never become NPC-controlled") {
    super(message);
    this.name = "HumanBecomesNpcError";
  }
}

/** Simulation may act only for on-stage NPCs — never for humans, even if inactive. */
export function maySimulateAsNpc(p: HumanNpcGuardInput): boolean {
  return p.isNpc === true && (p.activityStatus ?? "active") === "active";
}

/**
 * Reserve NPCs are off-stage: excluded from elections, appointments, and NPC simulation.
 * Retired figures are likewise ineligible.
 */
export function isEligibleForElectionOrAppointment(p: HumanNpcGuardInput): boolean {
  const status = p.activityStatus ?? "active";
  if (status === "reserve" || status === "retired") return false;
  return true;
}

export function figuresCountTowardSoftTarget(p: HumanNpcGuardInput): boolean {
  const status = p.activityStatus ?? "active";
  if (status === "reserve" || status === "retired") return false;
  // active humans, inactive humans (temp absence), and active NPCs all occupy a slot
  return status === "active" || status === "inactive";
}

/**
 * Throws if a proposed mutation would make a human NPC-controlled
 * or park a human in the NPC reserve.
 */
export function assertHumanNeverBecomesNpc(
  politician: HumanNpcGuardInput,
  next?: Partial<HumanNpcGuardInput>,
): void {
  const nextNpc = next?.isNpc ?? politician.isNpc;
  if (politician.isNpc === false && nextNpc === true) {
    throw new HumanBecomesNpcError();
  }
  if (nextNpc === true && politician.isNpc === false) {
    throw new HumanBecomesNpcError();
  }
  const nextStatus = (next?.activityStatus ?? politician.activityStatus ?? "active") as string;
  if (politician.isNpc === false && nextStatus === "reserve") {
    throw new HumanBecomesNpcError("Human-created politicians cannot enter NPC reserve");
  }
}

/** Deterministic ranking: large parties first, ordinary members first, then createdAt, then id. */
export function compareReserveCandidates(a: ReserveCandidateRank, b: ReserveCandidateRank): number {
  if (b.partyActiveNpcCount !== a.partyActiveNpcCount) {
    return b.partyActiveNpcCount - a.partyActiveNpcCount;
  }
  if (a.isOrdinaryMember !== b.isOrdinaryMember) {
    return a.isOrdinaryMember ? -1 : 1;
  }
  const t = a.createdAt.getTime() - b.createdAt.getTime();
  if (t !== 0) return t;
  return a.politicianId < b.politicianId ? -1 : a.politicianId > b.politicianId ? 1 : 0;
}

export async function acquirePopulationLock(db: PopulationDb): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(${POPULATION_ADVISORY_LOCK_KEY})`);
}

async function withPopulationLock<T>(db: PopulationDb, fn: (tx: PopulationDb) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await acquirePopulationLock(tx as unknown as PopulationDb);
    return fn(tx as unknown as PopulationDb);
  });
}

async function loadPolitician(db: PopulationDb, politicianId: string) {
  const rows = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
      fullName: politicians.fullName,
    })
    .from(politicians)
    .where(eq(politicians.id, politicianId))
    .limit(1);
  return rows[0] ?? null;
}

export async function countActivePoliticalFigures(db: PopulationDb): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(politicians)
    .where(inArray(politicians.activityStatus, ["active", "inactive"]));
  return Number(rows[0]?.value ?? 0);
}

export type PopulationInspection = {
  softActiveTarget: number;
  countedTowardTarget: number;
  deltaFromTarget: number;
  activeHumans: number;
  inactiveHumans: number;
  retiredHumans: number;
  activeNpcs: number;
  reserveNpcs: number;
  retiredNpcs: number;
  /** Should always be 0 — humans must never enter NPC reserve. */
  humansInReserve: number;
};

/** Read-only roster counts for admin. Never mutates; never converts humans to NPCs. */
export async function inspectPopulation(db: PopulationDb): Promise<PopulationInspection> {
  const rows = await db
    .select({
      isNpc: politicians.isNpc,
      activityStatus: politicians.activityStatus,
      n: count(),
    })
    .from(politicians)
    .groupBy(politicians.isNpc, politicians.activityStatus);

  const pick = (isNpc: boolean, status: string) =>
    Number(rows.find((r) => r.isNpc === isNpc && r.activityStatus === status)?.n ?? 0);

  const activeHumans = pick(false, "active");
  const inactiveHumans = pick(false, "inactive");
  const retiredHumans = pick(false, "retired");
  const activeNpcs = pick(true, "active");
  const reserveNpcs = pick(true, "reserve");
  const retiredNpcs = pick(true, "retired");
  const humansInReserve = pick(false, "reserve");
  const inactiveNpcs = pick(true, "inactive");
  const countedTowardTarget = activeHumans + inactiveHumans + activeNpcs + inactiveNpcs;

  return {
    softActiveTarget: WORLD_CONFIG.population.softActiveTarget,
    countedTowardTarget,
    deltaFromTarget: countedTowardTarget - WORLD_CONFIG.population.softActiveTarget,
    activeHumans,
    inactiveHumans,
    retiredHumans,
    activeNpcs,
    reserveNpcs,
    retiredNpcs,
    humansInReserve,
  };
}

async function existsRow(query: Promise<{ id: string }[]>): Promise<boolean> {
  const rows = await query;
  return Boolean(rows[0]);
}

/**
 * Never auto-reserve: President/Acting, Assembly members, cabinet, federal
 * judges, federal officeholders, party leaders/important officials, active
 * election candidates, pending institutional duties.
 */
export async function isProtectedFromReserve(
  db: PopulationDb,
  politicianId: string,
): Promise<boolean> {
  const pol = await loadPolitician(db, politicianId);
  if (!pol) return true;
  if (!pol.isNpc) return true;
  if (pol.activityStatus !== "active") return true;

  if (
    await existsRow(
      db
        .select({ id: officeHolders.id })
        .from(officeHolders)
        .where(and(eq(officeHolders.politicianId, politicianId), isNull(officeHolders.vacatedAt)))
        .limit(1),
    )
  ) {
    return true;
  }

  if (
    await existsRow(
      db
        .select({ id: assemblySeats.id })
        .from(assemblySeats)
        .where(and(eq(assemblySeats.politicianId, politicianId), isNull(assemblySeats.vacatedAt)))
        .limit(1),
    )
  ) {
    return true;
  }

  if (
    await existsRow(
      db
        .select({ id: cabinetAppointments.id })
        .from(cabinetAppointments)
        .where(
          and(eq(cabinetAppointments.politicianId, politicianId), isNull(cabinetAppointments.vacatedAt)),
        )
        .limit(1),
    )
  ) {
    return true;
  }

  if (
    await existsRow(
      db
        .select({ id: courtNominations.id })
        .from(courtNominations)
        .where(
          and(
            eq(courtNominations.nomineeId, politicianId),
            inArray(courtNominations.status, [...CONFIRMED_COURT_STATUSES, ...PENDING_COURT_STATUSES]),
          ),
        )
        .limit(1),
    )
  ) {
    return true;
  }

  if (
    await existsRow(
      db
        .select({ id: presidentialTerms.id })
        .from(presidentialTerms)
        .where(and(eq(presidentialTerms.politicianId, politicianId), isNull(presidentialTerms.endedAt)))
        .limit(1),
    )
  ) {
    return true;
  }

  const mem = await db
    .select({ role: partyMemberships.role })
    .from(partyMemberships)
    .where(and(eq(partyMemberships.politicianId, politicianId), isNull(partyMemberships.leftAt)))
    .limit(1);
  if (mem[0] && (PROTECTED_PARTY_ROLES as readonly string[]).includes(mem[0].role)) {
    return true;
  }

  const liveCandidacy = await db
    .select({ id: candidacies.id })
    .from(candidacies)
    .innerJoin(elections, eq(candidacies.electionId, elections.id))
    .where(
      and(
        eq(candidacies.politicianId, politicianId),
        isNull(candidacies.withdrewAt),
        inArray(elections.status, OPEN_ELECTION_STATUSES),
      ),
    )
    .limit(1);
  if (liveCandidacy[0]) return true;

  if (
    await existsRow(
      db
        .select({ id: bills.id })
        .from(bills)
        .where(and(eq(bills.introducedBy, politicianId), inArray(bills.status, OPEN_BILL_STATUSES)))
        .limit(1),
    )
  ) {
    return true;
  }

  if (
    await existsRow(
      db
        .select({ id: ministerialCensureMotions.id })
        .from(ministerialCensureMotions)
        .where(
          and(
            eq(ministerialCensureMotions.targetPoliticianId, politicianId),
            inArray(ministerialCensureMotions.status, OPEN_CENSURE_STATUSES),
          ),
        )
        .limit(1),
    )
  ) {
    return true;
  }

  const contest = await db
    .select({ id: partyLeadershipCandidacies.id })
    .from(partyLeadershipCandidacies)
    .innerJoin(
      partyLeadershipContests,
      eq(partyLeadershipCandidacies.contestId, partyLeadershipContests.id),
    )
    .where(
      and(
        eq(partyLeadershipCandidacies.politicianId, politicianId),
        inArray(partyLeadershipContests.status, OPEN_CONTEST_STATUSES),
      ),
    )
    .limit(1);
  if (contest[0]) return true;

  const chair = await db
    .select({ id: committeeMemberships.id })
    .from(committeeMemberships)
    .where(
      and(
        eq(committeeMemberships.politicianId, politicianId),
        isNull(committeeMemberships.leftAt),
        inArray(committeeMemberships.role, ["chair", "ranking"]),
      ),
    )
    .limit(1);
  if (chair[0]) return true;

  return false;
}

async function rankActiveNpcs(db: PopulationDb): Promise<ReserveCandidateRank[]> {
  const npcs = await db
    .select({
      id: politicians.id,
      createdAt: politicians.createdAt,
    })
    .from(politicians)
    .where(and(eq(politicians.isNpc, true), eq(politicians.activityStatus, "active")));

  if (npcs.length === 0) return [];

  const memberships = await db
    .select({
      politicianId: partyMemberships.politicianId,
      partyId: partyMemberships.partyId,
      role: partyMemberships.role,
    })
    .from(partyMemberships)
    .where(isNull(partyMemberships.leftAt));

  const memByPol = new Map<string, { partyId: string; role: string }>();
  const partyNpcCount = new Map<string, number>();
  const npcIds = new Set(npcs.map((n) => n.id));
  for (const m of memberships) {
    if (npcIds.has(m.politicianId)) {
      memByPol.set(m.politicianId, { partyId: m.partyId, role: m.role });
      partyNpcCount.set(m.partyId, (partyNpcCount.get(m.partyId) ?? 0) + 1);
    }
  }

  return npcs.map((n) => {
    const mem = memByPol.get(n.id);
    return {
      politicianId: n.id,
      partyActiveNpcCount: mem ? (partyNpcCount.get(mem.partyId) ?? 0) : 0,
      isOrdinaryMember: !mem || mem.role === "member",
      createdAt: n.createdAt,
    };
  });
}

/**
 * Deterministic selection of an eligible NPC to park in reserve.
 * Prefer non-officeholding ordinary members of larger parties; never random.
 */
export async function selectNpcForReserve(db: PopulationDb): Promise<string | null> {
  const ranked = await rankActiveNpcs(db);
  ranked.sort(compareReserveCandidates);
  for (const c of ranked) {
    if (await isProtectedFromReserve(db, c.politicianId)) continue;
    return c.politicianId;
  }
  return null;
}

async function moveNpcToReserve(
  db: PopulationDb,
  npcId: string,
  reason: string,
  relatedPoliticianId?: string,
): Promise<string | null> {
  const now = new Date();
  const [row] = await db
    .update(politicians)
    .set({
      activityStatus: "reserve",
      reservedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(politicians.id, npcId),
        eq(politicians.isNpc, true),
        eq(politicians.activityStatus, "active"),
      ),
    )
    .returning({ id: politicians.id, isNpc: politicians.isNpc });
  if (!row) return null;
  await db.insert(auditLog).values({
    eventType: "population.reserve",
    targetEntity: "politician",
    targetId: row.id,
    payload: { reason, relatedPoliticianId: relatedPoliticianId ?? null },
  });
  return row.id;
}

export async function restoreReserveNpc(db: PopulationDb): Promise<string | null> {
  const reserved = await db
    .select({
      id: politicians.id,
      reservedAt: politicians.reservedAt,
      createdAt: politicians.createdAt,
      isNpc: politicians.isNpc,
    })
    .from(politicians)
    .where(and(eq(politicians.isNpc, true), eq(politicians.activityStatus, "reserve")))
    .orderBy(asc(politicians.reservedAt), asc(politicians.createdAt), asc(politicians.id))
    .limit(1);
  const pick = reserved[0];
  if (!pick) return null;

  const now = new Date();
  const [row] = await db
    .update(politicians)
    .set({
      activityStatus: "active",
      reservedAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(politicians.id, pick.id),
        eq(politicians.isNpc, true),
        eq(politicians.activityStatus, "reserve"),
      ),
    )
    .returning({ id: politicians.id });
  if (!row) return null;

  await db.insert(auditLog).values({
    eventType: "population.restore",
    targetEntity: "politician",
    targetId: row.id,
    payload: { note: "Restored reserve NPC does not inherit human identity or office" },
  });
  return row.id;
}

async function alreadyAudited(
  db: PopulationDb,
  eventType: string,
  politicianId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(and(eq(auditLog.eventType, eventType), eq(auditLog.targetId, politicianId)))
    .limit(1);
  return Boolean(rows[0]);
}

async function reserveOneForHuman(db: PopulationDb, humanId: string): Promise<string | null> {
  const npcId = await selectNpcForReserve(db);
  if (!npcId) return null;
  return moveNpcToReserve(db, npcId, "human_character_slot", humanId);
}

export async function onHumanCharacterCreated(
  db: PopulationDb,
  opts: { accountId: string; politicianId: string },
): Promise<PopulationMove> {
  return withPopulationLock(db, async (tx) => {
    const pol = await loadPolitician(tx, opts.politicianId);
    if (!pol) throw new Error("Unknown politician");
    assertHumanNeverBecomesNpc(pol);
    if (pol.isNpc) {
      throw new HumanBecomesNpcError("NPC rows cannot be claimed as human-created characters");
    }

    await tx
      .update(politicians)
      .set({ activityStatus: "active", updatedAt: new Date() })
      .where(and(eq(politicians.id, opts.politicianId), eq(politicians.isNpc, false)));

    if (await alreadyAudited(tx, "population.human_created", opts.politicianId)) {
      return { reservedNpcId: null, restoredNpcId: null };
    }

    const reservedNpcId = await reserveOneForHuman(tx, opts.politicianId);
    await tx.insert(auditLog).values({
      eventType: "population.human_created",
      actorAccountId: opts.accountId,
      targetEntity: "politician",
      targetId: opts.politicianId,
      payload: {
        reservedNpcId,
        softActiveTarget: WORLD_CONFIG.population.softActiveTarget,
      },
    });
    return { reservedNpcId, restoredNpcId: null };
  });
}

async function vacateAssemblySeat(tx: PopulationDb, politicianId: string, now: Date) {
  const seats = await tx
    .select()
    .from(assemblySeats)
    .where(and(eq(assemblySeats.politicianId, politicianId), isNull(assemblySeats.vacatedAt)));
  for (const seat of seats) {
    if (seat.assumedAt) {
      await tx.insert(assemblySeatHistory).values({
        seatId: seat.id,
        politicianId,
        partyId: seat.partyId,
        assumedAt: seat.assumedAt,
        vacatedAt: now,
        vacancyReason: "human_retirement",
      });
    }
    await tx
      .update(assemblySeats)
      .set({
        politicianId: null,
        partyId: null,
        vacatedAt: now,
        updatedAt: now,
      })
      .where(eq(assemblySeats.id, seat.id));
  }
  if (seats.some((s) => s.partyId)) {
    const partyIds = [...new Set(seats.map((s) => s.partyId).filter((id): id is string => Boolean(id)))];
    for (const partyId of partyIds) {
      const seatCount = await tx
        .select({ value: count() })
        .from(assemblySeats)
        .where(and(eq(assemblySeats.partyId, partyId), isNull(assemblySeats.vacatedAt)));
      await tx
        .update(parties)
        .set({ assemblySeats: Number(seatCount[0]?.value ?? 0) })
        .where(eq(parties.id, partyId));
    }
  }
}

async function findConstitutionalActingSuccessor(
  tx: PopulationDb,
  vacatedPoliticianId: string,
): Promise<string | null> {
  const speakerOffice = await tx
    .select({ id: offices.id })
    .from(offices)
    .where(eq(offices.officeType, "assembly_speaker"))
    .limit(1);
  if (speakerOffice[0]) {
    const holder = await tx
      .select({ politicianId: officeHolders.politicianId })
      .from(officeHolders)
      .where(and(eq(officeHolders.officeId, speakerOffice[0].id), isNull(officeHolders.vacatedAt)))
      .limit(1);
    if (holder[0] && holder[0].politicianId !== vacatedPoliticianId) {
      return holder[0].politicianId;
    }
  }
  for (const portfolioId of PRESIDENTIAL_SUCCESSION_PORTFOLIOS) {
    const min = await tx
      .select({ politicianId: cabinetAppointments.politicianId })
      .from(cabinetAppointments)
      .where(
        and(eq(cabinetAppointments.portfolioId, portfolioId), isNull(cabinetAppointments.vacatedAt)),
      )
      .limit(1);
    if (min[0] && min[0].politicianId !== vacatedPoliticianId) {
      return min[0].politicianId;
    }
  }
  return null;
}

async function resolveOfficeVacancies(
  tx: PopulationDb,
  politicianId: string,
  reason: string,
): Promise<{ actingPresidentId: string | null }> {
  const now = new Date();

  const presidentOffice = await tx
    .select({ id: offices.id })
    .from(offices)
    .where(eq(offices.officeType, "president"))
    .limit(1);
  const livePres = presidentOffice[0]
    ? await tx
        .select({ id: officeHolders.id, politicianId: officeHolders.politicianId })
        .from(officeHolders)
        .where(
          and(eq(officeHolders.officeId, presidentOffice[0].id), isNull(officeHolders.vacatedAt)),
        )
        .limit(1)
    : [];
  const wasPresident = livePres[0]?.politicianId === politicianId;

  await vacateAssemblySeat(tx, politicianId, now);

  await tx
    .update(cabinetAppointments)
    .set({ vacatedAt: now, vacationReason: "resignation" })
    .where(
      and(eq(cabinetAppointments.politicianId, politicianId), isNull(cabinetAppointments.vacatedAt)),
    );

  await tx
    .update(officeHolders)
    .set({ vacatedAt: now })
    .where(and(eq(officeHolders.politicianId, politicianId), isNull(officeHolders.vacatedAt)));

  await tx
    .update(presidentialTerms)
    .set({ endedAt: now, endReason: reason })
    .where(and(eq(presidentialTerms.politicianId, politicianId), isNull(presidentialTerms.endedAt)));

  let actingPresidentId: string | null = null;
  if (wasPresident && presidentOffice[0]) {
    actingPresidentId = await findConstitutionalActingSuccessor(tx, politicianId);
    if (actingPresidentId) {
      await tx.insert(officeHolders).values({
        politicianId: actingPresidentId,
        officeId: presidentOffice[0].id,
        assumedAt: now,
        assumptionReason: "succession",
      });
      await tx.insert(presidentialTerms).values({
        politicianId: actingPresidentId,
        termIndex: 0,
        assumedAt: now,
        actingFor: politicianId,
      });
    }
  }

  return { actingPresidentId };
}

export async function onHumanCharacterRetired(
  db: PopulationDb,
  opts: { politicianId: string; reason: string },
): Promise<PopulationMove & { actingPresidentId: string | null }> {
  return withPopulationLock(db, async (tx) => {
    const pol = await loadPolitician(tx, opts.politicianId);
    if (!pol) throw new Error("Unknown politician");
    assertHumanNeverBecomesNpc(pol, { isNpc: false, activityStatus: "retired" });
    if (pol.isNpc) {
      throw new HumanBecomesNpcError("onHumanCharacterRetired applies only to human-created politicians");
    }

    const now = new Date();
    const [updated] = await tx
      .update(politicians)
      .set({
        activityStatus: "retired",
        retiredAt: now,
        updatedAt: now,
        isNpc: false,
      })
      .where(and(eq(politicians.id, opts.politicianId), eq(politicians.isNpc, false)))
      .returning({ id: politicians.id, isNpc: politicians.isNpc, activityStatus: politicians.activityStatus });
    if (!updated) throw new HumanBecomesNpcError("Failed to retire human character without NPC conversion");
    assertHumanNeverBecomesNpc(updated);

    await tx
      .update(accountOwnership)
      .set({ releasedAt: now, transferReason: opts.reason })
      .where(
        and(eq(accountOwnership.politicianId, opts.politicianId), isNull(accountOwnership.releasedAt)),
      );

    const vacancies = await resolveOfficeVacancies(tx, opts.politicianId, opts.reason);
    const restoredNpcId = await restoreReserveNpc(tx);

    await tx.insert(auditLog).values({
      eventType: "population.human_retired",
      targetEntity: "politician",
      targetId: opts.politicianId,
      payload: {
        reason: opts.reason,
        restoredNpcId,
        actingPresidentId: vacancies.actingPresidentId,
        note: "Restored NPC does not inherit human identity or office",
      },
    });

    return {
      reservedNpcId: null,
      restoredNpcId,
      actingPresidentId: vacancies.actingPresidentId,
    };
  });
}

export async function onHumanCharacterReactivated(
  db: PopulationDb,
  opts: { politicianId: string; accountId?: string },
): Promise<PopulationMove> {
  return withPopulationLock(db, async (tx) => {
    const pol = await loadPolitician(tx, opts.politicianId);
    if (!pol) throw new Error("Unknown politician");
    assertHumanNeverBecomesNpc(pol, { isNpc: false, activityStatus: "active" });
    if (pol.isNpc) {
      throw new HumanBecomesNpcError("Cannot reactivate an NPC as a human character");
    }

    const previous = pol.activityStatus;
    const now = new Date();
    await tx
      .update(politicians)
      .set({
        activityStatus: "active",
        retiredAt: null,
        updatedAt: now,
        isNpc: false,
      })
      .where(and(eq(politicians.id, opts.politicianId), eq(politicians.isNpc, false)));

    if (opts.accountId) {
      const other = await tx
        .select({ id: accountOwnership.id })
        .from(accountOwnership)
        .where(
          and(
            eq(accountOwnership.accountId, opts.accountId),
            isNull(accountOwnership.releasedAt),
            ne(accountOwnership.politicianId, opts.politicianId),
          ),
        )
        .limit(1);
      if (other[0]) {
        throw new Error("Account already has an active politician");
      }
      const live = await tx
        .select({ id: accountOwnership.id })
        .from(accountOwnership)
        .where(
          and(eq(accountOwnership.politicianId, opts.politicianId), isNull(accountOwnership.releasedAt)),
        )
        .limit(1);
      if (!live[0]) {
        await tx.insert(accountOwnership).values({
          accountId: opts.accountId,
          politicianId: opts.politicianId,
        });
      }
    }

    // Temp inactivity return: no population change. Permanent-leave return: may reserve.
    let reservedNpcId: string | null = null;
    if (previous === "retired") {
      reservedNpcId = await reserveOneForHuman(tx, opts.politicianId);
    }

    await tx.insert(auditLog).values({
      eventType: "population.human_reactivated",
      actorAccountId: opts.accountId ?? null,
      targetEntity: "politician",
      targetId: opts.politicianId,
      payload: {
        previousStatus: previous,
        reservedNpcId,
        officesRestored: false,
      },
    });

    return { reservedNpcId, restoredNpcId: null };
  });
}

/**
 * Logout / short absence. Explicitly does **not** reserve, restore, or
 * convert the character to an NPC.
 */
export async function onHumanTemporaryInactivity(
  db: PopulationDb,
  opts: { politicianId: string },
): Promise<void> {
  const pol = await loadPolitician(db, opts.politicianId);
  if (!pol) throw new Error("Unknown politician");
  assertHumanNeverBecomesNpc(pol, { isNpc: false, activityStatus: "inactive" });
  if (pol.isNpc) return;
  if (pol.activityStatus !== "active") return;
  await db
    .update(politicians)
    .set({ activityStatus: "inactive", updatedAt: new Date(), isNpc: false })
    .where(and(eq(politicians.id, opts.politicianId), eq(politicians.isNpc, false)));
}

function inactivityCutoff(realDays: number, now: Date, cumulativePausedMs = 0): Date {
  // Paused real time does not count toward inactivity windows.
  const paused = Number.isFinite(cumulativePausedMs) ? Math.max(0, cumulativePausedMs) : 0;
  return new Date(now.getTime() - realDays * 86_400_000 - paused);
}

async function readCumulativePausedMs(db: PopulationDb): Promise<number> {
  const rows = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const meta =
    rows[0]?.metadata && typeof rows[0].metadata === "object"
      ? (rows[0].metadata as Record<string, unknown>)
      : {};
  const stored =
    typeof meta.cumulativePausedMs === "number" && Number.isFinite(meta.cumulativePausedMs)
      ? meta.cumulativePausedMs
      : 0;
  // Include an in-progress pause so timers do not advance while frozen.
  if (meta.paused === true && typeof meta.pausedAt === "string") {
    const started = Date.parse(meta.pausedAt);
    if (Number.isFinite(started)) {
      return stored + Math.max(0, Date.now() - started);
    }
  }
  return stored;
}

type IdleHumanRow = {
  politicianId: string;
  accountId: string;
  activityStatus: PoliticianActivityStatus;
  lastLoginAt: Date | null;
  accountCreatedAt: Date;
};

async function listIdleOwnedHumans(
  db: PopulationDb,
  cutoff: Date,
): Promise<IdleHumanRow[]> {
  const rows = await db
    .select({
      politicianId: politicians.id,
      accountId: accounts.id,
      activityStatus: politicians.activityStatus,
      lastLoginAt: accounts.lastLoginAt,
      accountCreatedAt: accounts.createdAt,
    })
    .from(accountOwnership)
    .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
    .innerJoin(accounts, eq(accountOwnership.accountId, accounts.id))
    .where(
      and(
        isNull(accountOwnership.releasedAt),
        eq(politicians.isNpc, false),
        inArray(politicians.activityStatus, ["active", "inactive"]),
        isNull(accounts.deletedAt),
        sql`coalesce(${accounts.lastLoginAt}, ${accounts.createdAt}) < ${cutoff}`,
      ),
    )
    .limit(100);
  return rows;
}

/**
 * Worker hook: after `WORLD_CONFIG.population.inactivityNoticeRealDays` without login,
 * mark temporary inactivity (no population change) and notify the account once per window.
 * Never converts humans to NPCs.
 */
export async function processInactivityNotices(
  db: PopulationDb,
  now: Date = new Date(),
): Promise<{ noticed: number; markedInactive: number }> {
  const days = WORLD_CONFIG.population.inactivityNoticeRealDays;
  const pausedMs = await readCumulativePausedMs(db);
  const cutoff = inactivityCutoff(days, now, pausedMs);
  const idle = await listIdleOwnedHumans(db, cutoff);
  let noticed = 0;
  let markedInactive = 0;

  for (const row of idle) {
    assertHumanNeverBecomesNpc(
      { isNpc: false, activityStatus: row.activityStatus },
      { isNpc: false, activityStatus: "inactive" },
    );

    if (row.activityStatus === "active") {
      await onHumanTemporaryInactivity(db, { politicianId: row.politicianId });
      markedInactive += 1;
    }

    const recent = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.accountId, row.accountId),
          eq(notifications.type, "inactivity_notice"),
          sql`${notifications.createdAt} > ${cutoff}`,
        ),
      )
      .limit(1);
    if (recent[0]) continue;

    await db.insert(notifications).values({
      accountId: row.accountId,
      type: "inactivity_notice",
      payload: {
        politicianId: row.politicianId,
        noticeRealDays: days,
        retirementRealDays: WORLD_CONFIG.population.inactivityRetirementRealDays,
        message:
          "Your character has been marked inactive due to absence. Log in to return. " +
          "Extended absence may permanently retire the character (offices are not auto-restored).",
      },
    });
    await db.insert(auditLog).values({
      eventType: "population.inactivity_notice",
      actorAccountId: row.accountId,
      targetEntity: "politician",
      targetId: row.politicianId,
      payload: { noticeRealDays: days },
    });
    noticed += 1;
  }

  return { noticed, markedInactive };
}

/**
 * Worker hook: after `WORLD_CONFIG.population.inactivityRetirementRealDays` without login,
 * permanently retire the human character and restore a reserve NPC (never flip isNpc).
 */
export async function processInactivityRetirements(
  db: PopulationDb,
  now: Date = new Date(),
): Promise<{ retired: number }> {
  const days = WORLD_CONFIG.population.inactivityRetirementRealDays;
  const pausedMs = await readCumulativePausedMs(db);
  const cutoff = inactivityCutoff(days, now, pausedMs);
  const idle = await listIdleOwnedHumans(db, cutoff);
  let retired = 0;

  for (const row of idle) {
    assertHumanNeverBecomesNpc(
      { isNpc: false, activityStatus: row.activityStatus },
      { isNpc: false, activityStatus: "retired" },
    );
    try {
      await onHumanCharacterRetired(db, {
        politicianId: row.politicianId,
        reason: "inactivity_retirement",
      });
      await db.insert(notifications).values({
        accountId: row.accountId,
        type: "inactivity_retirement",
        payload: {
          politicianId: row.politicianId,
          retirementRealDays: days,
          message:
            "Your character was retired after extended inactivity. You may reactivate the original character later; offices are not auto-restored.",
        },
      });
      retired += 1;
    } catch (err) {
      await db.insert(auditLog).values({
        eventType: "population.inactivity_retirement_failed",
        actorAccountId: row.accountId,
        targetEntity: "politician",
        targetId: row.politicianId,
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  return { retired };
}
