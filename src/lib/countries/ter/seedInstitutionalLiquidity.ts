import type { Db, Document } from "mongodb";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { bondMarketPoolsCollection } from "@/lib/db/repositories/bondMarketPools";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { exchangeRatesCollection } from "@/lib/db/repositories/exchangeRates";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { withTerenaFiscalLedger } from "./fiscalLedger";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import {
  TERENA_DEVELOPMENT_FISCAL_POLICY,
  TERENA_INSTITUTIONAL_OPENING_ALLOCATION,
  terenaInstitutionalAllocation,
} from "./rules/institutionalLiquidity";

/** Optional development allocation; ordinary bootstrap never fabricates a funded buyer. */
export async function seedTerenaInstitutionalLiquidity(db: Db, expectedDatabase: string) {
  assertTerenaDevelopmentFiscalTarget(db);
  if (
    db.databaseName !== expectedDatabase ||
    !/^lorsain-2-dev-terena-processing-[a-z0-9-]+$/.test(expectedDatabase)
  )
    throw new Error("Institutional allocation requires the exact isolated processing target");
  const world = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { worldEpochId: 1, preset: 1, currentTurn: 1 } }
  );
  if (world?.preset !== "2028-default" || !world.worldEpochId)
    throw new Error("Institutional allocation requires Terena world identity");
  const key = `terena-institutional-allocation:${world.worldEpochId}`;
  const prior = await bankMoneyMovesCollection<Document & { _id: string }>(db).findOne(
    { _id: key },
    { projection: { status: 1, event: 1 } }
  );
  if (prior) {
    if (
      prior.status !== "applied" ||
      prior.event?.amount !== TERENA_INSTITUTIONAL_OPENING_ALLOCATION ||
      prior.event?.meta?.policyId !== TERENA_DEVELOPMENT_FISCAL_POLICY
    )
      throw new Error("Institutional opening receipt is incomplete or belongs to another policy");
    return { status: "replayed" as const, amount: TERENA_INSTITUTIONAL_OPENING_ALLOCATION };
  }
  await assertTerenaOpeningWorld(db);
  return withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const [bank, pool, quote] = await Promise.all([
        centralBanksCollection(tx).findOne(
          { _id: "TER" },
          { projection: { externalBroadMoney: 1 } }
        ),
        bondMarketPoolsCollection(tx).findOne(
          { _id: "TRN" },
          { projection: { cashLocal: 1, lifetime: 1 } }
        ),
        exchangeRatesCollection(tx).findOne(
          { _id: "TER", currencyCode: "TRN" },
          { projection: { rate: 1 } }
        ),
      ]);
      if (!bank || !pool || !quote || pool.lifetime.openingAllocationIn !== undefined)
        throw new Error("Native stock and unallocated dealer are required");
      const plan = terenaInstitutionalAllocation({
        worldEpoch: world.worldEpochId!,
        turn: world.currentTurn,
        backgroundCash: bank.externalBroadMoney ?? 0,
        poolCash: pool.cashLocal,
        localPerAnchor: quote.rate,
      });
      const result = await settleTransition(tx, withTerenaFiscalLedger(plan, "bond_pool_inflow"));
      if (result.status !== "applied" && result.status !== "replayed")
        throw new Error(`Institutional allocation refused: ${result.error ?? result.status}`);
      return { status: result.status, amount: TERENA_INSTITUTIONAL_OPENING_ALLOCATION };
    })
  );
}
