/**
 * Administrator overrides for in-game political offices (not account roles).
 * Allowed while the world is paused / awaiting launch. Does not advance the calendar.
 */
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../index";
import {
  accountOwnership,
  accounts,
  assemblySeats,
  auditLog,
  cabinetAppointments,
  ministerialPortfolios,
  officeHolders,
  offices,
  parties,
  partyMemberships,
  politicians,
} from "../schema";
import { requireAdmin, type StaffRole } from "./admin-authoritative";
import { ensureDefaultPortfolios } from "./executive-authoritative";

export type AdminActor = { id: string; username: string; role: string };

export type OfficeKind =
  | "assembly_seat"
  | "president"
  | "assembly_speaker"
  | "cabinet"
  | "party_role";

export type AdminAssignInput = {
  kind: OfficeKind;
  politicianId: string;
  /** Required for assembly_seat */
  seatId?: string;
  /** Required for cabinet */
  portfolioId?: string;
  /** Required for party_role */
  partyId?: string;
  role?: "leader" | "deputy" | "whip" | "spokesperson" | "member";
  reason: string;
  /** Explicit confirmation that displaced holders are accepted. */
  confirmDisplace: boolean;
  /** Allow president/minister dual office with explicit override. */
  overrideIncompatibility?: boolean;
};

function asStaff(actor: AdminActor): { id: string; username: string; role: StaffRole } {
  return { id: actor.id, username: actor.username, role: actor.role as StaffRole };
}

async function recountPartyAssemblySeats(db: Database, partyId: string | null | undefined) {
  if (!partyId) return;
  const counted = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assemblySeats)
    .where(and(eq(assemblySeats.partyId, partyId), isNull(assemblySeats.vacatedAt)));
  await db
    .update(parties)
    .set({ assemblySeats: counted[0]?.count ?? 0 })
    .where(eq(parties.id, partyId));
}

export async function searchPoliticiansForOfficeAdmin(
  db: Database,
  opts: { q?: string; limit?: number },
) {
  const q = (opts.q ?? "").trim();
  const limit = Math.min(40, Math.max(1, opts.limit ?? 20));
  if (q.length < 2) return [];

  const like = `%${q}%`;
  const rows = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
      homeConstituencyId: politicians.homeConstituencyId,
      username: accounts.username,
      partyShort: parties.shortName,
      partyCanonId: parties.canonId,
    })
    .from(politicians)
    .leftJoin(
      accountOwnership,
      and(eq(accountOwnership.politicianId, politicians.id), isNull(accountOwnership.releasedAt)),
    )
    .leftJoin(accounts, eq(accounts.id, accountOwnership.accountId))
    .leftJoin(
      partyMemberships,
      and(eq(partyMemberships.politicianId, politicians.id), isNull(partyMemberships.leftAt)),
    )
    .leftJoin(parties, eq(parties.id, partyMemberships.partyId))
    .where(
      or(
        ilike(politicians.fullName, like),
        ilike(politicians.slug, like),
        ilike(accounts.username, like),
        ilike(parties.shortName, like),
        ilike(parties.name, like),
        ilike(politicians.homeConstituencyId, like),
      ),
    )
    .orderBy(politicians.fullName)
    .limit(limit);

  return rows;
}

