import { createHash } from "node:crypto";
import type { Db, Document } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { producerEconomyAccountsCollection } from "@/lib/db/repositories/producerEconomyAccounts";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";
import { terenaFiscalAdvanceOutcome, type TerenaFiscalAdvanceRow } from "./rules/fiscalAdvances";
import {
  terenaUnpaidMarketAdvanceTransition,
  terenaUnpaidObligation,
} from "./rules/fiscalDistress";
import { withTerenaFiscalLedger } from "./fiscalLedger";
import { fenceTerenaFiscalMinistries } from "./fiscalMinistryAuthority";

/** A native market preparation either funds both buyers together or leaves the opening path intact. */
export async function fundTerenaMarket(
  db: Db,
  input: {
    worldEpoch: string;
    turn: number;
    localPerAnchor: number;
    rows: readonly TerenaFiscalAdvanceRow[] | (() => readonly TerenaFiscalAdvanceRow[]);
    publicCarryShare?: number;
    legacyFiscalScaleStage?: number;
  }
) {
  assertTerenaDevelopmentFiscalTarget(db);
  return withSessionDb(db, async (tx) => {
    const [state, budget, prior] = await Promise.all([
      gameStateCollection(tx).findOne(
        { _id: "current" },
        {
          projection: {
            preset: 1,
            worldEpochId: 1,
            currentTurn: 1,
            processingTargetTurn: 1,
            developmentInitialization: 1,
          },
        }
      ),
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        {
          projection: { treasuryCashLocal: 1, legislativeSupply: 1 },
        }
      ),
      bankMoneyMovesCollection<Document & { _id: string }>(tx).findOne(
        { _id: `terena-market-advance:${input.worldEpoch}:${input.turn}` },
        { projection: { status: 1, event: 1 } }
      ),
    ]);
    if (
      state?.preset !== "2028-default" ||
      state.developmentInitialization?.version !== 1 ||
      state.worldEpochId !== input.worldEpoch ||
      !budget
    )
      throw new Error("Market fiscal funding requires the qualified native world");
    const supply = budget.legislativeSupply;
    const grant = activeSupplyGrant(supply, input.turn);
    const law = supply?.terenaCashLaws?.find((row) => row.billId === grant?.billId);
    if (!prior && !law) {
      if (supply?.terenaCashLaws?.some((row) => row.effectiveTurn <= input.turn))
        throw new Error("Previously enacted cash funding cannot fall back to public minting");
      return { funded: false as const, status: "opening" as const };
    }
    if ((input.publicCarryShare ?? 0) !== 0 || (input.legacyFiscalScaleStage ?? 0) !== 0)
      throw new Error(
        "Conserved fiscal advances require qualified carry and fiscal-stage contracts"
      );
    const rows = [...(typeof input.rows === "function" ? input.rows() : input.rows)].sort((a, b) =>
      JSON.stringify([a.purpose, a.walletId, a.walletKind, a.amount, a.line ?? null]).localeCompare(
        JSON.stringify([b.purpose, b.walletId, b.walletKind, b.amount, b.line ?? null])
      )
    );
    const intent = createHash("sha256")
      .update(JSON.stringify([input.worldEpoch, input.turn, input.localPerAnchor, rows]))
      .digest("hex");
    if (prior) {
      if (prior.status !== "applied" || prior.event?.meta?.intent !== intent)
        throw new Error("Fiscal advance replay does not match the original funded request");
      return { funded: true as const, status: "replayed" as const };
    }
    if (!law) throw new Error("Effective cash authority is unavailable");
    if (input.turn !== state.currentTurn && input.turn !== state.processingTargetTurn)
      throw new Error("Fiscal advances cannot change the native clock");
    const outcome = terenaFiscalAdvanceOutcome({
      ...input,
      rows,
      law,
      supplyRevision: supply!.revision,
      treasuryCash: budget.treasuryCashLocal ?? 0,
      spentInPeriod: supply?.cashSpentByPeriod?.[law.periodStart] ?? {},
      spentInTurn: supply?.cashSpentByTurn?.[input.turn] ?? {},
    });
    const purposes = [...new Set(rows.map((row) => row.purpose))];
    const authorityIds = await fenceTerenaFiscalMinistries(tx, law, purposes);
    const clock = await gameStateCollection(tx).updateOne(
      {
        _id: "current",
        preset: "2028-default",
        worldEpochId: input.worldEpoch,
        currentTurn: state.currentTurn,
      },
      { $inc: { annualBudgetRevision: 1 } }
    );
    if (clock.matchedCount !== 1) throw new Error("Fiscal clock changed concurrently");
    const obligation =
      outcome.status === "unfunded"
        ? terenaUnpaidObligation({
            turn: input.turn,
            law,
            amount: outcome.amount,
            treasuryCash: outcome.treasuryCash,
            source: "market_advance",
            purposes: outcome.byPurpose,
          })
        : undefined;
    const publicWalletIds = [
      ...new Set(rows.filter((row) => row.walletKind === "publicBuyer").map((row) => row.walletId)),
    ];
    const publicWallets = publicWalletIds.length
      ? await producerEconomyAccountsCollection(tx)
          .find({ _id: { $in: publicWalletIds } }, { projection: { cash: 1 } })
          .toArray()
      : [];
    const openingPublicBuyerCash = Object.fromEntries(
      publicWalletIds.map((walletId) => {
        const wallet = publicWallets.find((row) => String(row._id) === walletId);
        return [walletId, typeof wallet?.cash === "number" ? wallet.cash : 0];
      })
    );
    const plan =
      outcome.status === "funded"
        ? outcome.transition
        : terenaUnpaidMarketAdvanceTransition({
            worldEpoch: input.worldEpoch,
            turn: input.turn,
            law,
            rows,
            obligation: obligation!,
          });
    plan.event.meta = {
      ...plan.event.meta,
      intent,
      authoritiesJson: JSON.stringify(authorityIds),
      openingPublicBuyerCashJson: JSON.stringify(openingPublicBuyerCash),
    };
    const result = await settleTransition(
      tx,
      plan.legs.length ? withTerenaFiscalLedger(plan, "gov_budget_transfer") : plan
    );
    if (result.status !== "applied" && result.status !== "replayed")
      throw new Error(`Combined fiscal advance rolled back: ${result.error ?? result.status}`);
    if (obligation && result.status === "applied") {
      const recorded = await federalBudgetCollection(tx).updateOne(
        { _id: "TER", countryId: "TER", "legislativeSupply.revision": supply!.revision },
        {
          $push: { "legislativeSupply.terenaUnpaidObligations": obligation },
          $inc: { "legislativeSupply.revision": 1 },
        }
      );
      if (recorded.matchedCount !== 1)
        throw new Error("Fiscal arrears ledger changed concurrently");
    }
    return { funded: true as const, status: result.status };
  });
}
