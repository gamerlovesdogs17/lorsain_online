import type { Db, Document } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import type { FederalBudget } from "@/lib/db/types/budget";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { bondMarketPoolsCollection } from "@/lib/db/repositories/bondMarketPools";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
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
    bondsCollection(db).countDocuments({
      countryId: "TER",
      issuerType: "sovereign",
      matured: { $ne: true },
      maturityTurn: { $lte: state.currentTurn },
    }),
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
    overdueInstruments: overdue,
    regionalOrganizations: organizations,
    approvedNativeBill,
    priorCashRequired: !!law,
    priorCashReceipts: receipts,
  };
}
