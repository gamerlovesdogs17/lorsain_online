import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import { processNppCorporationDecisions } from "@/lib/turn/nppCorporationBehavior";
import type { Corporation, CorporateSector } from "@/lib/db/types";
import { CAPACITY_ANCHOR_YEAR } from "@/lib/constants/capacityEconomy";
import { ceoArchetypeModifiers } from "@/lib/npp/ceoArchetype";
import { makeNppCorpDecision } from "./makeCorpDecision";
import {
  candidatesByCountry,
  candidate,
  uniformDemandSignals,
} from "./__fixtures__/marketCandidates";

import type { PlacementSignals } from "./marketSignals";

vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }));
beforeEach(() => vi.restoreAllMocks());

function plantsContext() {
  return {
    enabled: true,
    eraUnitScale: 1,
    year: CAPACITY_ANCHOR_YEAR,
    preset: "2019-default",
    primeRateOf: () => 0,
    costOfLivingOf: () => null,
  };
}

function decisionFixture(input: {
  liquidCapital: number;
  marginPct: number;
  soldFraction: number;
  lowFillTurns: number;
  lossTurns: number;
  wageLevel: number;
  productionPolicy: number;
  staffingFactor: number;
}) {
  const corpId = new ObjectId();
  const sectorId = new ObjectId();
  const corp = {
    _id: corpId,
    name: "Operating Test Corp",
    countryId: "US",
    type: "manufacturing",
    headquartersState: "NY",
    liquidCurrencyCode: "USD",
    liquidCapital: input.liquidCapital,
    ceoType: "npp",
    ceoId: new ObjectId(),
    logisticsStrength: 1000,
  } as unknown as Corporation;
  const sector = {
    _id: sectorId,
    corporationId: corpId,
    sectorType: "manufacturing",
    countryId: "US",
    stateId: "NY",
    strategyId: null,
    revenue: 1_000_000,
    realizedRevenue: 1_000_000,
    profitMargin: input.marginPct,
    effectiveProfitMargin: input.marginPct,
    plantsPnl: {
      turn: 24,
      revenue: 1_000_000,
      costs: 1_000_000 - (input.marginPct / 100) * 1_000_000,
      profit: (input.marginPct / 100) * 1_000_000,
    },
    capitalStock: 1000,
    operatingCapacityUnits: 1000,
    producedUnits: 1000,
    soldUnits: 1000 * input.soldFraction,
    soldFraction: input.soldFraction,
    targetGrowthRate: 0,
    buildQueue: [],
    productionPolicy: input.productionPolicy,
    productionPolicyLevel: input.productionPolicy,
    wageLevel: input.wageLevel,
    pnlLossTurns: input.lossTurns,
    lowFillTurns: input.lowFillTurns,
    fundedLowSaleTurns: input.lowFillTurns,
    demandIdleTurns: 0,
    workers: Math.round(100 * Math.min(1, input.staffingFactor)),
    workersDesired: 100,
    labourStaffingFactor: input.staffingFactor,
    inventoryUnits: input.soldFraction < 0.6 ? { steel: 25 } : {},
  } as unknown as CorporateSector;
  return { corp, sector, sectorId };
}

function decide(input: Parameters<typeof decisionFixture>[0], shortageRatio = 1.2) {
  const { corp, sector, sectorId } = decisionFixture(input);
  const signals: PlacementSignals = {
    ...uniformDemandSignals(1000),
    stateInputAvailabilityOf: () => 0.95,
  };
  const decision = makeNppCorpDecision(
    {
      corp,
      sectors: [sector],
      turn: 25,
      now: new Date("2026-01-01"),
      modifiers: ceoArchetypeModifiers("cautious"),
      strategyLoopEnabled: false,
    },
    candidatesByCountry([candidate({ stateId: "NY", sectorType: "manufacturing" })]),
    new Set(),
    () => shortageRatio,
    plantsContext(),
    signals
  );
  const updateFor = (id: ObjectId) =>
    decision.sectorUpdates
      .filter((op) => op.filter._id.equals(id))
      .reduce<Record<string, unknown>>((merged, op) => ({ ...merged, ...op.update.$set }), {});
  return { decision, sectorUpdate: updateFor(sectorId) };
}

const decisionSummary = (decision: ReturnType<typeof makeNppCorpDecision>) =>
  (decision.updates as { nppLastDecision?: { summary?: string } }).nppLastDecision?.summary ?? "";

