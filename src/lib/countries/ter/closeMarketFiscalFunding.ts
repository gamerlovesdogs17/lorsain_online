import type { Db, Document } from "mongodb";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { producerEconomyAccountsCollection } from "@/lib/db/repositories/producerEconomyAccounts";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import { returnTerenaMarketAdvance, terenaAdvanceRowsSchema } from "./returnMarketFiscalAdvance";
import { terenaMarketReturnRows } from "./rules/marketFiscalDemand";

export async function closeTerenaMarketFiscalFunding(
  db: Db,
  input: {
    countryId: string;
    worldEpoch: string;
    turn: number;
    localPerAnchor: number;
    publicWalletId: string;
    outcomes: Parameters<typeof terenaMarketReturnRows>[0]["outcomes"];
  }
) {
  assertTerenaDevelopmentFiscalTarget(db);
  if (input.countryId !== "TER") throw new Error("Fiscal close belongs to another country");
  const receipt = await bankMoneyMovesCollection<Document & { _id: string }>(db).findOne(
    {
      _id: `terena-market-advance:${input.worldEpoch}:${input.turn}`,
      status: "applied",
      kind: "terena_market_advance",
    },
    { projection: { event: 1 } }
  );
  if (typeof receipt?.event?.meta?.rowsJson !== "string")
    throw new Error("Complete original fiscal advance required before market close");
  const original = terenaAdvanceRowsSchema.parse(JSON.parse(receipt.event.meta.rowsJson));
  const rows =
    receipt.event.meta.unfunded === true
      ? []
      : terenaMarketReturnRows({
          advanceRows: original,
          outcomes: input.outcomes,
          localPerAnchor: input.localPerAnchor,
        });
  const result = await returnTerenaMarketAdvance(db, { ...input, rows });
  if (!result.funded) throw new Error("Fiscal market funding disappeared before return");
  const account = await producerEconomyAccountsCollection(db).findOne(
    {
      _id: input.publicWalletId,
      worldEpoch: input.worldEpoch,
      countryId: input.countryId,
      kind: "publicBuyer",
      currency: "TRN",
    },
    { projection: { cash: 1 } }
  );
  const advanced = original
    .filter((row) => row.walletKind === "publicBuyer")
    .reduce((sum, row) => sum + row.amount, 0);
  const tolerance = Number.EPSILON * 64 * Math.max(1, advanced);
  if (!account || !Number.isFinite(account.cash) || Math.abs(account.cash) > tolerance)
    throw new Error("Closed public advance does not reconcile with its native buyer balance");
  return result;
}
