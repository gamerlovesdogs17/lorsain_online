import type { Db } from "mongodb";
import {
  backgroundBusinessSectorsCollection,
  backgroundEconomyBooksCollection,
} from "@/lib/db/repositories/backgroundEconomy";
import { statesCollection } from "@/lib/db/repositories/states";
import type {
  TerenaBackgroundBankState,
  TerenaBackgroundCycleSummary,
  TerenaBackgroundHouseholdsState,
  TerenaBackgroundSectorDoc,
} from "@/lib/db/types/backgroundEconomy";

export interface LivingEconomyRegion {
  regionId: string;
  name: string;
  employed: number;
  annualWageBillLocal: number;
  householdDepositsLocal: number;
  householdLoansLocal: number;
  businessDepositsLocal: number;
  businessLoansLocal: number;
  sectorValueAddedLocal: number;
  conditionsIndex: number;
  lastConsumptionLocal: number;
  lastPayrollLocal: number;
}

type HouseholdRegionExtras = {
  conditionsIndex?: number;
  lastConsumptionLocal?: number;
  lastPayrollLocal?: number;
};

type SectorRegionExtras = {
  payrollPaidLastTurnLocal?: number;
};

export interface TerenaLivingEconomyView {
  available: true;
  turn: number;
  cycleSequence: number;
  settlementTurn: number;
  classification: "provisional calibration assumption";
  bank: TerenaBackgroundBankState;
  restrictions: string[];
  households: TerenaBackgroundHouseholdsState;
  sectors: TerenaBackgroundSectorDoc[];
  regions: LivingEconomyRegion[];
  recentCycles: TerenaBackgroundCycleSummary[];
  links: { business: string; budget: string };
  disclosures: string[];
}

function bankRestrictions(bank: TerenaBackgroundBankState): string[] {
  const restrictions: string[] = [];
  if (bank.capitalStanding === "insolvent") {
    restrictions.push("New lending is halted because the aggregate bank has no positive equity.");
  } else if (bank.capitalStanding === "restricted") {
    restrictions.push(
      "New lending is restricted while capital or reserves sit below the minimum ratios."
    );
  }
  if (bank.centralBankBorrowingLocal > 0.005) {
    restrictions.push("The aggregate bank has drawn emergency central bank borrowing.");
  }
  return restrictions;
}

/** Read the Terena living-economy books for the national economy page. */
export async function buildTerenaLivingEconomy(db: Db): Promise<TerenaLivingEconomyView | null> {
  const [book, sectors, states] = await Promise.all([
    backgroundEconomyBooksCollection(db).findOne({ _id: "TER" }),
    backgroundBusinessSectorsCollection(db).find({ countryId: "TER" }).toArray(),
    statesCollection(db)
      .find({ countryId: "TER" })
      .project<{ _id: string; name: string }>({ _id: 1, name: 1 })
      .toArray(),
  ]);
  if (!book) return null;
  const stateNames = new Map(states.map((row) => [String(row._id), row.name]));
  const regionMap = new Map<string, LivingEconomyRegion>();
  const ensureRegion = (regionId: string): LivingEconomyRegion => {
    const existing = regionMap.get(regionId);
    if (existing) return existing;
    const created: LivingEconomyRegion = {
      regionId,
      name: stateNames.get(regionId) ?? regionId,
      employed: 0,
      annualWageBillLocal: 0,
      householdDepositsLocal: 0,
      householdLoansLocal: 0,
      businessDepositsLocal: 0,
      businessLoansLocal: 0,
      sectorValueAddedLocal: 0,
      conditionsIndex: 100,
      lastConsumptionLocal: 0,
      lastPayrollLocal: 0,
    };
    regionMap.set(regionId, created);
    return created;
  };
  for (const sector of sectors) {
    for (const region of sector.regions) {
      const row = ensureRegion(String(region.regionId));
      row.employed += region.employees;
      row.annualWageBillLocal += region.annualLabourIncomeLocal;
      row.businessDepositsLocal += region.depositsLocal;
      row.businessLoansLocal += region.loansLocal;
      row.sectorValueAddedLocal += region.annualValueAddedLocal;
      row.lastPayrollLocal += (region as SectorRegionExtras).payrollPaidLastTurnLocal ?? 0;
    }
  }
  for (const region of book.households.byRegion) {
    const row = ensureRegion(String(region.regionId));
    const extras = region as HouseholdRegionExtras;
    row.householdDepositsLocal += region.depositsLocal;
    row.householdLoansLocal += region.loansLocal;
    if (typeof extras.conditionsIndex === "number" && Number.isFinite(extras.conditionsIndex)) {
      row.conditionsIndex = extras.conditionsIndex;
    }
    row.lastConsumptionLocal += extras.lastConsumptionLocal ?? 0;
  }
  const sortedSectors = [...sectors].sort(
    (a, b) => b.annualValueAddedLocal - a.annualValueAddedLocal
  );
  return {
    available: true,
    turn: book.lastProcessedTurn,
    cycleSequence: book.cycleSequence,
    settlementTurn: book.sovereignSettlementTurn ?? book.lastProcessedTurn,
    classification: book.classification,
    bank: book.bank,
    restrictions: bankRestrictions(book.bank),
    households: book.households,
    sectors: sortedSectors,
    regions: [...regionMap.values()].sort(
      (a, b) => b.sectorValueAddedLocal - a.sectorValueAddedLocal
    ),
    recentCycles: book.recentCycles,
    links: { business: "/country/ter/stockmarket", budget: "/country/ter/budget/appropriations" },
    disclosures: [
      "The aggregate commercial bank is a provisional national book, not an independently chartered bank that players can open or operate. Private banking stays disabled.",
      "Background sector and regional figures are provisional calibration aggregates. They are not individually simulated firms.",
      "Bank deposits and loans include the explicit corporate sector only where stated. Player companies report their own accounts on their company page.",
    ],
  };
}
