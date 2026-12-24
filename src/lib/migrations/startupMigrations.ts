import type { Db } from "mongodb";
import type { Migration, MigrationContext, MigrationResult } from "./types";
import { runMigrations, type RunSummary } from "./runner";
import { resolveAppropriationsStartTurn } from "@/lib/appropriations/runtimeFlag";
import { gameStateCollection } from "@/lib/db/repositories/gameState";

type EntryModule = { migration: Migration };

/**
 * Entry modules load only when the runner reaches them. Applied data repairs
 * stay out of the web process heap; forced index migrations still execute
 * every boot.
 */
const STARTUP_MIGRATION_LOADERS: Record<string, () => Promise<EntryModule>> = {
  "2026-12-14-unify-reset-treasury-cash": () =>
    import("./entries/2026-12-14-unify-reset-treasury-cash"),
  "2026-12-22-terena-history-read-indexes": () =>
    import("./entries/2026-12-22-terena-history-read-indexes"),
  "2026-12-22-terena-npp-native-political-records": () =>
    import("./entries/2026-12-22-terena-npp-native-political-records"),
  "2026-12-23-terena-law-code-baseline": () =>
    import("./entries/2026-12-23-terena-law-code-baseline"),
  "2026-12-24-terena-law-code-reconcile": () =>
    import("./entries/2026-12-24-terena-law-code-reconcile"),
  "2026-12-24-terena-opening-institutions": () =>
    import("./entries/2026-12-24-terena-opening-institutions"),
  "2026-12-24-storage-index-hygiene": () => import("./entries/2026-12-24-storage-index-hygiene"),
  "2026-12-07-federal-appropriations-sponsors": () =>
    import("./entries/2026-12-07-federal-appropriations-sponsors"),
  "2026-12-07-appropriations-period-indexes": () =>
    import("./entries/2026-12-07-appropriations-period-indexes"),
  "2026-12-01-cabinet-directives-index": () =>
    import("./entries/2026-12-01-cabinet-directives-index"),
  "2026-12-01-funded-price-pace-decouple": () =>
    import("./entries/2026-12-01-funded-price-pace-decouple"),
  "2026-12-01-npp-public-positions-index": () =>
    import("./entries/2026-12-01-npp-public-positions-index"),
  "2026-11-30-party-funds-vote-index": () => import("./entries/2026-11-30-party-funds-vote-index"),
  "2026-11-26-cn-wiki-purge-availability": () =>
    import("./entries/2026-11-26-cn-wiki-purge-availability"),
  "2026-11-26-supply-agreement-plan-index": () =>
    import("./entries/2026-11-26-supply-agreement-plan-index"),
  "wartime-crisis-description": () => import("./entries/wartime-crisis-description"),
  "crisis-fade-descriptions": () => import("./entries/crisis-fade-descriptions"),
  "2026-11-20-corporations-wiki-margins": () =>
    import("./entries/2026-11-20-corporations-wiki-margins"),
  "2026-11-16-nationalization-site-identity": () =>
    import("./entries/2026-11-16-nationalization-site-identity"),
  "2026-11-17-move-fracking-to-extraction": () =>
    import("./entries/2026-11-17-move-fracking-to-extraction"),
  "2026-11-17-linear-build-delivery": () => import("./entries/2026-11-17-linear-build-delivery"),
  "2026-11-16-split-renewables-power-method": () =>
    import("./entries/2026-11-16-split-renewables-power-method"),
  "2026-11-09-successor-tax-types": () => import("./entries/2026-11-09-successor-tax-types"),
  "2026-10-16-income-tax-tiers": () => import("./entries/2026-10-16-income-tax-tiers"),
  "2026-10-21-backfill-mechanical-law-types": () =>
    import("./entries/2026-10-21-backfill-mechanical-law-types"),
  "2026-11-08-crisis-v2-indexes": () => import("./entries/2026-11-08-crisis-v2-indexes"),
  "2026-11-09-crisis-v2-lever-indexes": () =>
    import("./entries/2026-11-09-crisis-v2-lever-indexes"),
  "2026-11-10-crisis-v2-consequence-indexes": () =>
    import("./entries/2026-11-10-crisis-v2-consequence-indexes"),
  "2026-11-11-crisis-v2-population-order-indexes": () =>
    import("./entries/2026-11-11-crisis-v2-population-order-indexes"),
  "2026-10-23-bank-money-move-unprojected-index": () =>
    import("./entries/2026-10-23-bank-money-move-unprojected-index"),
  "2026-10-26-turn-growth-indexes": () => import("./entries/2026-10-26-turn-growth-indexes"),
  "2026-10-27-player-read-indexes": () => import("./entries/2026-10-27-player-read-indexes"),
  "2026-10-23-drop-log-text-indexes": () => import("./entries/2026-10-23-drop-log-text-indexes"),
  "2026-10-15-income-tax-policy-parity": () =>
    import("./entries/2026-10-15-income-tax-policy-parity"),
  "2026-10-14-government-contract-bidding": () =>
    import("./entries/2026-10-14-government-contract-bidding"),
  "2026-10-14-contest-account-history": () =>
    import("./entries/2026-10-14-contest-account-history"),
  "2026-10-15-live-world-npp-autonomy-v6": () =>
    import("./entries/2026-10-15-live-world-npp-autonomy-v6"),
  "2026-10-09-corporate-fund-positions": () =>
    import("./entries/2026-10-09-corporate-fund-positions"),
  "2026-10-04-bank-failure-politics-index": () =>
    import("./entries/2026-10-04-bank-failure-politics-index"),
  "2026-10-04-bank-prop-forex-fee-index": () =>
    import("./entries/2026-10-04-bank-prop-forex-fee-index"),
  "2026-09-03-repair-orphan-index-fund-state": () =>
    import("./entries/2026-09-03-repair-orphan-index-fund-state"),
  "2026-09-03-equity-market-pools": () => import("./entries/2026-09-03-equity-market-pools"),
  "2026-09-03-bond-market-pools": () => import("./entries/2026-09-03-bond-market-pools"),
  "2026-09-10-provider-identity-indexes": () =>
    import("./entries/2026-09-10-provider-identity-indexes"),
  "2026-09-11-central-bank-pricing-phase-in": () =>
    import("./entries/2026-09-11-central-bank-pricing-phase-in"),
  "2026-09-30-long-horizon-telemetry-indexes": () =>
    import("./entries/2026-09-30-long-horizon-telemetry-indexes"),
  "2026-09-30-apple-provider-identity-index": () =>
    import("./entries/2026-09-30-apple-provider-identity-index"),
  "2026-09-17-uk-dual-ministry-role-slot": () =>
    import("./entries/2026-09-17-uk-dual-ministry-role-slot"),
  "2026-10-04-political-media-order-indexes": () =>
    import("./entries/2026-10-04-political-media-order-indexes"),
  "2026-10-04-bank-treasury-trade-indexes": () =>
    import("./entries/2026-10-04-bank-treasury-trade-indexes"),
  "2026-10-04-construction-service-lease-index": () =>
    import("./entries/2026-10-04-construction-service-lease-index"),
  "2026-10-04-media-product-projects-v1-index": () =>
    import("./entries/2026-10-04-media-product-projects-v1-index"),
  "2026-10-04-manufacturing-product-projects-v2-index": () =>
    import("./entries/2026-10-04-manufacturing-product-projects-v2-index"),
  "2026-10-04-underwriting-recovery-indexes": () =>
    import("./entries/2026-10-04-underwriting-recovery-indexes"),
  "2026-10-05-advertising-agreement-indexes": () =>
    import("./entries/2026-10-05-advertising-agreement-indexes"),
  "2026-10-08-product-venture-indexes": () =>
    import("./entries/2026-10-08-product-venture-indexes"),
  "2026-10-09-campaign-field-office-indexes": () =>
    import("./entries/2026-10-09-campaign-field-office-indexes"),
  "2026-10-09-market-cap-tick-indexes": () =>
    import("./entries/2026-10-09-market-cap-tick-indexes"),
  "2026-10-10-supply-agreement-status-index": () =>
    import("./entries/2026-10-10-supply-agreement-status-index"),
  "2026-11-10-navair-basing-index": () => import("./entries/2026-11-10-navair-basing-index"),
  "2026-10-09-subhour-wiki-cadence": () => import("./entries/2026-10-09-subhour-wiki-cadence"),
  "2026-11-21-faq-party-leadership": () => import("./entries/2026-11-21-faq-party-leadership"),
  "2026-11-09-jp-law-lean-effects": () => import("./entries/2026-11-09-jp-law-lean-effects"),
  "2026-11-10-financial-tx-log-turn-order-index": () =>
    import("./entries/2026-11-10-financial-tx-log-turn-order-index"),
  "2026-11-11-bucket-approvals-rename": () =>
    import("./entries/2026-11-11-bucket-approvals-rename"),
  "2026-11-11-region-group-drift-to-buckets": () =>
    import("./entries/2026-11-11-region-group-drift-to-buckets"),
  "2026-10-16-scotus-career-achievements": () =>
    import("./entries/2026-10-16-scotus-career-achievements"),
};