export async function getPoliticianOfficeSnapshot(db: Database, politicianId: string) {
  const [pol] = await db
    .select({
      id: politicians.id,
      fullName: politicians.fullName,
      slug: politicians.slug,
      isNpc: politicians.isNpc,
      homeConstituencyId: politicians.homeConstituencyId,
      portraitKey: politicians.portraitKey,
    })
    .from(politicians)
    .where(eq(politicians.id, politicianId))
    .limit(1);
  if (!pol) return null;

  const [ownership] = await db
    .select({ accountId: accounts.id, username: accounts.username })
    .from(accountOwnership)
    .innerJoin(accounts, eq(accounts.id, accountOwnership.accountId))
    .where(
      and(eq(accountOwnership.politicianId, politicianId), isNull(accountOwnership.releasedAt)),
    )
    .limit(1);

  const membership = await db
    .select({
      partyId: parties.id,
      partyName: parties.name,
      partyShort: parties.shortName,
      role: partyMemberships.role,
    })
    .from(partyMemberships)
    .innerJoin(parties, eq(parties.id, partyMemberships.partyId))
    .where(and(eq(partyMemberships.politicianId, politicianId), isNull(partyMemberships.leftAt)))
    .limit(1);

  const seats = await db
    .select({
      seatId: assemblySeats.id,
      constituencyId: assemblySeats.constituencyId,
      seatIndex: assemblySeats.seatIndex,
      partyId: assemblySeats.partyId,
    })
    .from(assemblySeats)
    .where(and(eq(assemblySeats.politicianId, politicianId), isNull(assemblySeats.vacatedAt)));

  const heldOffices = await db
    .select({
      holderId: officeHolders.id,
      officeType: offices.officeType,
      officeName: offices.name,
      assumedAt: officeHolders.assumedAt,
    })
    .from(officeHolders)
    .innerJoin(offices, eq(offices.id, officeHolders.officeId))
    .where(and(eq(officeHolders.politicianId, politicianId), isNull(officeHolders.vacatedAt)));

  const cabinet = await db
    .select({
      appointmentId: cabinetAppointments.id,
      portfolioId: cabinetAppointments.portfolioId,
      portfolioName: ministerialPortfolios.name,
      assumedAt: cabinetAppointments.assumedAt,
    })
    .from(cabinetAppointments)
    .innerJoin(
      ministerialPortfolios,
      eq(ministerialPortfolios.id, cabinetAppointments.portfolioId),
    )
    .where(
      and(
        eq(cabinetAppointments.politicianId, politicianId),
        isNull(cabinetAppointments.vacatedAt),
      ),
    );

  const portfolios = await db
    .select({ id: ministerialPortfolios.id, name: ministerialPortfolios.name })
    .from(ministerialPortfolios)
    .orderBy(ministerialPortfolios.sortOrder);

  return {
    politician: pol,
    account: ownership ?? null,
    membership: membership[0] ?? null,
    assemblySeats: seats,
    constitutionalOffices: heldOffices,
    cabinet,
    portfolios,
  };
}

async function getOfficeByType(db: Database, officeType: string) {
  const [row] = await db
    .select()
    .from(offices)
    .where(eq(offices.officeType, officeType))
    .limit(1);
  return row ?? null;
}

