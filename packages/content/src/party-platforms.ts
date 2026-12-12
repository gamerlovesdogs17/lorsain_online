/**
 * Canonical default party platforms (−1..1 by ISS_*).
 * Derived from each party's documented political position.
 */
import { CANON_ISSUES } from "./issues";
import { CANON_PARTIES } from "./parties";

/** Base ideology templates by party. Values are −1..1. */
const PARTY_ISSUE_TEMPLATES: Record<string, Record<string, number>> = {
  PARTY_LAB: {
    ISS_LABOR: 0.72,
    ISS_WELFARE: 0.68,
    ISS_OWNERSHIP: 0.45,
    ISS_TRADE: 0.1,
    ISS_HOUSING: 0.55,
    ISS_CLIMATE: 0.48,
    ISS_LIBERTY: 0.25,
    ISS_IMMIGRATION: 0.2,
    ISS_POLICING: -0.15,
    ISS_DECENT: 0.1,
    ISS_EXEC: -0.2,
    ISS_REFORM: 0.35,
    ISS_CONCORD: 0.4,
    ISS_VASKARA: -0.1,
    ISS_DEFENSE: -0.05,
    ISS_COURTS: 0.15,
  },
  PARTY_NU: {
    ISS_LABOR: -0.45,
    ISS_WELFARE: -0.35,
    ISS_OWNERSHIP: -0.55,
    ISS_TRADE: 0.35,
    ISS_HOUSING: -0.1,
    ISS_CLIMATE: -0.25,
    ISS_LIBERTY: -0.15,
    ISS_IMMIGRATION: -0.45,
    ISS_POLICING: 0.55,
    ISS_DECENT: -0.15,
    ISS_EXEC: 0.25,
    ISS_REFORM: -0.1,
    ISS_CONCORD: 0.15,
    ISS_VASKARA: 0.35,
    ISS_DEFENSE: 0.5,
    ISS_COURTS: -0.05,
  },
  PARTY_CR: {
    ISS_LABOR: 0.05,
    ISS_WELFARE: 0.1,
    ISS_OWNERSHIP: -0.2,
    ISS_TRADE: 0.45,
    ISS_HOUSING: 0.65,
    ISS_CLIMATE: 0.35,
    ISS_LIBERTY: 0.55,
    ISS_IMMIGRATION: 0.25,
    ISS_POLICING: -0.05,
    ISS_DECENT: 0.2,
    ISS_EXEC: -0.35,
    ISS_REFORM: 0.75,
    ISS_CONCORD: 0.55,
    ISS_VASKARA: -0.05,
    ISS_DEFENSE: 0.05,
    ISS_COURTS: 0.4,
  },
  PARTY_GRN: {
    ISS_LABOR: 0.4,
    ISS_WELFARE: 0.5,
    ISS_OWNERSHIP: 0.35,
    ISS_TRADE: -0.1,
    ISS_HOUSING: 0.45,
    ISS_CLIMATE: 0.9,
    ISS_LIBERTY: 0.45,
    ISS_IMMIGRATION: 0.4,
    ISS_POLICING: -0.25,
    ISS_DECENT: 0.35,
    ISS_EXEC: -0.3,
    ISS_REFORM: 0.5,
    ISS_CONCORD: 0.6,
    ISS_VASKARA: -0.2,
    ISS_DEFENSE: -0.35,
    ISS_COURTS: 0.25,
  },
  PARTY_RL: {
    ISS_LABOR: 0.15,
    ISS_WELFARE: 0.2,
    ISS_OWNERSHIP: 0.05,
    ISS_TRADE: -0.25,
    ISS_HOUSING: 0.3,
    ISS_CLIMATE: 0.15,
    ISS_LIBERTY: 0.1,
    ISS_IMMIGRATION: -0.15,
    ISS_POLICING: 0.1,
    ISS_DECENT: 0.85,
    ISS_EXEC: -0.4,
    ISS_REFORM: 0.3,
    ISS_CONCORD: 0.05,
    ISS_VASKARA: 0.1,
    ISS_DEFENSE: 0.1,
    ISS_COURTS: 0.1,
  },
  PARTY_PM: {
    ISS_LABOR: -0.2,
    ISS_WELFARE: -0.25,
    ISS_OWNERSHIP: -0.3,
    ISS_TRADE: -0.35,
    ISS_HOUSING: 0.05,
    ISS_CLIMATE: -0.4,
    ISS_LIBERTY: -0.35,
    ISS_IMMIGRATION: -0.75,
    ISS_POLICING: 0.7,
    ISS_DECENT: -0.05,
    ISS_EXEC: 0.55,
    ISS_REFORM: -0.2,
    ISS_CONCORD: -0.55,
    ISS_VASKARA: 0.65,
    ISS_DEFENSE: 0.7,
    ISS_COURTS: -0.25,
  },
  PARTY_IND: {
    ISS_LABOR: 0,
    ISS_WELFARE: 0,
    ISS_OWNERSHIP: 0,
    ISS_TRADE: 0,
    ISS_HOUSING: 0,
    ISS_CLIMATE: 0,
    ISS_LIBERTY: 0.1,
    ISS_IMMIGRATION: 0,
    ISS_POLICING: 0,
    ISS_DECENT: 0.15,
    ISS_EXEC: -0.1,
    ISS_REFORM: 0.2,
    ISS_CONCORD: 0,
    ISS_VASKARA: 0,
    ISS_DEFENSE: 0,
    ISS_COURTS: 0.1,
  },
};

export function getCanonicalPartyPlatform(partyId: string): Record<string, number> {
  const template = PARTY_ISSUE_TEMPLATES[partyId] ?? PARTY_ISSUE_TEMPLATES.PARTY_IND!;
  const out: Record<string, number> = {};
  for (const issue of CANON_ISSUES) {
    out[issue.id] = template[issue.id] ?? 0;
  }
  return out;
}

export function allCanonicalPartyPlatforms(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const p of CANON_PARTIES) {
    out[p.id] = getCanonicalPartyPlatform(p.id);
  }
  return out;
}
