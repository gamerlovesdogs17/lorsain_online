/**
 * Apply restructure terms to all active sovereign bonds for a country.
 *
 * Per-bond logic: stamp haircut, extend the active maturity turn, rebase any
 * frozen maturity claim onto the new due turn and post-haircut amounts, and
 * update the market price. Preserve the pre-restructure `originalMaturityTurn`
 * and `originalTotalIssued` only on the first restructure (idempotent on
 * compounding restructures).
 *
 * Cascade write-downs to bondholders are Phase 7. Phase 6 only stamps the
 * issuer-side restructure terms.
 */

import type { Db, AnyBulkWriteOperation } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import type { Bond } from "@/lib/db/types/bond";
import { RESTRUCTURE_BOND_MARKET_PRICE } from "../constants";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import {
  rebaseClaimForRestructure,
  restructureClaimScale,
  restructuredMaturityTurn,
} from "../rules/restructureTerms";

export async function applyCountryBondRestructure(
  db: Db,
  countryCode: CountryId,
  haircutPercent: number,
  maturityExtensionTurns: number
): Promise<{ bondsAffected: number }> {
  const bonds = await bondsCollection(db)
    .find({
      issuerType: "sovereign",
      countryId: countryCode,
      matured: false,
      defaulted: false,
    })
    .toArray();

  if (bonds.length === 0) return { bondsAffected: 0 };

  const now = new Date();
  const ops: AnyBulkWriteOperation<Bond>[] = bonds.map((bond) => {
    const extendedMaturity = restructuredMaturityTurn(bond.maturityTurn, maturityExtensionTurns);
    const set: Record<string, unknown> = {
      restructureHaircutPercent: haircutPercent,
      maturityTurn: extendedMaturity,
      restructureExtendedMaturityTurn: extendedMaturity,
      marketPrice: RESTRUCTURE_BOND_MARKET_PRICE,
      updatedAt: now,
    };
    if (bond.sovereignMaturityClaim) {
      const scale = restructureClaimScale(bond.restructureHaircutPercent, haircutPercent);
      set.sovereignMaturityClaim = rebaseClaimForRestructure(
        bond.sovereignMaturityClaim,
        extendedMaturity,
        scale
      );
    }
    if (bond.sovereignPaymentDefault?.status === "active") {
      set["sovereignPaymentDefault.status"] = "restructured";
    }
    if (bond.originalMaturityTurn === null || bond.originalMaturityTurn === undefined) {
      set.originalMaturityTurn = bond.maturityTurn;
    }
    if (bond.originalTotalIssued === null || bond.originalTotalIssued === undefined) {
      set.originalTotalIssued = bond.totalIssued;
    }
    return {
      updateOne: {
        filter: { _id: bond._id },
        update: { $set: set },
      },
    };
  });

  await bondsCollection(db).bulkWrite(ops);
  return { bondsAffected: ops.length };
}
