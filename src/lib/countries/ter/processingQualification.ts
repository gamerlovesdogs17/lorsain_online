/**
 * Terena opening-host admission checks persisted native dependencies before a turn.
 * It authorizes neither ordinary players, autonomous institutions nor shipping.
 */
import { ObjectId, type Db } from "mongodb";
import type { GameState } from "@/lib/db/types/gameState";
import { loadCountryTiers } from "@/lib/country/countryTier";
import { statesCollection } from "@/lib/db/repositories/states";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { centralBanksCollection } from "@/lib/db/repositories/centralBanks";
import { stateResourceCapacityCollection } from "@/lib/db/repositories/stateResourceCapacity";
import { getEnergyPlantsCollection } from "@/lib/db/collections/energyPlants";
import { getInfraProjectsCollection } from "@/lib/db/collections/infraProjects";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { billsCollection } from "@/lib/db/repositories/bills";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";
import { systemSettingsCollection } from "@/lib/db/repositories/systemSettings";
import { gameHealthSnapshotsCollection } from "@/lib/db/repositories/gameHealthSnapshots";
import { activeSupplyGrant, supplyStatus } from "@/lib/appropriations/rules";
import { terenaCashLawProblem } from "./rules/fiscalAuthority";
import { COUNTRY_CONFIGS } from "@/lib/constants/countries";
import { openingProcessingGaps } from "./rules/openingProcessing";
import {
  internalAlphaProcessingGaps,
  TERENA_INTERNAL_ALPHA_DATABASE,
} from "./rules/internalAlphaProcessing";
import {
  livingWorldProcessingGaps,
  TERENA_LIVING_WORLD_DATABASE,
} from "./rules/livingWorldProcessing";
import {
  isTerenaOpeningFiscalProposal,
  isTerenaAnnualRenewalProposal,
  hasUniqueApprovedTerenaFiscalProposals,
} from "./rules/fiscalContinuation";
import { loadTerenaFiscalContinuation } from "./loadFiscalContinuation";
import { isTerenaRankedPresidentialElection } from "./rules/presidentialElection";
import { terenaPresidentialElectionTimeline } from "./rules/electionCalendar";

export function loadTerenaProcessingBills(db: Db) {
  return billsCollection(db)
    .find(
      { status: { $nin: ["failed", "withdrawn", "vetoed"] } },
      {
        projection: {
          countryId: 1,
          category: 1,
          originChamber: 1,
          currentChamber: 1,
          supplyPlan: 1,
          provisions: 1,
          status: 1,
          supplyOutcome: 1,
          sponsorId: 1,
          sponsorNppId: 1,
        },
      }
    )
    .toArray();
}

