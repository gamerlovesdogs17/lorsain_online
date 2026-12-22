import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";
import { createTransactionalMemoryDb } from "@/lib/test-utils/transactionalMemoryDb";
import type { BankLoan } from "@/lib/db/types/bank";
import type { Corporation } from "@/lib/db/types/corporation";
import { processCorporateWorkouts, restructureCorporation } from "./host";

vi.mock("@/lib/audit/recordAudit", () => ({ recordAudit: vi.fn() }));
vi.mock("@/lib/notifications", () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/bonds/executeCorporationBondDefaultDissolution", () => ({
  executeCorporationBondDefaultDissolution: vi.fn(async (tx, corporation) => {
    await tx.collection("corporations").deleteOne({ _id: corporation._id });
    return {
      bondRecoveryPool: 0,
      shareholderPool: 0,
      shareholderPayouts: [],
      corporateShareholderPayouts: [],
      publicFloatPayout: null,
      totalPayoutToPeople: 0,
    };
  }),
}));

const TURN = 6;

function seedWorld(options: { defaulted?: boolean } = {}) {
  const memoryDb = createTransactionalMemoryDb();
  const corpId = new ObjectId();
  const bankId = new ObjectId();
  const vendorId = new ObjectId();
  const loanId = new ObjectId();
  const corp: Corporation = {
    _id: corpId,
    name: "Distressed Motors",
    countryId: "TER",
    type: "manufacturing",
    ceoType: "npp",
    liquidCurrencyCode: "USD",
    liquidCapital: -50_000,
    earningsHistory: [-10_000],
    producerPayables: {
      worldEpoch: "epoch-1",
      turn: 5,
      claims: [
        {
          id: JSON.stringify([
            corpId.toHexString(),
            vendorId.toHexString(),
            "producer-1",
            "operating",
          ]),
          debtorAccountId: corpId.toHexString(),
          creditorAccountId: vendorId.toHexString(),
          producerId: "producer-1",
          kind: "operating",
          amount: 100_000,
          notShrinkingSince: 1,
        },
      ],
    },
    nppInsolventSinceTurn: 1,
  } as unknown as Corporation;
  const bank = {
    _id: bankId,
    name: "Lender Bank",
    countryId: "TER",
    type: "financial",
    ceoType: "character",
    liquidCurrencyCode: "USD",
    liquidCapital: 1000,
    bankCharter: {
      status: "active",
      type: "retail",
      currency: "USD",
      charteredTurn: 0,
      totalLoans: 50_000,
      cashReserves: 1000,
    },
  };
  const vendor = {
    _id: vendorId,
    name: "Vendor Works",
    countryId: "TER",
    type: "manufacturing",
    ceoType: "npp",
    liquidCurrencyCode: "USD",
    liquidCapital: 100,
  };
  const loan: BankLoan = {
    _id: loanId,
    bankCorporationId: bankId,
    charteredTurn: 0,
    currency: "USD",
    borrowerType: "corporation",
    borrowerId: corpId,
    principal: 40_000,
    outstanding: 40_000,
    ratePercent: 6,
    originatedTurn: 0,
    termTurns: 96,
    status: options.defaulted ? "defaulted" : "arrears",
    arrearsTurns: 2,
  };
  memoryDb.memory.seed("corporations", [corp, bank, vendor] as unknown as Array<
    Record<string, unknown>
  >);
  memoryDb.memory.seed("bankLoans", [loan] as unknown as Array<Record<string, unknown>>);
  memoryDb.memory.seed("bonds", []);
  memoryDb.memory.seed("corporateSectors", [
    {
      _id: new ObjectId(),
      corporationId: corpId,
      sectorType: "manufacturing",
      capacityBookAnchor: 500_000,
    },
  ]);
  memoryDb.memory.seed("gameState", [
    { _id: "current", worldEpochId: "epoch-1", currentTurn: TURN, currentYear: 2028 },
  ]);
  memoryDb.memory.seed("gameConfig", [{ _id: "default", producerCreditStuckTurns: 4 }]);
  memoryDb.memory.seed("exchangeRates", [
    { _id: "USD", currencyCode: "USD", rate: 1 },
    { _id: "TER", currencyCode: "TRN", rate: 1 },
  ]);
  memoryDb.memory.seed("producerEconomyAccounts", []);
  return { ...memoryDb, corpId, bankId, vendorId, loanId };
}