describe("NPP operating decisions in the native corporation turn step", () => {
  it("raises production policy when a sold-out plant has healthy margin and clear inputs", () => {
    const { decision, sectorUpdate } = decide(
      {
        liquidCapital: 500_000_000,
        marginPct: 16,
        soldFraction: 0.99,
        lowFillTurns: 0,
        lossTurns: 0,
        wageLevel: 1,
        productionPolicy: 0,
        staffingFactor: 1,
      },
      1.12
    );
    expect(sectorUpdate.productionPolicy as number).toBe(9);
    expect(decisionSummary(decision)).toContain("Adjusted output policy");
    expect(decisionSummary(decision)).not.toContain("Adjusted wages");
  });

  it("cuts output, wages and procurement demand when a cash-stressed plant cannot sell", () => {
    const { decision, sectorUpdate } = decide(
      {
        liquidCapital: 0,
        marginPct: -5,
        soldFraction: 0.45,
        lowFillTurns: 2,
        lossTurns: 3,
        wageLevel: 1.05,
        productionPolicy: 0,
        staffingFactor: 1,
      },
      0.8
    );
    expect(sectorUpdate.productionPolicy).toBeLessThan(0);
    expect(sectorUpdate.wageLevel as number).toBeLessThan(1.05);
    expect(decisionSummary(decision)).toContain("Adjusted output policy");
    expect(decisionSummary(decision)).toContain("Adjusted wages");
  });

  it("pays up to fill vacancies instead of cutting wages when the plant is understaffed", () => {
    const { decision, sectorUpdate } = decide({
      liquidCapital: 500_000_000,
      marginPct: 14,
      soldFraction: 0.96,
      lowFillTurns: 0,
      lossTurns: 0,
      wageLevel: 1,
      productionPolicy: 0,
      staffingFactor: 0.8,
    });
    expect(sectorUpdate.wageLevel as number).toBeGreaterThan(1);
    expect(decisionSummary(decision)).toContain("Adjusted wages");
  });

  it("persists an operating-policy response through the native NPP decisions pass", async () => {
    const TURN = 25;
    const memory = createInMemoryDb();
    const db = memory as unknown as Db;
    vi.mocked(getDb).mockResolvedValue(db);
    const corpId = new ObjectId("000000000000000000000001");
    const sectorId = new ObjectId("000000000000000000000101");
    memory.seed("gameConfig", [{ _id: "default", marketSystemMode: "plants" }]);
    memory.seed("gameState", [
      {
        _id: "current",
        currentTurn: TURN - 1,
        currentYear: 2019,
        startingYear: 2019,
        preset: "2019-default",
        nppCorpStrategyEnabled: false,
      },
    ]);
    memory.seed("exchangeRates", [{ currencyCode: "USD", rate: 1 }]);
    memory.seed("states", [{ _id: "NY", countryId: "US", gdp: 1 }]);
    memory.seed("corporations", [
      {
        _id: corpId,
        name: "Stressed Manufacturer",
        countryId: "US",
        type: "manufacturing",
        headquartersState: "NY",
        liquidCurrencyCode: "USD",
        liquidCapital: 0,
        ceoType: "npp",
        ceoId: new ObjectId(),
        logisticsStrength: 1000,
      },
    ]);
    memory.seed("corporateSectors", [
      {
        _id: sectorId,
        corporationId: corpId,
        sectorType: "manufacturing",
        countryId: "US",
        stateId: "NY",
        revenue: 1_000_000,
        realizedRevenue: 1_000_000,
        profitMargin: -5,
        effectiveProfitMargin: -5,
        plantsPnl: { turn: TURN - 1, revenue: 1_000_000, costs: 1_050_000, profit: -50_000 },
        capitalStock: 1000,
        operatingCapacityUnits: 1000,
        producedUnits: 1000,
        soldUnits: 450,
        soldFraction: 0.45,
        targetGrowthRate: 0,
        buildQueue: [],
        productionPolicy: 0,
        productionPolicyLevel: 0,
        wageLevel: 1.04,
        pnlLossTurns: 2,
        lowFillTurns: 2,
        fundedLowSaleTurns: 2,
        demandIdleTurns: 0,
        workers: 100,
        workersDesired: 100,
        labourStaffingFactor: 1,
        inventoryUnits: { steel: 25 },
      },
    ]);

    const result = await processNppCorporationDecisions(db, TURN, new Date("2026-01-01"), false);
    const sectorOps = result.sectorUpdates.filter((op) => op.filter._id.equals(sectorId));
    expect(sectorOps.length).toBeGreaterThan(0);
    const merged = sectorOps.reduce<Record<string, unknown>>(
      (all, op) => ({ ...all, ...op.update.$set }),
      {}
    );
    expect(merged.productionPolicy as number).toBeLessThan(0);
    expect(merged.wageLevel as number).toBeLessThan(1.04);

    const corpOp = result.corpUpdates.find((op) =>
      (op.filter as { _id?: ObjectId })._id?.equals(corpId)
    );
    const summary = (corpOp?.update as { $set?: { nppLastDecision?: { summary?: string } } })?.$set
      ?.nppLastDecision?.summary;
    expect(summary).toContain("Adjusted output policy");

    for (const op of sectorOps) {
      await memory.collection("corporateSectors").updateOne({ _id: sectorId }, op.update);
    }
    const persisted = memory
      .collection("corporateSectors")
      .docs.find((doc) => (doc._id as ObjectId).equals(sectorId));
    expect(persisted?.productionPolicy as number).toBeLessThan(0);
  });
});
