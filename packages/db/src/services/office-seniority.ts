/**
 * Resolve all current Terena offices for a politician and map to career seniority.
 */
import { and, eq, isNull } from "drizzle-orm";
import { maxOfficeSeniority, type TerenaOfficeSeniority } from "@lorsain/sim-core";
import type { Database } from "../index";
import {
  assemblySeats,
  cabinetAppointments,
  officeHolders,
  offices,
  partyMemberships,
  presidentialTerms,
} from "../schema";

export type ResolvedOffices = {
  politicianId: string;
  offices: TerenaOfficeSeniority[];
  highest: TerenaOfficeSeniority;
  details: {
    assemblySeatId?: string;
    partyRole?: string | null;
    factionRole?: string | null;
    portfolioId?: string | null;
    isSpeaker?: boolean;
    isPresident?: boolean;
  };
};

function partyRoleToSeniority(role: string | null | undefined): TerenaOfficeSeniority | null {
  if (!role) return null;
  const r = role.toLowerCase();
  if (r === "leader") return "party_leader";
  if (r === "deputy" || r === "whip" || r === "spokesperson" || r === "officer") {
    return "party_officer";
  }
  return null;
}

export async function resolvePoliticianOffices(
  db: Database,
  politicianId: string,
): Promise<ResolvedOffices> {
  const found: TerenaOfficeSeniority[] = [];
  const details: ResolvedOffices["details"] = {};

  const seat = await db
    .select({ id: assemblySeats.id })
    .from(assemblySeats)
    .where(and(eq(assemblySeats.politicianId, politicianId), isNull(assemblySeats.vacatedAt)))
    .limit(1);
  if (seat[0]) {
    found.push("assembly");
    details.assemblySeatId = seat[0].id;
  }

  const mem = await db
    .select({
      role: partyMemberships.role,
      factionId: partyMemberships.factionId,
    })
    .from(partyMemberships)
    .where(and(eq(partyMemberships.politicianId, politicianId), isNull(partyMemberships.leftAt)))
    .limit(1);
  if (mem[0]) {
    details.partyRole = mem[0].role;
    const pr = partyRoleToSeniority(mem[0].role);
    if (pr) found.push(pr);
    // Caucus chair is not a separate schema column yet; party role "caucus_chair"
    // / membership annotations may appear as role strings.
    const roleLower = (mem[0].role ?? "").toLowerCase();
    if (roleLower === "caucus_leader" || roleLower === "faction_leader" || roleLower === "caucus_chair") {
      found.push("caucus_leader");
      details.factionRole = "leader";
    } else if (roleLower === "caucus_officer" || roleLower === "faction_officer") {
      found.push("caucus_officer");
      details.factionRole = "officer";
    } else if (mem[0].factionId) {
      details.factionRole = "member";
    }
  }

  const [cabinet] = await db
    .select({ portfolioId: cabinetAppointments.portfolioId })
    .from(cabinetAppointments)
    .where(
      and(eq(cabinetAppointments.politicianId, politicianId), isNull(cabinetAppointments.vacatedAt)),
    )
    .limit(1);
  if (cabinet) {
    found.push("minister");
    details.portfolioId = cabinet.portfolioId;
  }

  const held = await db
    .select({
      officeType: offices.officeType,
      name: offices.name,
    })
    .from(officeHolders)
    .innerJoin(offices, eq(officeHolders.officeId, offices.id))
    .where(and(eq(officeHolders.politicianId, politicianId), isNull(officeHolders.vacatedAt)));

  for (const h of held) {
    const t = (h.officeType ?? "").toLowerCase();
    const n = (h.name ?? "").toLowerCase();
    if (t === "president" || n.includes("president")) {
      found.push("president");
      details.isPresident = true;
    } else if (t === "speaker" || n.includes("speaker")) {
      found.push("speaker");
      details.isSpeaker = true;
    } else if (t.includes("minister") || n.includes("minister")) {
      if (!found.includes("minister")) found.push("minister");
    }
  }

  // Live presidential term occupancy
  const [term] = await db
    .select({ politicianId: presidentialTerms.politicianId })
    .from(presidentialTerms)
    .where(
      and(
        eq(presidentialTerms.politicianId, politicianId),
        isNull(presidentialTerms.endedAt),
      ),
    )
    .limit(1);
  if (term) {
    found.push("president");
    details.isPresident = true;
  }

  const unique = [...new Set(found)];
  const highest = unique.length ? maxOfficeSeniority(unique) : ("none" as const);
  return { politicianId, offices: unique, highest, details };
}

/** Compatibility wrapper for monthly NPC pass. */
export async function resolveOfficeSeniority(
  db: Database,
  politicianId: string,
): Promise<TerenaOfficeSeniority> {
  const r = await resolvePoliticianOffices(db, politicianId);
  return r.highest;
}