const lazyMigrations = new Map<string, Migration>();

function lazyMigration(id: string, idempotent: boolean): Migration {
  const existing = lazyMigrations.get(id);
  if (existing) return existing;
  const loader = STARTUP_MIGRATION_LOADERS[id];
  if (!loader) throw new Error(`Missing startup migration loader: ${id}`);
  let loaded: Promise<Migration> | null = null;
  const load = (): Promise<Migration> => {
    loaded ??= loader().then(({ migration }) => {
      if (migration.id !== id) {
        throw new Error(`Startup migration loader ${id} resolved ${migration.id}`);
      }
      if (migration.idempotent !== idempotent) {
        throw new Error(`Startup migration ${id} idempotency does not match its descriptor`);
      }
      return migration;
    });
    return loaded;
  };
  const migration: Migration = {
    id,
    description: `Startup migration ${id}`,
    idempotent,
    execute: async (db: Db, ctx: MigrationContext): Promise<MigrationResult> => {
      const delegate = await load();
      return delegate.execute(db, ctx);
    },
  };
  lazyMigrations.set(id, migration);
  return migration;
}

const unifyResetTreasuryCash = lazyMigration("2026-12-14-unify-reset-treasury-cash", true);
const terenaHistoryReadIndexes = lazyMigration("2026-12-22-terena-history-read-indexes", true);
const terenaNppNativePoliticalRecords = lazyMigration(
  "2026-12-22-terena-npp-native-political-records",
  true
);
const terenaLawCodeBaseline = lazyMigration("2026-12-23-terena-law-code-baseline", true);
const terenaLawCodeReconcile = lazyMigration("2026-12-24-terena-law-code-reconcile", true);
const terenaOpeningInstitutions = lazyMigration("2026-12-24-terena-opening-institutions", true);
const storageIndexHygiene = lazyMigration("2026-12-24-storage-index-hygiene", true);
const federalAppropriationsSponsors = lazyMigration(
  "2026-12-07-federal-appropriations-sponsors",
  true
);
const appropriationsPeriodIndexes = lazyMigration("2026-12-07-appropriations-period-indexes", true);
const cabinetDirectivesIndex = lazyMigration("2026-12-01-cabinet-directives-index", true);
const fundedPricePaceDecouple = lazyMigration("2026-12-01-funded-price-pace-decouple", true);
const nppPublicPositionsIndex = lazyMigration("2026-12-01-npp-public-positions-index", true);
const partyFundsVoteIndex = lazyMigration("2026-11-30-party-funds-vote-index", true);
const cnWikiPurgeAvailability = lazyMigration("2026-11-26-cn-wiki-purge-availability", true);
const supplyAgreementPlanIndex = lazyMigration("2026-11-26-supply-agreement-plan-index", true);
const wartimeCrisisDescription = lazyMigration("wartime-crisis-description", true);
const crisisFadeDescriptions = lazyMigration("crisis-fade-descriptions", true);
const corporationsWikiMargins = lazyMigration("2026-11-20-corporations-wiki-margins", true);
const nationalizationSiteIdentity = lazyMigration("2026-11-16-nationalization-site-identity", true);
const moveFrackingToExtraction = lazyMigration("2026-11-17-move-fracking-to-extraction", true);
const linearBuildDelivery = lazyMigration("2026-11-17-linear-build-delivery", true);
const splitRenewablesPowerMethod = lazyMigration("2026-11-16-split-renewables-power-method", true);
const successorTaxTypes = lazyMigration("2026-11-09-successor-tax-types", true);
const incomeTaxTiers = lazyMigration("2026-10-16-income-tax-tiers", true);
const backfillMechanicalLawTypes = lazyMigration("2026-10-21-backfill-mechanical-law-types", true);
const crisisV2Indexes = lazyMigration("2026-11-08-crisis-v2-indexes", true);
const crisisV2LeverIndexes = lazyMigration("2026-11-09-crisis-v2-lever-indexes", true);
const crisisV2ConsequenceIndexes = lazyMigration("2026-11-10-crisis-v2-consequence-indexes", true);
const crisisV2PopulationOrderIndexes = lazyMigration(
  "2026-11-11-crisis-v2-population-order-indexes",
  true
);
const bankMoneyMoveUnprojectedIndex = lazyMigration(
  "2026-10-23-bank-money-move-unprojected-index",
  true
);
const turnGrowthIndexes = lazyMigration("2026-10-26-turn-growth-indexes", true);
const playerReadIndexes = lazyMigration("2026-10-27-player-read-indexes", true);
const dropLogTextIndexes = lazyMigration("2026-10-23-drop-log-text-indexes", true);
const incomeTaxPolicyParity = lazyMigration("2026-10-15-income-tax-policy-parity", true);
const governmentContractBidding = lazyMigration("2026-10-14-government-contract-bidding", true);
const contestAccountHistory = lazyMigration("2026-10-14-contest-account-history", true);
const liveWorldNppAutonomyV6 = lazyMigration("2026-10-15-live-world-npp-autonomy-v6", true);
const corporateFundPositions = lazyMigration("2026-10-09-corporate-fund-positions", true);
const bankFailurePoliticsIndex = lazyMigration("2026-10-04-bank-failure-politics-index", true);
const bankPropForexFeeIndex = lazyMigration("2026-10-04-bank-prop-forex-fee-index", true);
const repairOrphanIndexFundState = lazyMigration("2026-09-03-repair-orphan-index-fund-state", true);
const equityMarketPools = lazyMigration("2026-09-03-equity-market-pools", true);
const bondMarketPools = lazyMigration("2026-09-03-bond-market-pools", true);
const providerIdentityIndexes = lazyMigration("2026-09-10-provider-identity-indexes", true);
const centralBankPricingPhaseIn = lazyMigration("2026-09-11-central-bank-pricing-phase-in", true);
const longHorizonTelemetryIndexes = lazyMigration(
  "2026-09-30-long-horizon-telemetry-indexes",
  true
);
const appleProviderIdentityIndex = lazyMigration("2026-09-30-apple-provider-identity-index", true);
const ukDualMinistryRoleSlot = lazyMigration("2026-09-17-uk-dual-ministry-role-slot", true);
const politicalMediaOrderIndexes = lazyMigration("2026-10-04-political-media-order-indexes", true);
const bankTreasuryTradeIndexes = lazyMigration("2026-10-04-bank-treasury-trade-indexes", true);
const constructionServiceLeaseIndex = lazyMigration(
  "2026-10-04-construction-service-lease-index",
  true
);
const mediaProductProjectsV1Index = lazyMigration(
  "2026-10-04-media-product-projects-v1-index",
  true
);
const manufacturingProductProjectsV2Index = lazyMigration(
  "2026-10-04-manufacturing-product-projects-v2-index",
  true
);
const underwritingRecoveryIndexes = lazyMigration("2026-10-04-underwriting-recovery-indexes", true);
const advertisingAgreementIndexes = lazyMigration("2026-10-05-advertising-agreement-indexes", true);
const productVentureIndexes = lazyMigration("2026-10-08-product-venture-indexes", true);
const campaignFieldOfficeIndexes = lazyMigration("2026-10-09-campaign-field-office-indexes", true);
const marketCapTickIndexes = lazyMigration("2026-10-09-market-cap-tick-indexes", true);
const supplyAgreementStatusIndex = lazyMigration("2026-10-10-supply-agreement-status-index", true);
const navairBasingIndex = lazyMigration("2026-11-10-navair-basing-index", true);
const subhourWikiCadence = lazyMigration("2026-10-09-subhour-wiki-cadence", true);
const faqPartyLeadership = lazyMigration("2026-11-21-faq-party-leadership", true);
const jpLawLeanEffects = lazyMigration("2026-11-09-jp-law-lean-effects", true);
const financialTxLogTurnOrderIndex = lazyMigration(
  "2026-11-10-financial-tx-log-turn-order-index",
  true
);
const bucketApprovalsRename = lazyMigration("2026-11-11-bucket-approvals-rename", true);
const regionGroupDriftToBuckets = lazyMigration("2026-11-11-region-group-drift-to-buckets", true);
const scotusCareerAchievements = lazyMigration("2026-10-16-scotus-career-achievements", true);

