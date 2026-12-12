/**
 * Additive, idempotent repair for canonical starting officeholders.
 * Appoints missing ministers / ensures president & speaker without inventing
 * figures or displacing legitimate live appointments.
 */
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../index";
import { cabinetAppointments, offices, officeHolders, politicians } from "../schema";
import { CANON_FIGURES } from "@lorsain/content/starting-figures";
import {
  ensureDefaultPortfolios,
  resolveCanonPortfolioId,
} from "./executive-authoritative";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export type OfficeholderAuditRow = {
  officeName: string;
  basis: string;
  intendedCanonId: string | null;
  intendedName: string | null;
  currentHolderName: string | null;
  currentHolderId: string | null;
  vacancy: boolean;
  vacancyReason: string | null;
  fillProcedure: string;
  procedureAccessible: boolean;
  repaired?: boolean;
};

function ministerRoles() {
  const out: Array<{ canonId: string; name: string; portfolioId: string }> = [];
  for (const fig of CANON_FIGURES) {
    for (const role of fig.roles ?? []) {
      if (role.type !== "minister") continue;
      const portfolioRaw =
        (role as { portfolio?: string; portfolio_id?: string }).portfolio ??
        (role as { portfolio_id?: string }).portfolio_id ??
        null;
      const portfolioId = resolveCanonPortfolioId(portfolioRaw);
      if (!portfolioId) continue;
      out.push({ canonId: fig.id, name: fig.name, portfolioId });
    }
  }
  return out;
}

export async function repairCanonicalCabinetAppointments(db: Database): Promise<{
  appointed: number;
  skippedLive: number;
  missingPolitician: number;
  rows: OfficeholderAuditRow[];
}> {
  await ensureDefaultPortfolios(db);
  const assumedAt = new Date(`${SCENARIO_START_DATE}T12:00:00.000Z`);
  let appointed = 0;
  let skippedLive = 0;
  let missingPolitician = 0;
  const rows: OfficeholderAuditRow[] = [];

  const presidentFig = CANON_FIGURES.find((f) => f.roles?.some((r) => r.type === "president"));
  let appointingPresidentId: string | null = null;
  if (presidentFig) {
    const [pres] = await db
      .select({ id: politicians.id })
      .from(politicians)
      .where(eq(politicians.canonSeedId, presidentFig.id))
      .limit(1);
    appointingPresidentId = pres?.id ?? null;
  }

  for (const m of ministerRoles()) {
    const [pol] = await db
      .select({ id: politicians.id, fullName: politicians.fullName })
      .from(politicians)
      .where(eq(politicians.canonSeedId, m.canonId))
      .limit(1);

    const live = await db
      .select({
        appointmentId: cabinetAppointments.id,
        politicianId: cabinetAppointments.politicianId,
      })
      .from(cabinetAppointments)
      .where(
        and(eq(cabinetAppointments.portfolioId, m.portfolioId), isNull(cabinetAppointments.vacatedAt)),
      )
      .limit(1);

    if (live[0]) {
      skippedLive += 1;
      const [holder] = await db
        .select({ fullName: politicians.fullName })
        .from(politicians)
        .where(eq(politicians.id, live[0].politicianId))
        .limit(1);
      rows.push({
        officeName: `Cabinet · ${m.portfolioId}`,
        basis: "Canonical starting figures (minister role)",
        intendedCanonId: m.canonId,
        intendedName: m.name,
        currentHolderName: holder?.fullName ?? null,
        currentHolderId: live[0].politicianId,
        vacancy: false,
        vacancyReason: null,
        fillProcedure: "Presidential appointment / dismissal",
        procedureAccessible: true,
      });
      continue;
    }

    if (!pol) {
      missingPolitician += 1;
      rows.push({
        officeName: `Cabinet · ${m.portfolioId}`,
        basis: "Canonical starting figures (minister role)",
        intendedCanonId: m.canonId,
        intendedName: m.name,
        currentHolderName: null,
        currentHolderId: null,
        vacancy: true,
        vacancyReason: "Canonical politician not present in database",
        fillProcedure: "Re-run canon seed / repair after politicians exist",
        procedureAccessible: false,
      });
      continue;
    }

    if (!appointingPresidentId) {
      rows.push({
        officeName: `Cabinet · ${m.portfolioId}`,
        basis: "Canonical starting figures (minister role)",
        intendedCanonId: m.canonId,
        intendedName: m.name,
        currentHolderName: null,
        currentHolderId: null,
        vacancy: true,
        vacancyReason: "President record missing; cannot satisfy appointed_by constraint",
        fillProcedure: "Repair president officeholder, then re-run cabinet repair",
        procedureAccessible: false,
      });
      continue;
    }

    await db.insert(cabinetAppointments).values({
      portfolioId: m.portfolioId,
      politicianId: pol.id,
      assumedAt,
      appointedBy: appointingPresidentId,
    });
    appointed += 1;
    rows.push({
      officeName: `Cabinet · ${m.portfolioId}`,
      basis: "Canonical starting figures (minister role)",
      intendedCanonId: m.canonId,
      intendedName: m.name,
      currentHolderName: pol.fullName,
      currentHolderId: pol.id,
      vacancy: false,
      vacancyReason: null,
      fillProcedure: "Presidential appointment / dismissal",
      procedureAccessible: true,
      repaired: true,
    });
  }

  return { appointed, skippedLive, missingPolitician, rows };
}

export async function ensureCanonicalExecutiveHolders(db: Database): Promise<{
  presidentRepaired: boolean;
  speakerRepaired: boolean;
}> {
  const assumedAt = new Date(`${SCENARIO_START_DATE}T12:00:00.000Z`);
  let presidentRepaired = false;
  let speakerRepaired = false;

  async function ensure(officeType: string, roleType: string) {
    const fig = CANON_FIGURES.find((f) => f.roles?.some((r) => r.type === roleType));
    if (!fig) return false;
    const [off] = await db
      .select({ id: offices.id })
      .from(offices)
      .where(eq(offices.officeType, officeType))
      .limit(1);
    if (!off) return false;
    const live = await db
      .select({ id: officeHolders.id })
      .from(officeHolders)
      .where(and(eq(officeHolders.officeId, off.id), isNull(officeHolders.vacatedAt)))
      .limit(1);
    if (live[0]) return false;
    const [pol] = await db
      .select({ id: politicians.id })
      .from(politicians)
      .where(eq(politicians.canonSeedId, fig.id))
      .limit(1);
    if (!pol) return false;
    await db.insert(officeHolders).values({
      politicianId: pol.id,
      officeId: off.id,
      assumedAt,
      assumptionReason: "canon_repair",
    });
    return true;
  }

  presidentRepaired = await ensure("president", "president");
  speakerRepaired = await ensure("assembly_speaker", "assembly_speaker");
  return { presidentRepaired, speakerRepaired };
}
