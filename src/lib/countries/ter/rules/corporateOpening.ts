import type { CorporationType } from "@/lib/constants/corporations";
import { OPERATING_SECTOR_TYPES } from "@/lib/constants/corporations";
import { initializeEmployment, type EmploymentState } from "@/lib/labour/rules/employment";
import type snapshot from "../data/terena_provisional_economy_2028.json";
import type opening from "../data/terena_corporate_opening_2028.json";

export function terenaCorporateOpening(economy: typeof snapshot, assumptions: typeof opening) {
  const rows = economy.corporateCandidates.map((candidate) => {
    const leaders = assumptions.leaders.filter((leader) => leader.companyId === candidate.id);
    if (
      leaders.length !== 1 ||
      !(OPERATING_SECTOR_TYPES as readonly string[]).includes(candidate.sector) ||
      !Number.isSafeInteger(candidate.capitalTrn) ||
      candidate.capitalTrn <= 0 ||
      !Number.isSafeInteger(candidate.employees) ||
      candidate.employees <= 0 ||
      !economy.provinces.some((region) => region.id === candidate.provinceId)
    )
      throw new Error("Invalid Terena corporate opening input");
    return { ...candidate, leader: leaders[0], sector: candidate.sector as CorporationType };
  });
  if (
    rows.length !== 9 ||
    assumptions.leaders.length !== rows.length ||
    new Set(rows.map((r) => r.id)).size !== rows.length ||
    new Set(rows.map((r) => r.leader.name)).size !== rows.length ||
    new Set(rows.map((r) => r.leader.ticker)).size !== rows.length ||
    rows.reduce((sum, row) => sum + row.capitalTrn, 0) !== 2_280_000_000 ||
    rows.reduce((sum, row) => sum + row.employees, 0) !== 12_250
  )
    throw new Error("Terena corporate opening does not reconcile");
  if (
    assumptions.bank.charterType !== "retail" ||
    rows.find((row) => row.id === assumptions.bank.companyId)?.sector !== "financial"
  )
    throw new Error("Opening bank must be the explicitly calibrated financial company");
  return rows;
}

/** Transfer existing jobs from the background economy into explicit companies. */
export function allocateTerenaOpeningJobs(
  previous: EmploymentState,
  workers: number
): EmploymentState {
  if (
    !Number.isSafeInteger(workers) ||
    workers < 0 ||
    previous.corporateEmployed !== 0 ||
    workers > previous.backgroundEmployed ||
    previous.lastTurn > 1
  )
    throw new Error("Corporate opening requires an untouched opening employment stock");
  return initializeEmployment(
    previous.laborForce,
    previous.structuralRate,
    workers,
    previous.lastTurn
  );
}