/**
 * Small, audited allowlist of migrations that must accompany application boot.
 *
 * The full registry contains historical and operational migrations that are
 * intentionally run through `npm run migrate`; importing that registry here
 * would turn every web restart into an unreviewed full migration pass. Keep
 * this list limited to idempotent repairs whose code and data change cannot be
 * safely separated during a deploy.
 */
export const REQUIRED_STARTUP_MIGRATIONS: readonly Migration[] = [
  nationalizationSiteIdentity,
  // The Competition, Subsidiary Limits and Foreign Investment Acts must exist
  // before the merger gate reads them, or every new country fails open.
  backfillMechanicalLawTypes,
  successorTaxTypes,
  // Ownership and achievement definitions must exist before the next reset or settlement.
  contestAccountHistory,
  governmentContractBidding,
  incomeTaxPolicyParity,
  incomeTaxTiers,
  equityMarketPools,
  repairOrphanIndexFundState,
  providerIdentityIndexes,
  centralBankPricingPhaseIn,
  // Without these, every per-turn telemetry upsert scans its collection,
  // a cost that grows each turn until the index exists.
  longHorizonTelemetryIndexes,
  // Sign in with Apple writes `appleId`; its unique index must exist before
  // the first Apple login can race a duplicate account into existence.
  appleProviderIdentityIndex,
  // The UK appoint path allows a departmental minister to take
  // a central title, but the legacy one-seat-per-character unique index
  // rejects that insert until this swap runs, so the DPM appointment failed
  // with a spurious conflict error on worlds that never ran it.
  ukDualMinistryRoleSlot,
  // Existing saves need the political journal indexes before current-turn replay reads.
  politicalMediaOrderIndexes,
  bankTreasuryTradeIndexes,
  bankPropForexFeeIndex,
  bankFailurePoliticsIndex,
  constructionServiceLeaseIndex,
  mediaProductProjectsV1Index,
  // The active-project uniqueness guard must exist before project creation.
  manufacturingProductProjectsV2Index,
  // Original funding leases must remain discoverable even when underwriting is disabled.
  underwritingRecoveryIndexes,
  advertisingAgreementIndexes,
  productVentureIndexes,
  campaignFieldOfficeIndexes,
  partyFundsVoteIndex,
  marketCapTickIndexes,
  supplyAgreementStatusIndex,
  navairBasingIndex,
  corporateFundPositions,
  subhourWikiCadence,
  // NPP engine 6 on the hosted world ships with the build that carries it;
  // singleplayer worlds keep their chosen level.
  liveWorldNppAutonomyV6,
  // Justice confirmations must reach career history and the new achievements.
  scotusCareerAchievements,
  // Banking recovery reads this queue every turn; unindexed it scans the journal.
  bankMoneyMoveUnprojectedIndex,
  supplyAgreementPlanIndex,
  cnWikiPurgeAvailability,
  // Unused text indexes on the turn's two busiest logs cost index writes every turn.
  dropLogTextIndexes,
  // Japanese laws carry lean effects in code; the live law types need them stored or
  // passed bills still move no regional lean. Idempotent, existing jp_* docs only.
  jpLawLeanEffects,
  // Character and NPP group approvals move to the field this build reads;
  // until they do, every approval reads as empty in elections and polls.
  bucketApprovalsRename,
  // Regional voter drift moves to the census overlay this build reads; until it
  // does, every region's leans read as the seeded census.
  regionGroupDriftToBuckets,
  // The renewables power method split into wind and solar; a sector or subsidy
  // still naming it would point at a method this build no longer defines.
  splitRenewablesPowerMethod,
  // Energy sectors on the removed fracking method must leave it before a turn runs without it.
  moveFrackingToExtraction,
  linearBuildDelivery,
  corporationsWikiMargins,
  faqPartyLeadership,
  wartimeCrisisDescription,
  crisisFadeDescriptions,
  fundedPricePaceDecouple,
  unifyResetTreasuryCash,
  terenaNppNativePoliticalRecords,
  // Existing Terena worlds need the opening law book before players read or amend it.
  terenaLawCodeBaseline,
  // Worlds marked complete by the earlier skip-on-first-type run need missing records filled in.
  terenaLawCodeReconcile,
  // Older Terena worlds need the court bench and opening Assembly leadership state.
  terenaOpeningInstitutions,
];

