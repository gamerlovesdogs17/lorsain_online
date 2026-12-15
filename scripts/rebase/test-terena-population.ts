import { seedCohortVectors } from "../../src/lib/admin/seed/seedCohortVectors";
import { terenaOpeningRegions } from "../../src/lib/countries/ter/openingRegions";
import monetary from "../../src/lib/countries/ter/data/terena_monetary_opening_2028.json";
import { validateTerenaMonetaryOpening } from "../../src/lib/countries/ter/rules/monetaryOpening";
import { calculateMoneyAggregates } from "../../src/lib/moneySupply/rules/calculate";
import { emptyComponents } from "../../src/lib/moneySupply/rules/assemble";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "mongodb";
import { terenaPopulationRows } from "../../src/lib/countries/ter/population";
import { seedTerenaPopulation } from "../../src/lib/countries/ter/seedPopulation";
import { seedTerenaLabour } from "../../src/lib/countries/ter/seedLabour";
import { createInMemoryDb } from "../../src/lib/test-utils/inMemoryDb";
import { totalPopulation, workingAgePopulation } from "../../src/lib/demographics/cohortVector";
import { AUTHORED_REGION_COHORTS } from "../../src/lib/seeds/reference/authoredCohorts";
import { getRegionCensusData } from "../../src/lib/seeds/regionCensusData";
import { allocatePeople } from "../../src/lib/countries/ter/rules/population";
import economy from "../../src/lib/countries/ter/data/terena_provisional_economy_2028.json";
const now = new Date("2028-01-01T00:00:00Z"),
  rows = terenaPopulationRows(now);
function fixture() {
  const db = createInMemoryDb();
  db.seed("gameState", [
    { _id: "current", preset: "2028-default", currentTurn: 0, isActive: false },
  ]);
  return db;
}

test("all native single-year sex/age cells preserve canonical populations and working age", () => {
  assert.equal(rows.length, 21);
  for (const row of rows) {
    const ref = economy.provinces.find((p) => p.id === row.macro._id)!;
    assert.equal(totalPopulation(row.demographics.ages), ref.population);
    assert.ok(
      Math.abs(
        row.macro.population.dependencyRatio!.value -
          (ref.population - ref.workingAgePopulation) / ref.workingAgePopulation
      ) < 1e-12
    );
    assert.equal(workingAgePopulation(row.demographics.ages, 18, 65), ref.workingAgePopulation);
    for (const vector of Object.values(row.demographics.ages)) {
      assert.equal(vector.length, 101);
      assert.ok(vector.every((n) => Number.isSafeInteger(n) && n >= 0));
    }
  }
  assert.equal(
    rows.reduce((s, r) => s + totalPopulation(r.demographics.ages), 0),
    72_000_000
  );
  assert.equal(
    rows.reduce((s, r) => s + workingAgePopulation(r.demographics.ages, 18, 65), 0),
    46_459_241
  );
  assert.deepEqual(allocatePeople(5, [1, 1, 1]), [2, 2, 1]);
  assert.throws(() => allocatePeople(-1, [1]));
});
test("native census registry consumes provisional socioeconomic dimensions without political blocs", () => {
  for (const row of rows) {
    const c = getRegionCensusData("TER", row.macro._id, "2028-default")!;
    assert.ok("income" in c);
    for (const key of ["age", "education", "income", "urbanization"] as const)
      assert.ok(Math.abs(Object.values(c[key]).reduce((a, b) => a + b, 0) - 100) < 1e-8);
    assert.equal(AUTHORED_REGION_COHORTS["2028-default"][row.macro._id].male.length, 101);
  }
  assert.equal(getRegionCensusData("TER", "FDV", "2027-default"), null);
  assert.equal(AUTHORED_REGION_COHORTS["2027-default"], undefined);
});
test("national unemployment is labor weighted and cost of living is population normalized", () => {
  const force = economy.provinces.reduce((s, r) => s + r.laborForce, 0);
  const unemployed = economy.provinces.reduce((s, r) => s + r.unemployed, 0);
  const weighted =
    rows.reduce(
      (s, r, i) => s + r.macro.economic.unemploymentRate.value * economy.provinces[i].laborForce,
      0
    ) / force;
  assert.ok(Math.abs(weighted - (100 * unemployed) / force) < 1e-10);
  const living =
    rows.reduce(
      (s, r, i) => s + r.macro.economic.costOfLiving.value * economy.provinces[i].population,
      0
    ) / 72_000_000;
  assert.ok(Math.abs(living - 100) < 1e-10);
  assert.equal(force, 34_379_828);
  assert.equal(unemployed, 2_664_454);
});
test("real country baselines feed native labor initialization with no missing regions", async () => {
  const db = fixture();
  await seedTerenaPopulation(db as unknown as Db, now);
  assert.equal(await db.collection("macroMetrics").countDocuments(), 21);
  assert.equal(await db.collection("regionDemographics").countDocuments(), 21);
  const labor = await seedTerenaLabour(db as unknown as Db);
  assert.equal(labor.initialized, 21);
  assert.deepEqual(labor.missingBaselineIds, []);
  const docs = await db.collection("macroMetrics").find({}).toArray();
  assert.ok(
    Math.abs(
      docs.reduce(
        (s, r) => s + (r.labourEmployment as { backgroundEmployed: number }).backgroundEmployed,
        0
      ) - 31_715_374
    ) < 1e-6
  );
});
test("replays preserve changed native population, macro and employment state", async () => {
  const db = fixture();
  const handle = db as unknown as Db;
  await seedTerenaPopulation(handle, now);
  await seedTerenaLabour(handle);
  await db
    .collection("macroMetrics")
    .updateOne(
      { _id: "FDV" },
      { $set: { "economic.povertyRate.value": 99, "labourEmployment.backgroundEmployed": 123 } }
    );
  await db
    .collection("regionDemographics")
    .updateOne({ _id: "FDV" }, { $set: { "ages.male": Array(101).fill(1) } });
  await seedTerenaPopulation(handle, now);
  assert.equal((await seedTerenaLabour(handle)).initialized, 0);
  const macro = await db.collection("macroMetrics").findOne({ _id: "FDV" });
  assert.equal((macro?.economic as { povertyRate: { value: number } }).povertyRate.value, 99);
  assert.equal(await db.collection("regionDemographics").countDocuments(), 21);
  const d = await db.collection("regionDemographics").findOne({ _id: "FDV" });
  assert.deepEqual((d?.ages as { male: number[] }).male, Array(101).fill(1));
});
test("identity conflicts and progressed drafts are rejected before either population collection changes", async () => {
  const db = fixture();
  db.seed("regionDemographics", [{ _id: "FDV", countryId: "US" }]);
  await assert.rejects(seedTerenaPopulation(db as unknown as Db, now), /another country/);
  assert.equal(await db.collection("macroMetrics").countDocuments(), 0);
  const played = fixture();
  await played.collection("gameState").updateOne({ _id: "current" }, { $set: { currentTurn: 2 } });
  await assert.rejects(seedTerenaPopulation(played as unknown as Db, now), /empty opening/);
});

