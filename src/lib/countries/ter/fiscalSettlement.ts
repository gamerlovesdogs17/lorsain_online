import { createHash } from "node:crypto";
import { ObjectId, type Db, type Document } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { settleTransition } from "@/lib/banking/settlementJournal";
import { bankMoneyMovesCollection } from "@/lib/db/repositories/bankMoneyMoves";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { billsCollection } from "@/lib/db/repositories/bills";
import { exchangeRatesCollection } from "@/lib/db/repositories/exchangeRates";
import { producerEconomyAccountsCollection } from "@/lib/db/repositories/producerEconomyAccounts";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { terenaFiscalPayment } from "./rules/fiscalAuthority";
import { withTerenaFiscalLedger } from "./fiscalLedger";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";

type Payment = Pick<
  Parameters<typeof terenaFiscalPayment>[0],
  | "turn"
  | "operationId"
  | "purpose"
  | "positionId"
  | "amount"
  | "essential"
  | "newProject"
  | "recipient"
> & {
  actorId: string;
  actorKind: "npp" | "character";
};

/** Available authority, holder authority, cash and receipt commit as one native transaction. */
export async function spendTerenaAppropriation(db: Db, input: Payment) {
  assertTerenaDevelopmentFiscalTarget(db);
  if (!ObjectId.isValid(input.actorId)) throw new Error("Invalid ministry holder");
  return withSessionDb(db, async (tx) => {
    const state = await gameStateCollection(tx).findOne(
      { _id: "current" },
      { projection: { preset: 1, worldEpochId: 1, currentTurn: 1, processingTargetTurn: 1 } }
    );
    if (state?.preset !== "2028-default" || !state.worldEpochId)
      throw new Error("Fiscal settlement requires the native Terena clock");
    const key = `terena-fiscal-payment:${state.worldEpochId}:${input.operationId}`;
    const intent = createHash("sha256")
      .update(
        JSON.stringify([
          input.turn,
          input.operationId,
          input.purpose,
          input.positionId,
          input.amount,
          input.essential,
          input.newProject,
          input.recipient.kind,
          input.recipient.kind === "publicBuyer" ? input.recipient.accountId : null,
          input.actorId,
          input.actorKind,
        ])
      )
      .digest("hex");
    const journal = bankMoneyMovesCollection<Document & { _id: string }>(tx);
    const prior = await journal.findOne({ _id: key }, { projection: { status: 1, event: 1 } });
    if (prior) {
      if (prior.status !== "applied" || prior.event?.meta?.intent !== intent)
        throw new Error("Fiscal operation id belongs to another or incomplete payment");
      return { status: "replayed" as const, amount: input.amount };
    }
    if (input.turn !== state.currentTurn && input.turn !== state.processingTargetTurn)
      throw new Error("A new fiscal payment cannot be posted to a different native turn");
    const holder =
      input.actorKind === "npp"
        ? { nppId: new ObjectId(input.actorId) }
        : { characterId: new ObjectId(input.actorId) };
    const [budget, minister, incompatible, quote] = await Promise.all([
      federalBudgetCollection(tx).findOne(
        { _id: "TER", countryId: "TER" },
        { projection: { treasuryCashLocal: 1, legislativeSupply: 1 } }
      ),
      cabinetMembersCollection(tx).findOne(
        { countryId: "TER", positionId: input.positionId, ...holder },
        { projection: { _id: 1 } }
      ),
      electedOfficialsCollection(tx).findOne(
        { countryId: "TER", officeType: "president", isActing: true, ...holder },
        { projection: { _id: 1 } }
      ),
      exchangeRatesCollection(tx).findOne(
        { _id: "TER", currencyCode: "TRN" },
        { projection: { rate: 1 } }
      ),
    ]);
    if (!budget || !minister || incompatible || !quote)
      throw new Error("Current ministry authority is unavailable");
    const fenced = await cabinetMembersCollection(tx).updateOne(
      { _id: minister._id, countryId: "TER", positionId: input.positionId, ...holder },
      { $inc: { fiscalAuthorityRevision: 1 } }
    );
    if (fenced.matchedCount !== 1) throw new Error("Ministry authority changed concurrently");
    const clock = await gameStateCollection(tx).updateOne(
      {
        _id: "current",
        preset: "2028-default",
        currentTurn: state.currentTurn,
        worldEpochId: state.worldEpochId,
      },
      { $inc: { annualBudgetRevision: 1 } }
    );
    if (clock.matchedCount !== 1) throw new Error("Fiscal clock changed concurrently");
    const supply = budget.legislativeSupply;
    const grant = activeSupplyGrant(supply, input.turn);
    const law = supply?.terenaCashLaws?.find((row) => row.billId === grant?.billId);
    if (!law) throw new Error("Opening budget supply is not an enacted cash appropriation");
    const enacted = await billsCollection(tx).findOne(
      {
        _id: new ObjectId(law.billId),
        countryId: "TER",
        status: { $in: ["signed", "veto_override"] },
        "supplyPlan.terenaCashPolicy": law.policy,
      },
      { projection: { _id: 1 } }
    );
    if (!enacted) throw new Error("Native spending law is not enacted");
    if (input.recipient.kind === "publicBuyer") {
      const recipient = await producerEconomyAccountsCollection(tx).findOne(
        {
          _id: input.recipient.accountId,
          worldEpoch: state.worldEpochId,
          countryId: "TER",
          currency: "TRN",
          kind: "publicBuyer",
        },
        { projection: { _id: 1 } }
      );
      if (!recipient) throw new Error("Public procurement requires a native funded buyer wallet");
    }
    const decision = terenaFiscalPayment({
      ...input,
      worldEpoch: state.worldEpochId,
      law,
      supplyRevision: supply!.revision,
      spentInPeriod: supply?.cashSpentByPeriod?.[law.periodStart]?.[input.purpose] ?? 0,
      spentInTurn: supply?.cashSpentByTurn?.[input.turn]?.[input.purpose] ?? 0,
      treasuryCash: budget.treasuryCashLocal ?? 0,
      localPerAnchor: quote.rate,
    });
    if (!decision.ok) throw new Error(decision.reason);
    decision.transition.event.meta = { ...decision.transition.event.meta, intent };
    const result = await settleTransition(
      tx,
      withTerenaFiscalLedger(decision.transition, "gov_budget_transfer")
    );
    if (result.status !== "applied" && result.status !== "replayed")
      throw new Error(`Fiscal payment rolled back: ${result.error ?? result.status}`);
    return { status: result.status, amount: input.amount };
  });
}
