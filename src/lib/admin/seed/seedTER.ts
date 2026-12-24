/**
 * Terena reference data belongs to the unshipped fictional 2028 draft.
 * The world bootstrap independently enforces shipping-preset readiness.
 */
import { ObjectId, type Db, type Document } from "mongodb";
import { fillAbsentSeedFields } from "./fillAbsentSeedFields";
import type { PoliticalParty } from "@/lib/db/types/party";
import type { PartySeed } from "@/lib/seeds/reference/politicalParties";
import { getNextSequentialId } from "@/lib/db/sequentialId";
import { resolveSeedPartyTier } from "@/lib/seeds/defaultPartyTiers";
import { DEFAULT_SEED_PRESET } from "@/lib/db/collections/gameState";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { TERENA_LABOR_AGES } from "@/lib/countries/ter/rules/seedPolicy";
import { statesCollection } from "@/lib/db/repositories/states";
type Log = (message: string) => void;

export function seedsTerena(preset: string): boolean {
  return preset === "2028-default";
}

export async function seedTER(
  db: Db,
  reset: boolean,
  log: Log,
  preset: string,
  options: {
    corporations?: boolean;
    canonicalPopulation?: boolean;
    sovereignDebt?: boolean;
    production?: boolean;
    treasury?: boolean;
    monetaryStocks?: boolean;
    backgroundEconomy?: boolean;
    isolatedPresidentialFacts?: boolean;
  } = {}
): Promise<void> {
  if (!seedsTerena(preset)) return;
  const { assertTerenaOpeningWorld, seedTerenaEconomy } =
    await import("@/lib/countries/ter/seedEconomy");
  await assertTerenaOpeningWorld(db);
  await seedTERRegions(db, reset, log);
  const { seedTerenaPopulation } = await import("@/lib/countries/ter/seedPopulation");
  await seedTerenaPopulation(db, new Date());
  const { seedTerenaElectorate } = await import("@/lib/countries/ter/seedElectorate");
  await seedTerenaElectorate(db, new Date());
  await seedTERParties(db, log, preset);
  await seedTerenaEconomy(db, new Date());
  if (options.sovereignDebt) {
    const { seedTerenaSovereign } = await import("@/lib/countries/ter/seedSovereign");
    const result = await seedTerenaSovereign(db, new Date());
    log(`TER sovereign instruments inserted: ${result.inserted}; preserved: ${result.preserved}`);
  }
  const { seedTerenaLabour } = await import("@/lib/countries/ter/seedLabour");
  const labour = await seedTerenaLabour(db);
  log(
    `TER labor records initialized: ${labour.initialized}; missing complete macro baselines: ${labour.missingBaselineIds.join(", ") || "none"}`
  );
  if (options.corporations) {
    const { seedTerenaCorporations } = await import("@/lib/countries/ter/seedCorporations");
    const result = await seedTerenaCorporations(db, new Date());
    log(`TER native companies inserted: ${result.inserted}; preserved: ${result.preserved}`);
  }
  if (options.canonicalPopulation) {
    const { seedTERCanonicalPopulation } =
      await import("@/lib/countries/ter/seedCanonicalPopulation");
    const { withTerenaOpeningAdmission } = await import("@/lib/countries/ter/openingAdmission");
    const { withSessionDb } = await import("@/lib/db/sessionDb");
    await withTerenaOpeningAdmission(db, () =>
      withSessionDb(db, (tx) =>
        seedTERCanonicalPopulation(tx, {
          now: new Date(),
          isolatedPresidentialFacts: options.isolatedPresidentialFacts,
        })
      )
    );
    const { seedCanonicalFactions } = await import("@/lib/countries/ter/seedCanonicalFactions");
    const factions = await withSessionDb(db, (tx) =>
      seedCanonicalFactions(tx, { now: new Date() })
    );
    log(
      `TER canonical factions inserted: ${factions.caucusesInserted}; memberships inserted: ${factions.membershipsInserted}; preserved: ${factions.caucusesPreserved}`
    );
    const { initializeTerenaOpeningInstitutions } =
      await import("@/lib/countries/ter/openingInstitutions");
    const opening = await withSessionDb(db, (tx) =>
      initializeTerenaOpeningInstitutions(tx, { now: new Date(), currentTurn: 1 })
    );
    log(
      `TER opening institutions initialized: ${opening.courtSeated} court seats, ` +
        `${opening.leadership?.canonicalTermsCreated ?? 0} canonical leadership terms, ` +
        `${opening.leadership?.electionsOpened ?? 0} leadership elections opened`
    );
  }
  const { seedTerenaRegionalOrganizations } =
    await import("@/lib/countries/ter/seedRegionalOrganizations");
  const organizations = await seedTerenaRegionalOrganizations(db, new Date());
  log(
    `TER regional organizations inserted: ${organizations.inserted}; preserved: ${organizations.preserved}`
  );
  const { seedTerenaCivilSociety } = await import("@/lib/civilSociety/seed");
  const civilSociety = await seedTerenaCivilSociety(db, new Date());
  log(
    `TER civil society organizations inserted: ${civilSociety.inserted}; preserved: ${civilSociety.preserved}; refreshed: ${civilSociety.refreshed}`
  );
  if (options.production) {
    const { seedTerenaProduction } = await import("@/lib/countries/ter/seedProduction");
    const result = await seedTerenaProduction(db);
    log(`TER native producer opening: ${result.status}`);
  }
  if (options.treasury) {
    const { seedTerenaTreasury } = await import("@/lib/countries/ter/seedTreasury");
    const result = await seedTerenaTreasury(db);
    log(`TER opening treasury funded: ${result.funded}; preserved: ${result.preserved}`);
  }
  if (options.monetaryStocks) {
    const { seedTerenaMonetaryStocks } = await import("@/lib/countries/ter/seedMonetaryStocks");
    const result = await seedTerenaMonetaryStocks(db);
    log(
      `TER native broad-money opening inserted: ${result.inserted}; preserved: ${result.preserved}`
    );
  }
  if (options.backgroundEconomy) {
    const { seedTerenaBackgroundEconomy } =
      await import("@/lib/countries/ter/seedBackgroundEconomy");
    const result = await seedTerenaBackgroundEconomy(db, new Date());
    log(
      `TER background economy opening inserted: ${result.inserted}; preserved: ${result.preserved}; sectors: ${result.sectors}; background employed: ${result.backgroundEmployed}; explicit workers excluded: ${result.explicitCorporateWorkers}`
    );
  }
  const { seedTerenaLegislationBaseline } =
    await import("@/lib/countries/ter/legislation/seedBaseline");
  await seedTerenaLegislationBaseline(db, log, 2028);
  const { computeNationalMetrics } = await import("@/lib/nationalMetrics");
  await computeNationalMetrics(db);
}

