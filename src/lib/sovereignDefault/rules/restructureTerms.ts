/**
 * Pure restructure terms shared by the issuer-side bond mutation, the maturity
 * planner, and frozen maturity claims. Keeping one fraction function makes the
 * budget, bond, claim, and payout agree on the post-haircut face.
 */

import type { Bond } from "@/lib/db/types/bond";

type MaturityClaim = NonNullable<Bond["sovereignMaturityClaim"]>;

function clampFraction(value: number): number {
  return Number.isFinite(value) && value > 0 && value < 1 ? value : 0;
}

/** Share of face that survives a haircut (1 = no haircut). */
export function keptFaceFraction(haircutPercent: number | null | undefined): number {
  return 1 - clampFraction(haircutPercent ?? 0);
}

/** Maturity turn after a restructure extension. */
export function restructuredMaturityTurn(maturityTurn: number, extensionTurns: number): number {
  const extension =
    Number.isFinite(extensionTurns) && extensionTurns > 0 ? Math.floor(extensionTurns) : 0;
  return maturityTurn + extension;
}

/**
 * Ratio to apply to an existing frozen claim when the bond's haircut changes
 * from `previousHaircut` to `newHaircut`. A claim frozen after an earlier
 * restructure already reflects the earlier haircut, so only the incremental
 * change is applied.
 */
export function restructureClaimScale(
  previousHaircut: number | null | undefined,
  newHaircut: number
): number {
  const previousFactor = keptFaceFraction(previousHaircut);
  if (previousFactor <= 0) return 1;
  return keptFaceFraction(newHaircut) / previousFactor;
}

function scaleAmount(amount: number, factor: number): number {
  return Number.isFinite(amount) && amount > 0 ? amount * factor : 0;
}

/**
 * Rebase a frozen maturity claim onto restructured terms. The holder list and
 * economic counterparties stay unchanged; only amounts and the due turn move.
 * Escrow already collected remains a partial repayment of the new claim.
 */
export function rebaseClaimForRestructure(
  claim: MaturityClaim,
  newDueTurn: number,
  scale: number
): MaturityClaim {
  const suffix = `:${claim.dueTurn}`;
  const newId = claim.id.endsWith(suffix)
    ? `${claim.id.slice(0, -suffix.length)}:${newDueTurn}`
    : `${claim.id}:${newDueTurn}`;
  const scaled: MaturityClaim = {
    ...claim,
    id: newId,
    dueTurn: newDueTurn,
    amountLocal: scaleAmount(claim.amountLocal, scale),
    holderLegs: claim.holderLegs.map((leg) => ({
      ...leg,
      amount: scaleAmount(leg.amount, scale),
    })),
  };
  if (scaled.publicFloatDisposition?.mode === "novation") {
    scaled.publicFloatDisposition = {
      ...scaled.publicFloatDisposition,
      residualAmountLocal: scaleAmount(
        scaled.publicFloatDisposition.residualAmountLocal ?? 0,
        scale
      ),
    };
  }
  delete scaled.fundingAttemptTurn;
  return scaled;
}