export async function terenaOpeningProcessingRefusal(
  db: Db,
  state: GameState | null,
  assertion: { databaseName: string; expectedTurn: number }
): Promise<string | null> {
  if (
    assertion.databaseName !== db.databaseName ||
    !/^lorsain-2-dev-terena-processing-[a-z0-9-]+$/.test(db.databaseName) ||
    !db.client.options.hosts?.length ||
    db.client.options.hosts.some(
      (host) => !["127.0.0.1", "localhost", "::1"].includes(host.host ?? "")
    )
  )
    return "Opening processing requires an exact isolated loopback target assertion";
  const hello = await db.admin().command({ hello: 1 });
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true)
    return "Opening processing requires the writable local rs0";
  const [
    tiers,
    regions,
    players,
    ministers,
    offices,
    companies,
    budget,
    bank,
    resources,
    energy,
    transport,
    elections,
    bills,
    config,
    healthConfig,
    priorHealth,
  ] = await Promise.all([
    loadCountryTiers(db),
    statesCollection(db)
      .find({}, { projection: { population: 1, countryId: 1 } })
      .toArray(),
    charactersCollection(db).countDocuments(),
    cabinetMembersCollection(db).countDocuments({ countryId: "TER" }),
    electedOfficialsCollection(db)
      .find({ countryId: "TER" }, { projection: { officeType: 1, characterId: 1, nppId: 1 } })
      .toArray(),
    corporationsCollection(db).countDocuments({ countryId: "TER" }),
    federalBudgetCollection(db).findOne({ _id: "TER" }),
    centralBanksCollection(db).findOne({ _id: "TER" }, { projection: { externalBroadMoney: 1 } }),
    stateResourceCapacityCollection(db).countDocuments({ countryId: "TER" }),
    getEnergyPlantsCollection(db).countDocuments({ countryId: "TER" }),
    getInfraProjectsCollection(db).countDocuments({ countryId: "TER", status: "operational" }),
    electionsCollection(db)
      .find(
        { countryId: "TER", status: { $in: ["active", "upcoming", "completed"] } },
        {
          projection: {
            countryId: 1,
            electionType: 1,
            state: 1,
            totalSeats: 1,
            cycle: 1,
            status: 1,
            electionYear: 1,
            startTurn: 1,
            primaryEndTurn: 1,
            endTurn: 1,
            terenaPresidentialMandate: 1,
          },
        }
      )
      .toArray(),
    loadTerenaProcessingBills(db),
    gameConfigCollection(db).findOne({ _id: "default" }),
    systemSettingsCollection(db).findOne({ _id: "healthConfig" }),
    gameHealthSnapshotsCollection(db).findOne(
      { turn: state?.currentTurn ?? 0 },
      { projection: { health: 1 }, sort: { timestamp: -1 } }
    ),
  ]);
  const held = (office: string) =>
    offices.some(
      (row) => row.officeType === office && (row.nppId != null || row.characterId != null)
    );
  const supply = supplyStatus(
    budget?.legislativeSupply,
    (state?.currentTurn ?? 0) + 1,
    state?.appropriationsStartTurn ?? null,
    COUNTRY_CONFIGS.TER.fiscalYearStartTurnInYear
  );
  const nextTurn = (state?.currentTurn ?? 0) + 1;
  const activeGrant = activeSupplyGrant(budget?.legislativeSupply, nextTurn);
  const cashLaw = budget?.legislativeSupply?.terenaCashLaws?.find(
    (row) => row.billId === activeGrant?.billId
  );
  const enactedCashSupply =
    !!cashLaw &&
    !terenaCashLawProblem(cashLaw, nextTurn) &&
    !!(await billsCollection(db).findOne(
      {
        _id: new ObjectId(cashLaw.billId),
        countryId: "TER",
        category: "appropriations",
        status: { $in: ["signed", "veto_override"] },
        "supplyPlan.terenaCashPolicy": cashLaw.policy,
      },
      { projection: { _id: 1 } }
    ));
  const qualifiedBills = bills.filter(
    (bill) =>
      (isTerenaOpeningFiscalProposal(bill) || isTerenaAnnualRenewalProposal(bill)) &&
      offices.some(
        (office) =>
          office.officeType === "terAssembly" && office.nppId && office.nppId.equals(bill.sponsorId)
      )
  );
  const fiscalContinuation =
    state && budget
      ? await loadTerenaFiscalContinuation(
          db,
          state,
          budget,
          bank?.externalBroadMoney ?? -1,
          hasUniqueApprovedTerenaFiscalProposals(qualifiedBills)
        )
      : undefined;
  const expectedPresidentialElection = state
    ? elections.filter((row) => {
        if (row.countryId !== "TER" || !isTerenaRankedPresidentialElection(row)) return false;
        if (!["active", "upcoming", "completed"].includes(row.status)) return false;
        if (!Number.isSafeInteger(row.cycle) || row.cycle < 1) return false;
        try {
          const timeline = terenaPresidentialElectionTimeline({
            startingYear: state.startingYear ?? 0,
            pollDate: row.terenaPresidentialMandate!.pollDate,
          });
          return (
            row.cycle === timeline.cycle &&
            row.electionYear === Number(timeline.pollDate.slice(0, 4)) &&
            row.startTurn === timeline.startTurn &&
            row.primaryEndTurn === timeline.primaryEndTurn &&
            row.endTurn === timeline.endTurn
          );
        } catch {
          return false;
        }
      }).length
    : 0;
  const pendingElections = elections.length - expectedPresidentialElection;
  const gaps = openingProcessingGaps({
    database: db.databaseName,
    expectedTurn: assertion.expectedTurn,
    turn: state?.currentTurn ?? 0,
    initialized: state?.developmentInitialization?.version === 1,
    preset: state?.preset,
    countries: tiers.registeredIds,
    players,
    autonomyOff:
      state?.nppAutonomyLevel === "off" &&
      state.nppAutonomyEnabled === false &&
      state.nppCorpStrategyEnabled === false &&
      config?.nppEconomyEnabled === false,
    turnoverOff: state?.nppTurnoverEnabled === false,
    privateBankingOff: config?.privateBankingEnabled === false,
    appropriationsOn: state?.appropriationsEnabled === true && state.appropriationsStartTurn === 1,
    openingSupply:
      supply.status === "opening" &&
      budget?.fiscalYear === 2028 &&
      (supply.fundedThrough ?? 0) >= (state?.currentTurn ?? 0) + 1,
    enactedCashSupply,
    fiscalContinuation,
    fundedProduction:
      config?.marketSystemMode === "plants" &&
      typeof config.producerMarketLiveFromTurn === "number" &&
      config.producerMarketLiveFromTurn <= (state?.currentTurn ?? 0) &&
      !!state?.producerOpening,
    regions: regions.every((row) => row.countryId === "TER") ? regions.length : 0,
    population: regions.reduce((sum, row) => sum + row.population, 0),
    ministries: ministers,
    // Every authorized seat keeps its native row even while vacant; a lawful
    // by-election vacancy must not disqualify the isolated world.
    assembly: offices.filter((row) => row.officeType === "terAssembly").length,
    president: held("president"),
    speaker: held("speaker"),
    companies,
    monetary: typeof bank?.externalBroadMoney === "number" && budget?.currencyCode === "TRN",
    resources,
    energy,
    transport,
    pendingInstitutionalWork:
      pendingElections +
      bills.filter((bill) => bill.status !== "signed" && !qualifiedBills.includes(bill)).length,
    expectedPresidentialElection,
    integrityEveryTurn: healthConfig?.integrityCheckCadenceTurns === 1,
    previousTurnQualified:
      priorHealth?.health?.qualification === "passing" && priorHealth.health.warningCount === 0,
    conservedHouseholds:
      config?.producerDemandScaleRampStage === 2 &&
      config.producerDemandScaleRampConserveM2 === true,
  });
  return gaps.length ? `Terena opening processing is not qualified: ${gaps.join("; ")}` : null;
}