export async function seedTERRegions(db: Db, reset: boolean, log: Log): Promise<void> {
  const { assertTerenaOpeningWorld } = await import("@/lib/countries/ter/seedEconomy");
  await assertTerenaOpeningWorld(db);
  await gameStateCollection(db).updateOne({ _id: "current" }, { $set: TERENA_LABOR_AGES });
  if (reset) {
    await statesCollection<Document>(db).deleteMany({ countryId: "TER" });
  }
  const { TER } = await import("@/lib/countries/ter");
  const terRegions = TER.geography.regionBundles["2028-default"];
  if (!terRegions?.length) throw new Error("Missing native Terena opening region bundle");
  const ops = terRegions.map((region) => {
    const { _id, ...regionData } = region;
    return { updateOne: { filter: { _id }, update: { $setOnInsert: regionData }, upsert: true } };
  });
  if (ops.length > 0) await statesCollection(db).bulkWrite(ops, { ordered: false });
  log(`Seeded ${terRegions.length} TER provinces`);
}

export async function seedTERParties(db: Db, log: Log, preset?: string): Promise<void> {
  const { isPartyValidForPreset, prunePresetMismatchedDefaultParties } =
    await import("@/lib/seeds/ensureDefaultParties");
  const { terParties } = await import("@/lib/countries/ter/data/terParties");

  let activePreset = preset;
  if (!activePreset) {
    const gameState = await gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { preset: 1 } }
    );
    activePreset = gameState?.preset ?? DEFAULT_SEED_PRESET;
  }

  // Pruning also removes defaults when the selected preset excludes Terena.
  await prunePresetMismatchedDefaultParties(db, terParties as PartySeed[], activePreset);

  if (!seedsTerena(activePreset)) {
    log(`Pruned TER parties for preset ${activePreset} (not on era roster)`);
    return;
  }

  const filtered = (terParties as PartySeed[]).filter((seed) =>
    isPartyValidForPreset(seed, activePreset!)
  );

  const now = new Date();
  for (const party of filtered) {
    const { seedOrder: _seedOrder, validForPresets: _validForPresets, ...partyData } = party;
    const existing = await politicalPartiesCollection(db).findOne({
      abbreviation: party.abbreviation,
      countryId: party.countryId,
      isDefault: true,
    });

    if (existing) {
      const gaps = fillAbsentSeedFields(partyData, existing);
      if (Object.keys(gaps).length > 0)
        await politicalPartiesCollection(db).updateOne(
          { _id: existing._id },
          { $set: { ...gaps, updatedAt: now } }
        );
    } else {
      const sequentialId = await getNextSequentialId(db, "party", party.countryId);
      const doc: PoliticalParty = {
        _id: new ObjectId(),
        sequentialId,
        ...partyData,
        tier: resolveSeedPartyTier(party, activePreset),
        transactionApprovalMode: partyData.transactionApprovalMode ?? "double",
        createdAt: now,
        updatedAt: now,
      } as PoliticalParty;
      await politicalPartiesCollection(db).insertOne(doc);
    }
  }
  log(`Seeded ${filtered.length}/${terParties.length} TER parties for preset ${activePreset}`);
}
