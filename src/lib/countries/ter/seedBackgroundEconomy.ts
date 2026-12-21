import type { Db } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { withTerenaOpeningAdmission } from "./openingAdmission";
import { assertTerenaOpeningWorld } from "./seedEconomy";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { bondsCollection } from "@/lib/db/repositories/bonds";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { corporateSectorsCollection } from "@/lib/db/repositories/corporateSectors";
import type {
  TerenaBackgroundBookDoc,
  TerenaBackgroundSectorDoc,
} from "@/lib/db/types/backgroundEconomy";
import {
  backgroundBusinessSectorsCollection,
  backgroundEconomyBooksCollection,
} from "@/lib/db/repositories/backgroundEconomy";
import {
  buildTerenaBackgroundBook,
  buildTerenaBackgroundOpening,
  type TerenaNativeOpeningFacts,
} from "./rules/backgroundEconomy";

export interface TerenaBackgroundSeedResult {
  inserted: boolean;
  preserved: boolean;
  sectors: number;
  backgroundEmployed: number;
  explicitCorporateWorkers: number;
  annualBackgroundLabourIncomeLocal: number;
  annualBackgroundValueAddedLocal: number;
  annualBackgroundInvestmentLocal: number;
  commercialAssetsLocal: number;
}

export async function seedTerenaBackgroundEconomy(
  db: Db,
  now: Date
): Promise<TerenaBackgroundSeedResult> {
  await assertTerenaOpeningWorld(db);
  if (!Number.isFinite(now.getTime())) throw new Error("Invalid background economy timestamp");
  return withTerenaOpeningAdmission(db, () =>
    withSessionDb(db, async (tx) => {
      await assertTerenaOpeningWorld(tx);
      const books = backgroundEconomyBooksCollection(tx);
      const sectorBooks = backgroundBusinessSectorsCollection(tx);
      const existingBook = await books.findOne({ _id: "TER" });
      const existingSectorRows = existingBook
        ? await sectorBooks.find({ countryId: "TER" }).toArray()
        : [];
      const existingSectors = existingSectorRows.length;
      if (existingBook) {
        if (!existingBook.bank) {
          throw new Error("Preserved background economy opening failed version reconciliation");
        }
        const sectorDeposits = existingSectorRows.reduce(
          (sum, row) => sum + (row.depositsLocal ?? 0),
          0
        );
        const sectorLoans = existingSectorRows.reduce((sum, row) => sum + (row.loansLocal ?? 0), 0);
        const bankAssets =
          existingBook.bank.reservesLocal +
          existingBook.bank.householdLoansLocal +
          existingBook.bank.businessLoansLocal -
          existingBook.bank.loanLossAllowanceLocal +
          existingBook.bank.sovereignHoldingsLocal;
        const bankClaims =
          existingBook.bank.householdDepositsLocal +
          existingBook.bank.businessDepositsLocal +
          existingBook.bank.centralBankBorrowingLocal +
          existingBook.bank.equityLocal;
        const valid =
          existingBook.version === 1 &&
          existingBook.classification === "provisional calibration assumption" &&
          !!existingBook.opening &&
          existingSectors === 15 &&
          existingSectorRows.every(
            (row) => row.countryId === "TER" && row.currency === "TRN" && row.regions.length === 21
          ) &&
          Math.abs(sectorDeposits - existingBook.bank.businessDepositsLocal) <= 0.05 &&
          Math.abs(sectorLoans - existingBook.bank.businessLoansLocal) <= 0.05 &&
          Math.abs(bankAssets - bankClaims) <= Math.max(0.05, Math.abs(bankAssets) * 1e-12);
        if (!valid) {
          throw new Error("Preserved background economy opening failed version reconciliation");
        }
        return {
          inserted: false,
          preserved: true,
          sectors: existingSectors,
          backgroundEmployed: existingBook.opening.backgroundEmployed,
          explicitCorporateWorkers: existingBook.opening.explicitCorporateWorkersExcluded,
          annualBackgroundLabourIncomeLocal: existingBook.opening.annualBackgroundLabourIncomeLocal,
          annualBackgroundValueAddedLocal: existingBook.opening.annualBackgroundValueAddedLocal,
          annualBackgroundInvestmentLocal: existingBook.opening.annualBackgroundInvestmentLocal,
          commercialAssetsLocal: existingBook.opening.commercialAssetsLocal,
        };
      }
      if (existingSectors > 0)
        throw new Error("Background sector books exist without their aggregate bank book");
      const [world, bank, budget, bonds, corporations, sites] = await Promise.all([
        gameStateCollection(tx).findOne({ _id: "current" }, { projection: { currentTurn: 1 } }),
        centralBanksCollection(tx).findOne(
          { _id: "TER", countryId: "TER" },
          { projection: { externalBroadMoney: 1, primeRate: 1 } }
        ),
        federalBudgetCollection(tx).findOne(
          { _id: "TER", countryId: "TER" },
          { projection: { treasuryCashLocal: 1, "debt.principal": 1 } }
        ),
        bondsCollection(tx)
          .find(
            { countryId: "TER", issuerType: "sovereign" },
            { projection: { faceValue: 1, publicFloat: 1, centralBankHoldings: 1, totalIssued: 1 } }
          )
          .toArray(),
        corporationsCollection(tx)
          .find({ countryId: "TER" }, { projection: { _id: 1, type: 1 } })
          .toArray(),
        corporateSectorsCollection(tx)
          .find({ countryId: "TER" }, { projection: { corporationId: 1, workers: 1 } })
          .toArray(),
      ]);
      if (!world || !bank || !budget || bonds.length === 0)
        throw new Error("Native background economy dependencies are missing");
      if (world.currentTurn !== 0 && world.currentTurn !== 1)
        throw new Error("Background economy opening requires the opening clock");
      const externalBroadMoney = bank.externalBroadMoney;
      const treasuryCash = budget.treasuryCashLocal;
      const debtPrincipal = budget.debt?.principal;
      const policyRate = bank.primeRate;
      if (
        typeof externalBroadMoney !== "number" ||
        !Number.isFinite(externalBroadMoney) ||
        typeof treasuryCash !== "number" ||
        typeof debtPrincipal !== "number" ||
        typeof policyRate !== "number"
      )
        throw new Error("Native opening monetary records are incomplete");
      let centralBankSovereign = 0;
      let institutionalCustody = 0;
      let instrumentFace = 0;
      for (const bond of bonds) {
        centralBankSovereign += (bond.centralBankHoldings ?? 0) * bond.faceValue;
        institutionalCustody += (bond.publicFloat ?? 0) * bond.faceValue;
        instrumentFace += bond.totalIssued ?? 0;
      }
      if (Math.abs(instrumentFace - debtPrincipal) > 0.05)
        throw new Error("Sovereign instruments do not reconcile with native debt principal");
      const corporationType = new Map<string, string>();
      for (const corporation of corporations) {
        if (typeof corporation.type !== "string" || !corporation.type)
          throw new Error("Explicit corporation is missing its native sector type");
        corporationType.set(corporation._id.toHexString(), corporation.type);
      }
      const explicitBySector: Record<string, number> = {};
      let explicitWorkers = 0;
      for (const site of sites) {
        const type = corporationType.get(site.corporationId.toHexString());
        if (!type) throw new Error("Opening site belongs to a corporation outside the roster");
        const workers = site.workers ?? 0;
        if (!Number.isSafeInteger(workers) || workers < 0)
          throw new Error("Opening site headcount is invalid");
        explicitBySector[type] = (explicitBySector[type] ?? 0) + workers;
        explicitWorkers += workers;
      }
      const opening = buildTerenaBackgroundOpening(explicitBySector, world.currentTurn);
      const facts: TerenaNativeOpeningFacts = {
        externalBroadMoneyLocal: externalBroadMoney,
        treasuryCashLocal: treasuryCash,
        centralBankSovereignHoldingsLocal: centralBankSovereign,
        institutionalSovereignCustodyLocal: institutionalCustody,
        governmentDebtPrincipalLocal: debtPrincipal,
        policyRatePercent: policyRate,
        openingTurn: world.currentTurn,
      };
      const { book, sectors } = buildTerenaBackgroundBook(opening, facts);
      if (
        book.opening.explicitCorporateWorkersExcluded !== explicitWorkers ||
        opening.snapshot.explicitCorporateWorkers !== explicitWorkers
      )
        throw new Error("Opening corporate headcount allocation does not reconcile");
      const bookDoc: TerenaBackgroundBookDoc = {
        ...book,
        sovereignCustodyBondIds: bonds.map((bond) => bond._id.toHexString()),
        seededAt: now,
        updatedAt: now,
      };
      const sectorDocs: TerenaBackgroundSectorDoc[] = sectors;
      await books.insertOne(bookDoc);
      await sectorBooks.insertMany(sectorDocs);
      return {
        inserted: true,
        preserved: false,
        sectors: sectorDocs.length,
        backgroundEmployed: book.opening.backgroundEmployed,
        explicitCorporateWorkers: book.opening.explicitCorporateWorkersExcluded,
        annualBackgroundLabourIncomeLocal: book.opening.annualBackgroundLabourIncomeLocal,
        annualBackgroundValueAddedLocal: book.opening.annualBackgroundValueAddedLocal,
        annualBackgroundInvestmentLocal: book.opening.annualBackgroundInvestmentLocal,
        commercialAssetsLocal: book.opening.commercialAssetsLocal,
      };
    })
  );
}
