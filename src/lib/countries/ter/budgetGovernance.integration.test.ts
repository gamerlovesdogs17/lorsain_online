import { ObjectId, type Db } from "mongodb";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/auth";
import { createInMemoryDb } from "@/lib/test-utils/inMemoryDb";
import {
  authorizeTerenaProcurement,
  cancelTerenaProcurement,
  fileTerenaBudgetMeasure,
  loadTerenaBudgetGovernance,
  payTerenaProcurement,
} from "./budgetGovernanceService";
import { enactSupplyBill } from "@/lib/appropriations/service";

const sessionState = vi.hoisted(() => ({ bound: false }));
vi.mock("@/lib/db/sessionDb", () => ({
  withSessionDb: (db: Db, work: (db: Db) => unknown) => work(db),
  boundSession: () => (sessionState.bound ? {} : undefined),
  afterCommit: vi.fn(),
}));
vi.mock("@/lib/countryAccess", () => ({ getEnabledCountryIds: async () => ["TER"] }));
vi.mock("@/lib/countryState", () => ({
  getCountryState: async () => ({ governmentType: "presidential" }),
}));
vi.mock("@/lib/countries/ter/fiscalLedger", () => ({
  withTerenaFiscalLedger: (transition: unknown) => transition,
}));
vi.mock("@/lib/banking/settlementJournal", () => ({
  settleTransition: async (
    tx: Db,
    transition: {
      legs: Array<{
        kind: string;
        collection: string;
        filter: Record<string, unknown>;
        amount: number;
        inc?: Record<string, number>;
        path?: string;
      }>;
    }
  ) => {
    const debit = transition.legs.find((leg) => leg.kind === "debit");
    if (!debit) return { status: "applied" };
    const inc: Record<string, number> = {};
    for (const [path, delta] of Object.entries(debit.inc ?? {})) {
      inc[path] = delta;
    }
    await tx.collection(debit.collection).updateOne({ ...debit.filter }, {
      $inc: { [debit.path ?? "treasuryCashLocal"]: -debit.amount, ...inc },
    } as never);
    return { status: "applied" };
  },
}));

afterEach(() => vi.unstubAllEnvs());

const byCategory: Record<string, number> = {
  healthcare: 226_800_000_000,
  education: 162_000_000_000,
  socialSecurity: 291_600_000_000,
  defense: 64_800_000_000,
  infrastructure: 97_200_000_000,
  administration: 97_200_000_000,
  other: 174_960_000_000,
};

function targetDb() {
  const memory = createInMemoryDb();
  const db = Object.assign(memory, {
    databaseName: "lorsain-2-dev-terena-processing-budget-test",
    client: { options: { hosts: [{ host: "127.0.0.1" }] } },
  }) as unknown as Db;
  return { memory, db };
}

function lawBillId() {
  return new ObjectId().toHexString();
}