/** Index metadata can disappear on reset even when migration markers survive. */
export const REQUIRED_STARTUP_INDEX_MIGRATIONS: readonly Migration[] = [
  cabinetDirectivesIndex,
  nppPublicPositionsIndex,
  politicalMediaOrderIndexes,
  bankTreasuryTradeIndexes,
  bankPropForexFeeIndex,
  bankFailurePoliticsIndex,
  constructionServiceLeaseIndex,
  mediaProductProjectsV1Index,
  manufacturingProductProjectsV2Index,
  underwritingRecoveryIndexes,
  productVentureIndexes,
  campaignFieldOfficeIndexes,
  partyFundsVoteIndex,
  marketCapTickIndexes,
  supplyAgreementStatusIndex,
  corporateFundPositions,
  bankMoneyMoveUnprojectedIndex,
  supplyAgreementPlanIndex,
  // Turn-phase probes on bonds and money moves stay bounded by live work.
  turnGrowthIndexes,
  playerReadIndexes,
  crisisV2Indexes,
  crisisV2LeverIndexes,
  crisisV2ConsequenceIndexes,
  crisisV2PopulationOrderIndexes,
  // The ledger listing sorts by turn, write time and id; without this index Mongo
  // sorts the whole filtered log in memory on every page.
  financialTxLogTurnOrderIndex,
  // History and archive reads: resolved elections and civil society milestones.
  terenaHistoryReadIndexes,
  terenaNppNativePoliticalRecords,
  // Redundant log indexes and fund transaction index names align on every boot.
  storageIndexHygiene,
];