beforeEach(() => vi.clearAllMocks());

describe("corporate workout host", () => {
  it("moves an NPC company from delinquency to restructuring and records legal forgiveness", async () => {
    const world = seedWorld();
    let restructuredAtTurn = -1;
    for (let turn = 1; turn <= TURN; turn += 1) {
      const result = await processCorporateWorkouts(world.db, turn);
      if (result.restructured > 0) {
        restructuredAtTurn = turn;
        break;
      }
    }
    expect(restructuredAtTurn).toBe(TURN);
    const saved = await world.memory.collection("corporations").findOne({ _id: world.corpId });
    const workout = saved!
      .corporateWorkout as import("@/lib/db/types/corporateWorkout").CorporateWorkoutState;
    expect(workout.stage).toBe("restructuring");
    expect(workout.restructuringCount).toBe(1);
    expect(workout.lastRestructureTurn).toBe(TURN);
    expect(workout.plan).toBeDefined();
    const plan = workout.plan!;
    expect(plan.legalForgivenessAnchor).toBeGreaterThan(0);
    expect(plan.bankAccountingWriteOffAnchor).toBeGreaterThan(0);
    expect(plan.claims).toHaveLength(2);
    expect(
      plan.claims.reduce((sum, claim) => sum + claim.remainingAnchor, 0) +
        plan.legalForgivenessAnchor
    ).toBeCloseTo(140_000, 3);
    const claims = (
      saved!.producerPayables as { claims: Array<{ amount: number; notShrinkingSince?: number }> }
    ).claims;
    expect(claims).toHaveLength(1);
    expect(claims[0].amount).toBeCloseTo(
      plan.claims.find((c) => c.kind === "supplier")!.remainingAnchor,
      3
    );
    expect(claims[0].notShrinkingSince).toBeUndefined();
    const loan = await world.memory.collection("bankLoans").findOne({ _id: world.loanId });
    expect(loan!.status).toBe("current");
    expect(loan!.outstanding).toBeCloseTo(
      plan.claims.find((c) => c.kind === "bank")!.remainingAnchor,
      3
    );
    expect(loan!.termTurns).toBe(120);
    expect(loan!.workoutRestructuredAtTurn).toBe(TURN);
    const bank = await world.memory.collection("corporations").findOne({ _id: world.bankId });
    const bankLoans = (bank!.bankCharter as { totalLoans: number }).totalLoans;
    expect(bankLoans).toBeCloseTo(50_000 - plan.bankAccountingWriteOffAnchor, 3);
    expect((saved as { nppInsolventSinceTurn?: number }).nppInsolventSinceTurn).toBeUndefined();
  });

  it("tracks real claim recoveries and graduates the company after the recovery period", async () => {
    const world = seedWorld();
    for (let turn = 1; turn <= TURN; turn += 1) {
      await processCorporateWorkouts(world.db, turn);
    }
    const afterRestructure = await world.memory
      .collection("corporations")
      .findOne({ _id: world.corpId });
    const workoutAfter = afterRestructure!
      .corporateWorkout as import("@/lib/db/types/corporateWorkout").CorporateWorkoutState;
    const plan = workoutAfter.plan!;
    const supplierClaim = plan.claims.find((claim) => claim.kind === "supplier")!;

    // Simulate native settlement paying part of both claims, and the company earning cash.
    const payables = afterRestructure!.producerPayables as { claims: Array<{ amount: number }> };
    payables.claims[0].amount = supplierClaim.remainingAnchor - 10_000;
    await world.memory
      .collection("corporations")
      .updateOne(
        { _id: world.corpId },
        { $set: { liquidCapital: 10_000, "producerPayables.claims": payables.claims } }
      );
    const loan = await world.memory.collection("bankLoans").findOne({ _id: world.loanId });
    await world.memory
      .collection("bankLoans")
      .updateOne(
        { _id: world.loanId },
        { $set: { outstanding: Number(loan!.outstanding) - 5_000 } }
      );

    let recoveredSeen = 0;
    let graduatedTurn = -1;
    for (let turn = TURN + 1; turn <= TURN + 14; turn += 1) {
      await processCorporateWorkouts(world.db, turn);
      const saved = await world.memory.collection("corporations").findOne({ _id: world.corpId });
      const state = saved!
        .corporateWorkout as import("@/lib/db/types/corporateWorkout").CorporateWorkoutState;
      recoveredSeen = state.cumulativeRecoveredAnchor;
      if (state.stage === "performing") {
        graduatedTurn = turn;
        break;
      }
    }
    expect(recoveredSeen).toBeCloseTo(15_000, 3);
    expect(graduatedTurn).toBe(TURN + 12);
    const saved = await world.memory.collection("corporations").findOne({ _id: world.corpId });
    const state = saved!
      .corporateWorkout as import("@/lib/db/types/corporateWorkout").CorporateWorkoutState;
    expect(state.stage).toBe("performing");
    expect(state.plan).toBeUndefined();
    expect(state.cumulativeRecoveredAnchor).toBeCloseTo(15_000, 3);
    expect(state.history.some((event) => event.event === "recovered")).toBe(true);
    expect(state.history.some((event) => event.event === "recovery_payment")).toBe(true);
  });

  it("liquidates an insolvent NPC company and pays creditors pro rata from real cash", async () => {
    const world = seedWorld({ defaulted: true });
    await world.memory.collection("corporations").updateOne(
      { _id: world.corpId },
      {
        $set: {
          liquidCapital: 30_000,
          corporateWorkout: {
            stage: "liquidating",
            sinceTurn: 1,
            lastReviewedTurn: 5,
            distressTurns: 13,
            restructuringCount: 0,
            cleanTurns: 0,
            cumulativeLegalForgivenessAnchor: 0,
            cumulativeAccountingWriteOffAnchor: 0,
            cumulativeRecoveredAnchor: 0,
            history: [],
          },
          "producerPayables.claims": [
            {
              id: "supplier-claim",
              debtorAccountId: world.corpId.toHexString(),
              creditorAccountId: world.vendorId.toHexString(),
              producerId: "p1",
              kind: "operating",
              amount: 60_000,
            },
          ],
        },
      }
    );
    await world.memory
      .collection("bankLoans")
      .updateOne({ _id: world.loanId }, { $set: { outstanding: 40_000, status: "defaulted" } });
    const result = await processCorporateWorkouts(world.db, TURN);
    expect(result.liquidated).toBe(1);
    const deleted = await world.memory.collection("corporations").findOne({ _id: world.corpId });
    expect(deleted).toBeNull();
    const loan = await world.memory.collection("bankLoans").findOne({ _id: world.loanId });
    expect(loan).toMatchObject({ status: "repaid", outstanding: 0 });
    expect(loan!.workoutLegalForgivenessLocal).toBeCloseTo(28_000, 3);
    const bank = await world.memory.collection("corporations").findOne({ _id: world.bankId });
    expect((bank!.bankCharter as { cashReserves: number }).cashReserves).toBeCloseTo(13_000, 3);
    const vendor = await world.memory.collection("corporations").findOne({ _id: world.vendorId });
    expect(vendor!.liquidCapital).toBeCloseTo(18_100, 3);
  });

  it("restructures a defaulted bank loan without a second accounting write-off", async () => {
    const world = seedWorld({ defaulted: true });
    await world.memory
      .collection("corporations")
      .updateOne({ _id: world.bankId }, { $set: { "bankCharter.totalLoans": 10_000 } });
    await world.memory
      .collection("corporations")
      .updateOne({ _id: world.corpId }, { $set: { ceoType: "character", userId: new ObjectId() } });
    for (let turn = 1; turn <= TURN; turn += 1) {
      await processCorporateWorkouts(world.db, turn);
    }
    const result = await restructureCorporation(world.db, world.corpId, TURN, { source: "api" });
    expect(result.ok).toBe(true);
    expect(result.plan?.bankAccountingWriteOffAnchor).toBe(0);
    expect(result.plan?.bankRebookedAnchor).toBeGreaterThan(0);
    const loan = await world.memory.collection("bankLoans").findOne({ _id: world.loanId });
    expect(loan!.status).toBe("current");
    const bank = await world.memory.collection("corporations").findOne({ _id: world.bankId });
    expect((bank!.bankCharter as { totalLoans: number }).totalLoans).toBeCloseTo(
      10_000 + (result.plan?.bankRebookedAnchor ?? 0),
      3
    );
  });
});