function fixture() {
  vi.stubEnv("AHD_APPROPRIATIONS_START_TURN", "1");
  const { memory, db } = targetDb();
  const billId = lawBillId();
  const presidentUser = new ObjectId();
  const president = {
    _id: new ObjectId(),
    userId: presidentUser,
    name: "President Amara Voss",
    party: "1",
    actions: 50,
    nationalInfluence: 50,
    countryId: "TER",
  };
  const healthUser = new ObjectId();
  const healthMinister = {
    _id: new ObjectId(),
    userId: healthUser,
    name: "Minister Toma Vale",
    party: "1",
    actions: 50,
    nationalInfluence: 50,
    countryId: "TER",
  };
  const outsiderUser = new ObjectId();
  const outsider = {
    _id: new ObjectId(),
    userId: outsiderUser,
    name: "Private Citizen",
    party: "1",
    actions: 50,
    nationalInfluence: 50,
    countryId: "TER",
  };
  const assemblyUser = new ObjectId();
  const assemblyMember = {
    _id: new ObjectId(),
    userId: assemblyUser,
    name: "Assembly Member Sera Lind",
    party: "1",
    actions: 50,
    nationalInfluence: 50,
    countryId: "TER",
  };
  memory.seed("gameState", [
    {
      _id: "current",
      currentTurn: 26,
      currentYear: 2028,
      preset: "2028-default",
      worldEpochId: "budget-test-epoch",
      developmentInitialization: { version: 1 },
    },
  ]);
  memory.seed("federalBudget", [
    {
      _id: "TER",
      countryId: "TER",
      currencyCode: "TRN",
      treasuryCashLocal: 100_000,
      spending: {
        total: 1_198_800_000_000,
        debtInterest: 84_240_000_000,
        byCategory,
      },
      legislativeSupply: {
        revision: 5,
        grants: [
          {
            billId,
            kind: "annual",
            periodStart: 1,
            effectiveTurn: 1,
            through: 39,
            lines: [],
          },
        ],
        terenaCashLaws: [
          {
            policy: "TER-DEV-FISCAL-1",
            billId,
            kind: "annual",
            periodStart: 1,
            effectiveTurn: 1,
            through: 39,
            lines: [],
          },
        ],
        cashSpentByPeriod: { "1": {} },
        cashSpentByTurn: {},
      },
    },
  ]);
  memory.seed("exchangeRates", [{ _id: "TER", currencyCode: "TRN", rate: 2 }]);
  memory.seed("characters", [president, healthMinister, outsider, assemblyMember]);
  memory.seed("electedOfficials", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "president",
      characterId: president._id,
      isNPP: false,
    },
    {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "terAssembly",
      characterId: assemblyMember._id,
      seatsHeld: 1,
      isNPP: false,
    },
  ]);
  memory.seed("cabinetMembers", [
    {
      _id: new ObjectId(),
      countryId: "TER",
      positionId: "minister_of_health",
      characterId: healthMinister._id,
      nppId: null,
    },
  ]);
  memory.seed("bills", [
    {
      _id: new ObjectId(billId),
      countryId: "TER",
      category: "appropriations",
      status: "signed",
      supplyPlan: {
        terenaCashPolicy: "TER-DEV-FISCAL-1",
        kind: "annual",
        periodStart: 1,
        lines: [],
      },
    },
  ]);
  memory.seed("producerEconomyAccounts", [
    {
      _id: "public-buyer:TER",
      worldEpoch: "budget-test-epoch",
      kind: "publicBuyer",
      countryId: "TER",
      currency: "TRN",
      cash: 0,
    },
  ]);
  const auth = (character: typeof president) =>
    ({
      userId: character.userId.toHexString(),
      username: character.name,
      isAdmin: false,
      character,
    }) as unknown as AuthUser;
  return {
    db,
    memory,
    president,
    healthMinister,
    outsider,
    assemblyMember,
    auth,
    billId,
  };
}