export async function terenaInternalAlphaProcessingRefusal(
  db: Db,
  state: GameState | null,
  assertion: { databaseName: string; expectedTurn: number }
): Promise<string | null> {
  if (
    assertion.databaseName !== db.databaseName ||
    !TERENA_INTERNAL_ALPHA_DATABASE.test(db.databaseName) ||
    !db.client.options.hosts?.length ||
    db.client.options.hosts.some(
      (host) => !["127.0.0.1", "localhost", "::1"].includes(host.host ?? "")
    )
  )
    return "Internal Alpha processing requires an exact isolated loopback target assertion";
  const hello = await db.admin().command({ hello: 1 });
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true)
    return "Internal Alpha processing requires the writable local rs0";
  const [
    tiers,
    regions,
    ministers,
    offices,
    companies,
    budget,
    bank,
    resources,
    energy,
    transport,
    config,
    healthConfig,
  ] = await Promise.all([
    loadCountryTiers(db),
    statesCollection(db)
      .find({}, { projection: { population: 1, countryId: 1 } })
      .toArray(),
    cabinetMembersCollection(db).countDocuments({ countryId: "TER" }),
    electedOfficialsCollection(db)
      .find({ countryId: "TER" }, { projection: { officeType: 1, characterId: 1, nppId: 1 } })
      .toArray(),
    corporationsCollection(db).countDocuments({ countryId: "TER" }),
    federalBudgetCollection(db).findOne({ _id: "TER" }, { projection: { currencyCode: 1 } }),
    centralBanksCollection(db).findOne({ _id: "TER" }, { projection: { externalBroadMoney: 1 } }),
    stateResourceCapacityCollection(db).countDocuments({ countryId: "TER" }),
    getEnergyPlantsCollection(db).countDocuments({ countryId: "TER" }),
    getInfraProjectsCollection(db).countDocuments({ countryId: "TER", status: "operational" }),
    gameConfigCollection(db).findOne({ _id: "default" }),
    systemSettingsCollection(db).findOne({ _id: "healthConfig" }),
  ]);
  const held = (office: string) =>
    offices.some(
      (row) => row.officeType === office && (row.nppId != null || row.characterId != null)
    );
  const gaps = internalAlphaProcessingGaps({
    database: db.databaseName,
    expectedTurn: assertion.expectedTurn,
    turn: state?.currentTurn ?? 0,
    initialized: state?.developmentInitialization?.version === 1,
    preset: state?.preset,
    countries: tiers.registeredIds,
    autonomyOff:
      state?.nppAutonomyLevel === "off" &&
      state.nppAutonomyEnabled === false &&
      state.nppCorpStrategyEnabled === false &&
      config?.nppEconomyEnabled === false,
    turnoverOff: state?.nppTurnoverEnabled === false,
    privateBankingOff: config?.privateBankingEnabled === false,
    appropriationsOn: state?.appropriationsEnabled === true && state.appropriationsStartTurn === 1,
    conservedHouseholds:
      config?.producerDemandScaleRampStage === 2 &&
      config.producerDemandScaleRampConserveM2 === true,
    regions: regions.every((row) => row.countryId === "TER") ? regions.length : 0,
    population: regions.reduce((sum, row) => sum + row.population, 0),
    ministries: ministers,
    // Every authorized seat keeps its native row even while vacant; a lawful
    // by-election vacancy must not disqualify the isolated world.
    assembly: offices.filter((row) => row.officeType === "terAssembly").length,
    president: held("president"),
    speaker: held("speaker"),
    companies,
    monetary: typeof bank?.externalBroadMoney === "number" && budget?.currencyCode === "TRN",
    resources,
    energy,
    transport,
    integrityEveryTurn: healthConfig?.integrityCheckCadenceTurns === 1,
  });
  return gaps.length
    ? `Terena Internal Alpha processing is not qualified: ${gaps.join("; ")}`
    : null;
}

