import type { Db } from "mongodb";
import type { PublicBudgetLinePurchase } from "@/lib/market/producerMarket/publicBuyerRules";
import type { ProducerWalletScope } from "@/lib/turn/corporation/producerWallets";
import { fundTerenaMarket } from "./marketFiscalSettlement";
import { terenaMarketAdvanceRows } from "./rules/marketFiscalDemand";

export async function prepareTerenaMarketFiscalFunding(
  db: Db,
  input: {
    preset: string | null | undefined;
    worldEpoch: string;
    turn: number;
    publicCarryShare: number;
    legacyFiscalScaleStage: number;
    funding: readonly {
      countryId: string;
      fundingLocal: number;
      byBudgetLine: readonly PublicBudgetLinePurchase[];
    }[];
    publicFundingRows: readonly {
      countryId: string;
      walletId: string;
      currencyCode: string;
      localPerAnchor: number;
    }[];
    householdTransfers: readonly { walletId: string; amount: number }[];
    walletScopes: ReadonlyMap<string, ProducerWalletScope>;
  }
): Promise<string | null> {
  if (input.preset !== "2028-default") return null;
  const funding = input.funding.find((row) => row.countryId === "TER");
  const publicBuyer = input.publicFundingRows.find((row) => row.countryId === "TER");
  if (!funding || !publicBuyer || publicBuyer.currencyCode !== "TRN")
    throw new Error("Native Terena fiscal demand and currency are required");
  const result = await fundTerenaMarket(db, {
    worldEpoch: input.worldEpoch,
    turn: input.turn,
    localPerAnchor: publicBuyer.localPerAnchor,
    publicCarryShare: input.publicCarryShare,
    legacyFiscalScaleStage: input.legacyFiscalScaleStage,
    rows: () =>
      terenaMarketAdvanceRows({
        publicWalletId: publicBuyer.walletId,
        funding,
        localPerAnchor: publicBuyer.localPerAnchor,
        householdTransfers: input.householdTransfers
          .filter((row) => input.walletScopes.get(row.walletId)?.countryId === "TER")
          .map((row) => {
            const scope = input.walletScopes.get(row.walletId)!;
            if (scope.kind !== "households" || scope.currency !== "TRN")
              throw new Error(
                "Government household transfers require their native wallet identity"
              );
            return row;
          }),
      }),
  });
  return result.funded ? "TER" : null;
}