describe("Terena budget governance service", () => {
  it("lets the President file a next-period budget bill through the native flow", async () => {
    const f = fixture();
    const result = await fileTerenaBudgetMeasure(f.db, f.auth(f.president), f.president as never, {
      kind: "budget",
      lines: [
        { purpose: "healthcare", percent: 95 },
        { purpose: "education", percent: 90 },
      ],
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    const bill = await f.memory
      .collection("bills")
      .findOne({ _id: new ObjectId(String(result.body.billId)) });
    expect(bill).toMatchObject({
      countryId: "TER",
      category: "appropriations",
      status: "proposed",
      floorLeadershipGate: true,
      sponsorId: f.president._id,
      supplyPlan: {
        terenaCashPolicy: "TER-DEV-FISCAL-1",
        kind: "annual",
        periodStart: 40,
        lines: [
          { programId: "healthcare", percent: 95 },
          { programId: "education", percent: 90 },
        ],
      },
    });
  });

  it("files all seven Terena shared purposes, including defense, into the national docket", async () => {
    const f = fixture();
    const purposes = [
      "healthcare",
      "education",
      "socialSecurity",
      "defense",
      "infrastructure",
      "administration",
      "other",
    ] as const;
    const result = await fileTerenaBudgetMeasure(f.db, f.auth(f.president), f.president as never, {
      kind: "budget",
      lines: purposes.map((purpose) => ({ purpose, percent: 100 })),
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    const bill = await f.memory
      .collection("bills")
      .findOne({ _id: new ObjectId(String(result.body.billId)) });
    expect(
      (bill?.supplyPlan as { lines: Array<{ programId: string }> }).lines.map(
        (line) => line.programId
      )
    ).toEqual([...purposes]);
  });

  it("enacts a filed budget bill through the native supply process and applies its limit", async () => {
    const f = fixture();
    const filed = await fileTerenaBudgetMeasure(
      f.db,
      f.auth(f.assemblyMember),
      f.assemblyMember as never,
      {
        kind: "budget",
        lines: [{ purpose: "healthcare", percent: 80 }],
      }
    );
    expect(filed.status, JSON.stringify(filed.body)).toBe(201);
    const billId = String(filed.body.billId);
    const bill = await f.memory.collection("bills").findOne({ _id: new ObjectId(billId) });
    await f.memory
      .collection("bills")
      .updateOne({ _id: new ObjectId(billId) }, { $set: { status: "signed" } });
    sessionState.bound = true;
    try {
      const plan = bill?.supplyPlan as Parameters<typeof enactSupplyBill>[4];
      const result = await enactSupplyBill(f.db, { countryId: "TER" }, 26, billId, plan);
      expect(result).toBe("enacted");
    } finally {
      sessionState.bound = false;
    }
    const budget = await f.memory.collection("federalBudget").findOne({ _id: "TER" });
    const supply = budget?.legislativeSupply as {
      terenaCashLaws: Array<{
        billId: string;
        effectiveTurn: number;
        through: number;
        lines: unknown[];
      }>;
    };
    const law = supply.terenaCashLaws.find((row) => row.billId === billId);
    expect(law).toMatchObject({
      effectiveTurn: 40,
      through: 87,
      lines: [{ programId: "healthcare", percent: 80 }],
    });
    await f.memory
      .collection("gameState")
      .updateOne({ _id: "current" }, { $set: { currentTurn: 40 } });
    const view = await loadTerenaBudgetGovernance(f.db, null);
    expect(view?.activeLaw).toMatchObject({ billId, periodStart: 40, through: 87 });
    const row = (
      view?.rows as Array<{ purpose: string; percent: number; appropriated: number }>
    ).find((entry) => entry.purpose === "healthcare");
    expect(row?.percent).toBe(80);
    expect(row?.appropriated).toBeCloseTo(181_440_000_000, 4);
  });

  it("limits ministers to their own purposes and refuses people outside office", async () => {
    const f = fixture();
    const refusedOutsider = await fileTerenaBudgetMeasure(
      f.db,
      f.auth(f.outsider),
      f.outsider as never,
      { kind: "amendment", lines: [{ purpose: "healthcare", percent: 80 }] }
    );
    expect(refusedOutsider.status).toBe(403);
    const refusedScope = await fileTerenaBudgetMeasure(
      f.db,
      f.auth(f.healthMinister),
      f.healthMinister as never,
      { kind: "amendment", lines: [{ purpose: "education", percent: 80 }] }
    );
    expect(refusedScope.status).toBe(403);
    const filed = await fileTerenaBudgetMeasure(
      f.db,
      f.auth(f.healthMinister),
      f.healthMinister as never,
      { kind: "amendment", lines: [{ purpose: "healthcare", percent: 85 }] }
    );
    expect(filed.status, JSON.stringify(filed.body)).toBe(201);
    const bills = await f.memory.collection("bills").countDocuments();
    expect(bills).toBe(2);
  });

  it("records commitments, blocks overspending, and turns an unfunded delivery into an outstanding obligation", async () => {
    const f = fixture();
    const tooLarge = await authorizeTerenaProcurement(f.db, f.healthMinister as never, {
      purpose: "healthcare",
      title: "Imaging equipment",
      amount: 300_000_000_000,
      counterparty: { kind: "background" },
    });
    expect(tooLarge.status).toBe(400);
    const outsider = await authorizeTerenaProcurement(f.db, f.outsider as never, {
      purpose: "healthcare",
      title: "Imaging equipment",
      amount: 100,
      counterparty: { kind: "publicBuyer", accountId: "public-buyer:TER" },
    });
    expect(outsider.status).toBe(403);
    const authorized = await authorizeTerenaProcurement(f.db, f.healthMinister as never, {
      purpose: "healthcare",
      title: "Clinic supplies",
      amount: 1_000,
      counterparty: { kind: "publicBuyer", accountId: "public-buyer:TER" },
    });
    expect(authorized.status, JSON.stringify(authorized.body)).toBe(201);
    const orderId = String((authorized.body.order as { orderId: string }).orderId);
    let view = await loadTerenaBudgetGovernance(f.db, {
      characterId: f.healthMinister._id.toHexString(),
      name: f.healthMinister.name,
    });
    expect((view?.totals as { committed: number }).committed).toBe(1_000);
    const cancelled = await cancelTerenaProcurement(f.db, f.healthMinister as never, { orderId });
    expect(cancelled.status).toBe(200);

    const second = await authorizeTerenaProcurement(f.db, f.healthMinister as never, {
      purpose: "healthcare",
      title: "Clinic supplies",
      amount: 1_000,
      counterparty: { kind: "publicBuyer", accountId: "public-buyer:TER" },
    });
    expect(second.status).toBe(201);
    const outstandingOrderId = String((second.body.order as { orderId: string }).orderId);
    await f.memory
      .collection("federalBudget")
      .updateOne({ _id: "TER" }, { $set: { treasuryCashLocal: 5 } });
    const outstanding = await payTerenaProcurement(f.db, f.healthMinister as never, {
      orderId: outstandingOrderId,
    });
    expect(outstanding.status, JSON.stringify(outstanding.body)).toBe(200);
    expect(outstanding.body.paymentStatus).toBe("outstanding");
    view = await loadTerenaBudgetGovernance(f.db, null);
    expect((view?.totals as { paid: number }).paid).toBe(0);
    expect((view?.totals as { outstanding: number }).outstanding).toBe(1_000);
    expect(view?.obligations as Array<{ source: string; amount: number }>).toEqual([
      expect.objectContaining({ source: "procurement", amount: 1_000 }),
    ]);
    const order = (view?.procurements as Array<{ orderId: string; status: string }>).find(
      (row) => row.orderId === outstandingOrderId
    );
    expect(order?.status).toBe("outstanding");
    expect(
      (view?.rows as Array<{ purpose: string; floorPercent: number }>).find(
        (row) => row.purpose === "healthcare"
      )?.floorPercent
    ).toBe(1);
  });

  it("pays a delivered commitment through the fiscal settlement and marks it paid", async () => {
    const f = fixture();
    const authorized = await authorizeTerenaProcurement(f.db, f.healthMinister as never, {
      purpose: "healthcare",
      title: "Clinic supplies",
      amount: 1_000,
      counterparty: { kind: "publicBuyer", accountId: "public-buyer:TER" },
    });
    const orderId = String((authorized.body.order as { orderId: string }).orderId);
    const paid = await payTerenaProcurement(f.db, f.healthMinister as never, { orderId });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    expect(paid.body.paymentStatus).toBe("paid");
    const budget = await f.memory.collection("federalBudget").findOne({ _id: "TER" });
    expect(budget?.treasuryCashLocal).toBe(99_000);
    const supply = budget?.legislativeSupply as {
      cashSpentByPeriod: Record<string, Record<string, number>>;
      terenaProcurements: Array<{ orderId: string; status: string }>;
    };
    expect(supply.cashSpentByPeriod["1"]?.healthcare).toBe(1_000);
    expect(supply.terenaProcurements.find((row) => row.orderId === orderId)?.status).toBe("paid");
    const view = await loadTerenaBudgetGovernance(f.db, null);
    expect(view?.totals as { paid: number; committed: number; outstanding: number }).toMatchObject({
      paid: 1_000,
      committed: 0,
      outstanding: 0,
    });
  });
});
