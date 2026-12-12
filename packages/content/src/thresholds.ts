/**
 * Canonical Assembly voting thresholds (Terena Constitution).
 * Source: packages/content/terena/terena_constitution.json
 * ART_V override = two thirds of authorized membership (420 → 280).
 * Absolute majority for ordinary Assembly business = 211.
 */
import constitution from "../terena/terena_constitution.json" with { type: "json" };

const assembly = (
  constitution as {
    assembly: { seats: number; absolute_majority: number };
  }
).assembly;

export const ASSEMBLY_AUTHORIZED_SEATS = assembly.seats; // 420
export const ABSOLUTE_MAJORITY = assembly.absolute_majority; // 211

/** Two-thirds of authorized membership  -  presidential return override (ART_V). */
export const CONSTITUTIONAL_OVERRIDE_THRESHOLD = Math.ceil(
  (ASSEMBLY_AUTHORIZED_SEATS * 2) / 3,
); // 280

export type VoteThresholdKind =
  | "simple_majority"
  | "absolute_majority"
  | "constitutional_override";

/**
 * Resolve the numeric yes-vote requirement for a vote of the given kind.
 * Vacancies do not reduce the constitutional override denominator (authorized membership).
 * Ordinary absolute majority uses the constitution's fixed absolute_majority figure.
 */
export function thresholdVotes(
  kind: VoteThresholdKind,
  opts?: { sittingMembers?: number; overrideFraction?: number; authorizedSeats?: number },
): number {
  switch (kind) {
    case "constitutional_override": {
      const seats = opts?.authorizedSeats ?? ASSEMBLY_AUTHORIZED_SEATS;
      const fraction =
        typeof opts?.overrideFraction === "number" && Number.isFinite(opts.overrideFraction)
          ? opts.overrideFraction
          : 2 / 3;
      return Math.ceil(seats * fraction);
    }
    case "absolute_majority":
      return ABSOLUTE_MAJORITY;
    case "simple_majority": {
      const n = opts?.sittingMembers ?? ASSEMBLY_AUTHORIZED_SEATS;
      return Math.floor(n / 2) + 1;
    }
    default:
      return ABSOLUTE_MAJORITY;
  }
}

export function billPassed(
  yes: number,
  no: number,
  kind: VoteThresholdKind,
  sitting?: number,
  opts?: { overrideFraction?: number; authorizedSeats?: number },
): boolean {
  const need = thresholdVotes(kind, {
    sittingMembers: sitting,
    overrideFraction: opts?.overrideFraction,
    authorizedSeats: opts?.authorizedSeats,
  });
  return yes >= need && yes > no;
}