export async function adminAssignPoliticalOffice(
  db: Database,
  actor: AdminActor,
  input: AdminAssignInput,
) {
  requireAdmin(asStaff(actor));
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return { ok: false as const, error: "A short reason is required for the audit log." };
  }
  if (!input.confirmDisplace) {
    return {
      ok: false as const,
      error: "confirmDisplace must be true after reviewing who would be displaced.",
    };
  }

  const [pol] = await db
    .select({ id: politicians.id, fullName: politicians.fullName })
    .from(politicians)
    .where(eq(politicians.id, input.politicianId))
    .limit(1);
  if (!pol) return { ok: false as const, error: "Politician not found" };

  const now = new Date();
  const displaced: Array<{ kind: string; holderName: string | null; detail: string }> = [];

  if (input.kind === "assembly_seat") {
    if (!input.seatId) return { ok: false as const, error: "seatId required" };
    const [seat] = await db
      .select()
      .from(assemblySeats)
      .where(eq(assemblySeats.id, input.seatId))
      .limit(1);
    if (!seat) return { ok: false as const, error: "Unknown Assembly seat" };

    const [mem] = await db
      .select({ partyId: partyMemberships.partyId })
      .from(partyMemberships)
      .where(
        and(
          eq(partyMemberships.politicianId, input.politicianId),
          isNull(partyMemberships.leftAt),
        ),
      )
      .limit(1);

    // Vacate other live seats held by this politician (do not change home constituency).
    const otherSeats = await db
      .select()
      .from(assemblySeats)
      .where(
        and(eq(assemblySeats.politicianId, input.politicianId), isNull(assemblySeats.vacatedAt)),
      );
    for (const s of otherSeats) {
      if (s.id === seat.id) continue;
      displaced.push({
        kind: "assembly_seat",
        holderName: pol.fullName,
        detail: `Vacating prior seat ${s.id}`,
      });
      await db
        .update(assemblySeats)
        .set({
          politicianId: null,
          partyId: null,
          vacatedAt: now,
          updatedAt: now,
        })
        .where(eq(assemblySeats.id, s.id));
      await recountPartyAssemblySeats(db, s.partyId);
    }

    if (seat.politicianId && seat.politicianId !== input.politicianId) {
      const [prev] = await db
        .select({ fullName: politicians.fullName })
        .from(politicians)
        .where(eq(politicians.id, seat.politicianId))
        .limit(1);
      displaced.push({
        kind: "assembly_seat",
        holderName: prev?.fullName ?? null,
        detail: `Seat ${seat.id} currently held`,
      });
    }

    const prevPartyId = seat.partyId;
    await db
      .update(assemblySeats)
      .set({
        politicianId: input.politicianId,
        partyId: mem?.partyId ?? null,
        assumedAt: now,
        vacatedAt: null,
        updatedAt: now,
      })
      .where(eq(assemblySeats.id, seat.id));
    await recountPartyAssemblySeats(db, prevPartyId);
    await recountPartyAssemblySeats(db, mem?.partyId);

    await db.insert(auditLog).values({
      eventType: "admin_office_assign_assembly_seat",
      actorAccountId: actor.id,
      targetEntity: "politician",
      targetId: input.politicianId,
      payload: {
        seatId: seat.id,
        constituencyId: seat.constituencyId,
        reason,
        displaced,
        homeConstituencyUnchanged: true,
      },
    });
    return { ok: true as const, displaced };
  }

  if (input.kind === "president" || input.kind === "assembly_speaker") {
    const officeType = input.kind === "president" ? "president" : "assembly_speaker";
    const office = await getOfficeByType(db, officeType);
    if (!office) return { ok: false as const, error: `Office ${officeType} is not seeded` };

    if (input.kind === "president" && !input.overrideIncompatibility) {
      const liveCabinet = await db
        .select({ id: cabinetAppointments.id })
        .from(cabinetAppointments)
        .where(
          and(
            eq(cabinetAppointments.politicianId, input.politicianId),
            isNull(cabinetAppointments.vacatedAt),
          ),
        )
        .limit(1);
      if (liveCabinet[0]) {
        return {
          ok: false as const,
          error:
            "This politician holds a ministerial portfolio. Set overrideIncompatibility to assign the Presidency anyway (ministerial seats should be vacated separately).",
        };
      }
    }

    const live = await db
      .select({
        id: officeHolders.id,
        politicianId: officeHolders.politicianId,
      })
      .from(officeHolders)
      .where(and(eq(officeHolders.officeId, office.id), isNull(officeHolders.vacatedAt)));
    for (const row of live) {
      const [holder] = await db
        .select({ fullName: politicians.fullName })
        .from(politicians)
        .where(eq(politicians.id, row.politicianId))
        .limit(1);
      displaced.push({
        kind: officeType,
        holderName: holder?.fullName ?? null,
        detail: "Vacating live constitutional officeholder",
      });
      await db
        .update(officeHolders)
        .set({ vacatedAt: now })
        .where(eq(officeHolders.id, row.id));
    }

    await db.insert(officeHolders).values({
      politicianId: input.politicianId,
      officeId: office.id,
      assumedAt: now,
      assumptionReason: "admin_assignment",
    });

    await db.insert(auditLog).values({
      eventType: `admin_office_assign_${officeType}`,
      actorAccountId: actor.id,
      targetEntity: "politician",
      targetId: input.politicianId,
      payload: { officeType, reason, displaced, overrideIncompatibility: Boolean(input.overrideIncompatibility) },
    });
    return { ok: true as const, displaced };
  }

  if (input.kind === "cabinet") {
    if (!input.portfolioId) return { ok: false as const, error: "portfolioId required" };
    await ensureDefaultPortfolios(db);
    const [portfolio] = await db
      .select()
      .from(ministerialPortfolios)
      .where(eq(ministerialPortfolios.id, input.portfolioId))
      .limit(1);
    if (!portfolio) return { ok: false as const, error: "Unknown portfolio" };

    const presidentOffice = await getOfficeByType(db, "president");
    if (presidentOffice && !input.overrideIncompatibility) {
      const [isPresident] = await db
        .select({ id: officeHolders.id })
        .from(officeHolders)
        .where(
          and(
            eq(officeHolders.officeId, presidentOffice.id),
            eq(officeHolders.politicianId, input.politicianId),
            isNull(officeHolders.vacatedAt),
          ),
        )
        .limit(1);
      if (isPresident) {
        return {
          ok: false as const,
          error:
            "Sitting President cannot hold a ministerial portfolio without overrideIncompatibility.",
        };
      }
    }

    const livePortfolio = await db
      .select()
      .from(cabinetAppointments)
      .where(
        and(
          eq(cabinetAppointments.portfolioId, input.portfolioId),
          isNull(cabinetAppointments.vacatedAt),
        ),
      )
      .limit(1);
    if (livePortfolio[0]) {
      const [holder] = await db
        .select({ fullName: politicians.fullName })
        .from(politicians)
        .where(eq(politicians.id, livePortfolio[0].politicianId))
        .limit(1);
      displaced.push({
        kind: "cabinet",
        holderName: holder?.fullName ?? null,
        detail: `Portfolio ${input.portfolioId}`,
      });
      await db
        .update(cabinetAppointments)
        .set({ vacatedAt: now, vacationReason: "dismissal" })
        .where(eq(cabinetAppointments.id, livePortfolio[0].id));
    }

    const other = await db
      .select()
      .from(cabinetAppointments)
      .where(
        and(
          eq(cabinetAppointments.politicianId, input.politicianId),
          isNull(cabinetAppointments.vacatedAt),
        ),
      );
    for (const row of other) {
      displaced.push({
        kind: "cabinet",
        holderName: pol.fullName,
        detail: `Vacating prior portfolio ${row.portfolioId}`,
      });
      await db
        .update(cabinetAppointments)
        .set({ vacatedAt: now, vacationReason: "resignation" })
        .where(eq(cabinetAppointments.id, row.id));
    }

    // AppointedBy: prefer sitting president, else self (admin correction).
    let appointedBy = input.politicianId;
    if (presidentOffice) {
      const [pres] = await db
        .select({ politicianId: officeHolders.politicianId })
        .from(officeHolders)
        .where(and(eq(officeHolders.officeId, presidentOffice.id), isNull(officeHolders.vacatedAt)))
        .limit(1);
      if (pres) appointedBy = pres.politicianId;
    }

    await db.insert(cabinetAppointments).values({
      portfolioId: input.portfolioId,
      politicianId: input.politicianId,
      appointedBy,
      assumedAt: now,
    });

    await db.insert(auditLog).values({
      eventType: "admin_office_assign_cabinet",
      actorAccountId: actor.id,
      targetEntity: "politician",
      targetId: input.politicianId,
      payload: {
        portfolioId: input.portfolioId,
        reason,
        displaced,
        overrideIncompatibility: Boolean(input.overrideIncompatibility),
      },
    });
    return { ok: true as const, displaced };
  }

  if (input.kind === "party_role") {
    if (!input.partyId || !input.role) {
      return { ok: false as const, error: "partyId and role required" };
    }
    const [mem] = await db
      .select()
      .from(partyMemberships)
      .where(
        and(
          eq(partyMemberships.partyId, input.partyId),
          eq(partyMemberships.politicianId, input.politicianId),
          isNull(partyMemberships.leftAt),
        ),
      )
      .limit(1);
    if (!mem) {
      return { ok: false as const, error: "Politician is not an active member of that party" };
    }

    if (input.role === "leader") {
      const leaders = await db
        .select({
          id: partyMemberships.id,
          politicianId: partyMemberships.politicianId,
        })
        .from(partyMemberships)
        .where(
          and(
            eq(partyMemberships.partyId, input.partyId),
            eq(partyMemberships.role, "leader"),
            isNull(partyMemberships.leftAt),
          ),
        );
      for (const row of leaders) {
        if (row.politicianId === input.politicianId) continue;
        const [holder] = await db
          .select({ fullName: politicians.fullName })
          .from(politicians)
          .where(eq(politicians.id, row.politicianId))
          .limit(1);
        displaced.push({
          kind: "party_role",
          holderName: holder?.fullName ?? null,
          detail: "Demoting sitting leader to member",
        });
        await db
          .update(partyMemberships)
          .set({ role: "member" })
          .where(eq(partyMemberships.id, row.id));
      }
    }

    await db
      .update(partyMemberships)
      .set({ role: input.role })
      .where(eq(partyMemberships.id, mem.id));

    await db.insert(auditLog).values({
      eventType: "admin_office_assign_party_role",
      actorAccountId: actor.id,
      targetEntity: "politician",
      targetId: input.politicianId,
      payload: { partyId: input.partyId, role: input.role, reason, displaced },
    });
    return { ok: true as const, displaced };
  }

  return { ok: false as const, error: "Unsupported office kind" };
}