test("provisional monetary balance sheets and sovereign counterparties reconcile", () => {
  const result = validateTerenaMonetaryOpening(monetary);
  assert.equal(result.annualInterestTrn, 84_240_000_000);
  assert.equal(result.proposedM0Trn, 440_000_000_000);
  const altered = structuredClone(monetary);
  altered.backgroundCommercialBanks.reservesTrn++;
  assert.throws(() => validateTerenaMonetaryOpening(altered));
});
test("native monetary aggregates exclude reserve backing and count candidate grants once", () => {
  const p = monetary.nativeProjection;
  const components = {
    ...emptyComponents(),
    externalBroadMoney: p.externalBroadMoneyTrn,
    governmentLiquid: p.governmentLiquidTrn,
    bankReserves: monetary.backgroundCommercialBanks.reservesTrn,
  };
  assert.equal(calculateMoneyAggregates(components).m2, p.m2BeforeCandidateGrantsTrn);
  assert.equal(
    calculateMoneyAggregates({ ...components, corporateLiquid: p.candidateGrantIncrementTrn }).m2,
    p.m2AfterCandidateGrantsTrn
  );
  assert.equal(
    calculateMoneyAggregates({ ...components, bankReserves: 0 }).m2,
    p.m2BeforeCandidateGrantsTrn
  );
});

test("generic native cohort seeding consumes authored vectors without drifting calibrated working ages", async () => {
  const db = fixture();
  const handle = db as unknown as Db;
  db.seed("states", terenaOpeningRegions());
  await db
    .collection("gameState")
    .updateOne({ _id: "current" }, { $set: { workingAgeEligible: 18, retirementAgeEligible: 65 } });
  await seedTerenaPopulation(handle, now);
  const result = await seedCohortVectors(handle, "2028-default", () => {});
  assert.equal(result.covered, 21);
  assert.equal(result.totalPeople, 72_000_000);
  const states = await db.collection("states").find({}).toArray();
  assert.equal(
    states.reduce((s, r) => s + Number(r.workingAgePopulation), 0),
    46_459_241
  );
});