export async function ensureAppropriationsIndexes(db: Db): Promise<RunSummary> {
  const migrations: Migration[] = [appropriationsPeriodIndexes, federalAppropriationsSponsors];
  return runMigrations(db, {
    migrations,
    only: migrations.map((migration) => migration.id),
    force: true,
    dryRun: false,
  });
}

export async function runRequiredStartupMigrations(db: Db): Promise<RunSummary> {
  const unsafe = REQUIRED_STARTUP_MIGRATIONS.find((migration) => !migration.idempotent);
  if (unsafe) {
    throw new Error(`Startup migration must be idempotent: ${unsafe.id}`);
  }

  const initial = await runMigrations(db, {
    migrations: [...REQUIRED_STARTUP_MIGRATIONS],
    dryRun: false,
  });

  // Only metadata migrations run past their markers. Historical data repairs
  // remain marker-gated; no old-world data heal is implied by this pass.
  const appropriationsActive = (await resolveAppropriationsStartTurn(db)) !== null;
  const indexMigrations: Migration[] = [
    ...REQUIRED_STARTUP_INDEX_MIGRATIONS,
    ...(appropriationsActive ? [appropriationsPeriodIndexes, federalAppropriationsSponsors] : []),
  ];
  const indexes = await runMigrations(db, {
    migrations: indexMigrations,
    only: indexMigrations.map((migration) => migration.id),
    force: true,
    dryRun: false,
  });
  const summaries = [initial, indexes];
  const state = await gameStateCollection<{ _id: string; preset?: string; currentTurn?: number }>(
    db
  ).findOne({ _id: "current" }, { projection: { preset: 1, currentTurn: 1 } });
  // A reset preserves historical markers but removes opening pool rows.
  if (
    state?.currentTurn === 1 &&
    (state.preset === "1991-default" || state.preset === "2027-default")
  ) {
    summaries.push(
      await runMigrations(db, {
        migrations: [bondMarketPools],
        only: [bondMarketPools.id],
        force: true,
        dryRun: false,
      })
    );
  }
  const ranIds = [...new Set(summaries.flatMap((summary) => summary.ranIds))];
  return {
    ranIds,
    skippedIds: [...new Set(summaries.flatMap((summary) => summary.skippedIds))].filter(
      (id) => !ranIds.includes(id)
    ),
    results: Object.assign({}, ...summaries.map((summary) => summary.results)),
    dryRun: false,
  };
}