export async function adminRemovePoliticalOffice(
  db: Database,
  actor: AdminActor,
  input: {
    kind: OfficeKind;
    politicianId: string;
    seatId?: string;
    portfolioId?: string;
    reason: string;
    confirmDisplace: boolean;
  },
) {
  requireAdmin(asStaff(actor));
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return { ok: false as const, error: "A short reason is required for the audit log." };
  }
  if (!input.confirmDisplace) {
    return { ok: false as const, error: "confirmDisplace must be true." };
  }
  const now = new Date();

  if (input.kind === "assembly_seat") {
    if (!input.seatId) return { ok: false as const, error: "seatId required" };
    const [seat] = await db
      .select()
      .from(assemblySeats)
      .where(
        and(
          eq(assemblySeats.id, input.seatId),
          eq(assemblySeats.politicianId, input.politicianId),
          isNull(assemblySeats.vacatedAt),
        ),
      )
      .limit(1);
    if (!seat) return { ok: false as const, error: "Live seat assignment not found" };
    const partyId = seat.partyId;
    await db
      .update(assemblySeats)
      .set({
        politicianId: null,
        partyId: null,
        vacatedAt: now,
        updatedAt: now,
      })
      .where(eq(assemblySeats.id, seat.id));
    await recountPartyAssemblySeats(db, partyId);
    await db.insert(auditLog).values({
      eventType: "admin_office_remove_assembly_seat",
      actorAccountId: actor.id,
      targetEntity: "politician",
      targetId: input.politicianId,
      payload: { seatId: seat.id, constituencyId: seat.constituencyId, reason },
    });
    return { ok: true as const };
  }

  if (input.kind === "cabinet") {
    if (!input.portfolioId) return { ok: false as const, error: "portfolioId required" };
    const [live] = await db
      .select()
      .from(cabinetAppointments)
      .where(
        and(
          eq(cabinetAppointments.portfolioId, input.portfolioId),
          eq(cabinetAppointments.politicianId, input.politicianId),
          isNull(cabinetAppointments.vacatedAt),
        ),
      )
      .limit(1);
    if (!live) return { ok: false as const, error: "Live cabinet appointment not found" };
    await db
      .update(cabinetAppointments)
      .set({ vacatedAt: now, vacationReason: "dismissal" })
      .where(eq(cabinetAppointments.id, live.id));
    await db.insert(auditLog).values({
      eventType: "admin_office_remove_cabinet",
      actorAccountId: actor.id,
      targetEntity: "politician",
      targetId: input.politicianId,
      payload: { portfolioId: input.portfolioId, reason },
    });
    return { ok: true as const };
  }

  if (input.kind === "president" || input.kind === "assembly_speaker") {
    const officeType = input.kind === "president" ? "president" : "assembly_speaker";
    const office = await getOfficeByType(db, officeType);
    if (!office) return { ok: false as const, error: `Office ${officeType} is not seeded` };
    const live = await db
      .select()
      .from(officeHolders)
      .where(
        and(
          eq(officeHolders.officeId, office.id),
          eq(officeHolders.politicianId, input.politicianId),
          isNull(officeHolders.vacatedAt),
        ),
      );
    if (!live.length) return { ok: false as const, error: "Live officeholder not found" };
    for (const row of live) {
      await db.update(officeHolders).set({ vacatedAt: now }).where(eq(officeHolders.id, row.id));
    }
    await db.insert(auditLog).values({
      eventType: `admin_office_remove_${officeType}`,
      actorAccountId: actor.id,
      targetEntity: "politician",
      targetId: input.politicianId,
      payload: { officeType, reason },
    });
    return { ok: true as const };
  }

  return { ok: false as const, error: "Unsupported remove kind (use party role assign to demote)" };
}

export async function listVacantAssemblySeats(db: Database, constituencyId?: string) {
  const rows = await db
    .select({
      seatId: assemblySeats.id,
      constituencyId: assemblySeats.constituencyId,
      seatIndex: assemblySeats.seatIndex,
    })
    .from(assemblySeats)
    .where(
      constituencyId
        ? and(isNull(assemblySeats.politicianId), eq(assemblySeats.constituencyId, constituencyId))
        : isNull(assemblySeats.politicianId),
    )
    .orderBy(assemblySeats.constituencyId, assemblySeats.seatIndex)
    .limit(80);
  return rows;
}

export async function listRecentAdminOfficeAudit(db: Database, limit = 20) {
  return db
    .select({
      id: auditLog.id,
      eventType: auditLog.eventType,
      targetEntity: auditLog.targetEntity,
      targetId: auditLog.targetId,
      payload: auditLog.payload,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .where(ilike(auditLog.eventType, "admin_office_%"))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit);
}
