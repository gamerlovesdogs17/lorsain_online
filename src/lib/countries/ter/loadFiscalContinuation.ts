import type { Db, Document } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import type { FederalBudget } from "@/lib/db/types/budget";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { bondMarketPoolsCollection } from "@/lib/db/repositories/bondMarketPools";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { sovereignBondOutstanding } from "@/lib/bonds/sovereignPrincipal";
import type { TerenaFiscalContinuationFacts } from "./rules/fiscalContinuation";

export async function loadTerenaFiscalContinuation(
  db: Db,
  state: GameState,
  budget: FederalBudget,
  backgroundCash: number,
  approvedNativeBill: boolean
): Promise<TerenaFiscalContinuationFacts | undefined> {
  if (!approvedNativeBill || !state.worldEpochId) return;
  const epoch = state.worldEpochId;
  const grant = activeSupplyGrant(budget.legislativeSupply, state.currentTurn);
  const law = budget.legislativeSupply?.terenaCashLaws?.find((row) => row.billId === grant?.billId);
  const [allocation, dealer, overdue, organizations, receipts] = await Promise.all([
    bankMoneyMovesCollection<Document & { _id: string }>(db).findOne(
      {
        _id: `terena-institutional-allocation:${epoch}`,
        status: "applied",
        kind: "terena_institutional_opening_allocation",
      },
      { projection: { event: 1 } }
    ),
    bondMarketPoolsCollection(db).findOne(
      { _id: "TRN" },
      { projection: { cashLocal: 1, lifetime: 1 } }
    ),
    bondsCollection(db)
      .find(
        {
          countryId: "TER",
          issuerType: "sovereign",
          matured: { $ne: true },
          defaulted: { $ne: true },
          maturityTurn: { $lte: state.currentTurn },
        },
        {
          projection: {
            _id: 1,
            maturityTurn: 1,
            totalIssued: 1,
            restructureHaircutPercent: 1,
            sovereignMaturityClaim: 1,
          },
        }
      )
      .toArray(),
    statePartyOrgCollection(db).countDocuments({ countryId: "TER" }),
    law
      ? bankMoneyMovesCollection<Document & { _id: string }>(db).countDocuments({
          _id: {
            $in: [
              `terena-market-advance:${epoch}:${state.currentTurn}`,
              `terena-market-return:${epoch}:${state.currentTurn}`,
              `terena-background-tax:${epoch}:${state.currentTurn}`,
              `terena-recurring-primary:${epoch}:${state.currentTurn}`,
            ],
          },
          status: "applied",
          $or: [
            { kind: { $ne: "terena_recurring_primary" } },
            { "event.meta.unusedPublicAdvanceLocal": { $gte: 0 } },
          ],
          "event.meta.billId": law.billId,
        })
      : Promise.resolve(0),
  ]);
  return {
    openingAllocation: dealer?.lifetime?.openingAllocationIn ?? 0,
    allocationApplied: allocation?.event?.meta?.policyId === "TER-DEV-FISCAL-1",
    treasuryCash: budget.treasuryCashLocal ?? -1,
    backgroundCash,
    dealerCash: dealer?.cashLocal ?? -1,
    overdueInstruments: overdue.length,
    overdueInstrumentIds: overdue.map((bond) => String(bond._id)),
    overdueInstrumentClaims: overdue.map((bond) => {
      const claim = bond.sovereignMaturityClaim;
      const bondId = String(bond._id);
      return {
        bondId,
        dueTurn: bond.maturityTurn,
        claimAmountLocal: claim?.amountLocal ?? 0,
        escrowLocal: claim?.escrowLocal ?? 0,
        holderLegsTotalLocal: (claim?.holderLegs ?? []).reduce(
          (sum, leg) => sum + (Number.isFinite(leg.amount) ? leg.amount : 0),
          0
        ),
        claimMatchesBond:
          !!claim &&
          claim.paid !== true &&
          claim.id === `sovereign-maturity:${bondId}:${bond.maturityTurn}` &&
          claim.dueTurn === bond.maturityTurn,
        faceDueLocal: sovereignBondOutstanding({
          issuerType: "sovereign",
          matured: false,
          defaulted: false,
          totalIssued: bond.totalIssued,
          restructureHaircutPercent: bond.restructureHaircutPercent ?? null,
        }),
      };
    }),
    recordedPaymentDistress: budget.sovereignPaymentDistress ?? null,
    regionalOrganizations: organizations,
    approvedNativeBill,
    priorCashRequired: !!law,
    priorCashReceipts: receipts,
  };
}