export async function terenaLivingWorldProcessingRefusal(
  db: Db,
  state: GameState | null,
  assertion: { databaseName: string; expectedTurn: number }
): Promise<string | null> {
  if (
    assertion.databaseName !== db.databaseName ||
    !TERENA_LIVING_WORLD_DATABASE.test(db.databaseName) ||
    !db.client.options.hosts?.length ||
    db.client.options.hosts.some(
      (host) => !["127.0.0.1", "localhost", "::1"].includes(host.host ?? "")
    )
  )
    return "Living World processing requires an exact isolated loopback target assertion";
  const hello = await db.admin().command({ hello: 1 });
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true)
    return "Living World processing requires the writable local rs0";
  const [
    tiers,
    regions,
    ministers,
    offices,
    companies,
    budget,
    bank,
    resources,
    energy,
    transport,
    config,
    healthConfig,
  ] = await Promise.all([
    loadCountryTiers(db),
    statesCollection(db)
      .find({}, { projection: { population: 1, countryId: 1 } })
      .toArray(),
    cabinetMembersCollection(db).countDocuments({ countryId: "TER" }),
    electedOfficialsCollection(db)
      .find({ countryId: "TER" }, { projection: { officeType: 1, characterId: 1, nppId: 1 } })
      .toArray(),
    corporationsCollection(db).countDocuments({ countryId: "TER" }),
    federalBudgetCollection(db).findOne({ _id: "TER" }, { projection: { currencyCode: 1 } }),
    centralBanksCollection(db).findOne({ _id: "TER" }, { projection: { externalBroadMoney: 1 } }),
    stateResourceCapacityCollection(db).countDocuments({ countryId: "TER" }),
    getEnergyPlantsCollection(db).countDocuments({ countryId: "TER" }),
    getInfraProjectsCollection(db).countDocuments({ countryId: "TER", status: "operational" }),
    gameConfigCollection(db).findOne({ _id: "default" }),
    systemSettingsCollection(db).findOne({ _id: "healthConfig" }),
  ]);
  const held = (office: string) =>
    offices.some(
      (row) => row.officeType === office && (row.nppId != null || row.characterId != null)
    );
  const gaps = livingWorldProcessingGaps({
    database: db.databaseName,
    expectedTurn: assertion.expectedTurn,
    turn: state?.currentTurn ?? 0,
    initialized: state?.developmentInitialization?.version === 1,
    preset: state?.preset,
    countries: tiers.registeredIds,
    autonomyOff:
      state?.nppAutonomyLevel === "off" &&
      state.nppAutonomyEnabled === false &&
      state.nppCorpStrategyEnabled === false &&
      config?.nppEconomyEnabled === false,
    politicalAutonomyOn: state?.terenaPoliticalAutonomyEnabled !== false,
    turnoverOn: state?.nppTurnoverEnabled === true,
    partyRenewalOn: state?.nppPartyRenewalEnabled === true,
    privateBankingOff: config?.privateBankingEnabled === false,
    appropriationsOn: state?.appropriationsEnabled === true && state.appropriationsStartTurn === 1,
    conservedHouseholds:
      config?.producerDemandScaleRampStage === 2 &&
      config.producerDemandScaleRampConserveM2 === true,
    regions: regions.every((row) => row.countryId === "TER") ? regions.length : 0,
    population: regions.reduce((sum, row) => sum + row.population, 0),
    ministries: ministers,
    assembly: offices.filter((row) => row.officeType === "terAssembly").length,
    president: held("president"),
    speaker: held("speaker"),
    companies,
    monetary: typeof bank?.externalBroadMoney === "number" && budget?.currencyCode === "TRN",
    resources,
    energy,
    transport,
    integrityEveryTurn: healthConfig?.integrityCheckCadenceTurns === 1,
  });
  return gaps.length ? `Terena Living World processing is not qualified: ${gaps.join("; ")}` : null;
}
