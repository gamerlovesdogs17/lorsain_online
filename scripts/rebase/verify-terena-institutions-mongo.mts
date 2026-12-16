import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { MongoClient, ObjectId, type Db } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";
import { validateRankedBallots } from "../../src/lib/elections/rules/prStv";

async function main() {
  const [arg, ...extra] = process.argv.slice(2);
  const database = arg?.replace(/^--database=/, "");
  if (
    !arg?.startsWith("--database=") ||
    extra.length ||
    !database ||
    !/^lorsain-2-test-terena-institutions-[a-z0-9-]+$/.test(database)
  )
    throw new Error("Supply a fresh --database=lorsain-2-test-terena-institutions-<id>");
  process.env.MONGODB_URI = localMongoTarget(database);
  process.env.MONGODB_DB = database;
  process.env.MONGO_DB_NAME = database;
  process.env.NEXT_PUBLIC_BASE_URL = "http://127.0.0.1:3010";
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");
  for (const key of [
    "CLOUDFLARE_R2_ACCOUNT_ID",
    "CLOUDFLARE_R2_ACCESS_KEY_ID",
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
    "CLOUDFLARE_R2_BUCKET_NAME",
  ])
    delete process.env[key];
  const deniedExternalRequests: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (resource, init) => {
    const url = new URL(
      typeof resource === "string"
        ? resource
        : resource instanceof URL
          ? resource.href
          : resource.url
    );
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      deniedExternalRequests.push(url.origin);
      throw new Error("External requests are disabled in this isolated fixture");
    }
    return originalFetch(resource, init);
  };
  const client = new MongoClient(localMongoTarget(database), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    assertLocalReplicaPrimary(await db.admin().command({ hello: 1 }));
    assert.equal(
      (await db.listCollections().toArray()).length,
      0,
      "Existing databases are never reset"
    );
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { gameConfigCollection } = await import("../../src/lib/db/repositories/gameConfig");
    const { seedTER } = await import("../../src/lib/admin/seed/seedTER");
    const { withSessionDb } = await import("../../src/lib/db/sessionDb");
    const { electedOfficialsCollection } =
      await import("../../src/lib/db/repositories/electedOfficials");
    const { nppsCollection } = await import("../../src/lib/db/repositories/npps");
    const { corporationsCollection } = await import("../../src/lib/db/repositories/corporations");
    const { corporateSectorsCollection } =
      await import("../../src/lib/db/repositories/corporateSectors");
    const { cabinetMembersCollection } =
      await import("../../src/lib/db/repositories/cabinetMembers");
    const { federalBudgetCollection } = await import("../../src/lib/db/repositories/federalBudget");
    const { bondsCollection } = await import("../../src/lib/db/repositories/bonds");
    const { macroMetricsCollection } = await import("../../src/lib/db/repositories/macroMetrics");
    const { statesCollection } = await import("../../src/lib/db/repositories/states");
    const { centralBanksCollection } = await import("../../src/lib/db/repositories/centralBanks");
    const { billsCollection } = await import("../../src/lib/db/repositories/bills");
    const { executePresidentialBillAction } = await import("../../src/lib/presidentialBillAction");
    const { processTerenaBills } =
      await import("../../src/lib/countries/ter/elections/processBills");
    const { scheduleTerenaBill } =
      await import("../../src/lib/countries/ter/legislature/scheduling");
    const { designateTerenaPriority } =
      await import("../../src/lib/countries/ter/legislature/priority");
    const { getCurrencyFxRate, resetCorpFxRateCacheForTests } =
      await import("../../src/lib/currency/corporationCapital");
    const { getPresetMonetaryScope } =
      await import("../../src/lib/monetaryPolicy/presetMonetaryScope");
    const { assertSeedContractForReset } = await import("../../src/lib/admin/resetPreflight");
    await gameStateCollection(db).insertOne({
      _id: "current",
      preset: "2028-default",
      worldEpochId: database,
      currentTurn: 0,
      currentYear: 2028,
      startingYear: 2028,
      isActive: false,
      isProcessing: false,
    } as never);
    await gameConfigCollection(db).insertOne({
      _id: "default",
      ledgerShadow: true,
      treasuryCashLedgerEnabled: true,
      moneySupplyEnabled: true,
    } as never);
    const options = {
      corporations: true,
      canonicalPopulation: true,
      sovereignDebt: true,
      treasury: true,
      production: true,
      monetaryStocks: true,
    };
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await seedTER(tx, false, () => {}, "2028-default", options);
        throw new Error("deliberate integrated opening rollback");
      }),
      /deliberate integrated opening rollback/
    );
    for (const collection of [
      nppsCollection(db),
      electedOfficialsCollection(db),
      corporationsCollection(db),
      bondsCollection(db),
      cabinetMembersCollection(db),
    ])
      assert.equal(await collection.countDocuments(), 0);
    for (const name of ["stateDemographics", "demographicDefaults"])
      assert.equal(await db.collection(name).countDocuments(), 0);
    await seedTER(db, false, console.log, "2028-default", options);
    const { getWorldEntityPresetManifest } =
      await import("../../src/lib/world/worldEntityManifest");
    const {
      assessCountryReadiness,
      assertCanOpenCountryToPlayers,
      assertCanEnableCountryEconomyPreview,
    } = await import("../../src/lib/world/countryReadinessContract");
    const { resolveCampaignGdpBaseline } =
      await import("../../src/lib/campaigns/rules/gdpBaseline");
    const draftManifest = getWorldEntityPresetManifest("2028-default");
    assert.deepEqual(
      draftManifest.entries.map((row) => row.entityId),
      ["TER"]
    );
    assert.equal(draftManifest.developmentQualification?.status, "draft");
    assert.equal(assessCountryReadiness("TER", "2028-default").autonomous, "blocked");
    assert.throws(() => assertCanOpenCountryToPlayers("TER", "2028-default"));
    assert.throws(() => assertCanEnableCountryEconomyPreview("TER", "2028-default"));
    assert.equal(resolveCampaignGdpBaseline("TER", "2028-default").baseline, 45_000);
    assert.throws(() => resolveCampaignGdpBaseline("TER", "2027-default"));
    assert.equal(await db.collection("stateDemographics").countDocuments({ countryId: "TER" }), 21);
    assert.equal(
      await db.collection("demographicDefaults").countDocuments({ countryId: "TER" }),
      21
    );
    const regions = await statesCollection(db).find({ countryId: "TER" }).toArray();
    const macro = await macroMetricsCollection(db)
      .find({ countryId: "TER", _id: { $ne: "ter_national" } })
      .toArray();
    const national = await macroMetricsCollection(db).findOne({ _id: "ter_national" });
    assert.equal(regions.length, 21);
    const nativeAgeEligiblePopulation = regions.reduce(
      (total, row) => total + (row.votingEligiblePopulation ?? 0),
      0
    );
    assert(nativeAgeEligiblePopulation > 46_459_241 && nativeAgeEligiblePopulation < 72_000_000);
    assert.equal(macro.length, 21);
    assert.ok(national);
    assert.equal(national.economic?.laborForce?.value, 34_379_828);
    assert.equal(national.economic?.unemploymentRate?.value, 7.75);
    assert.equal(
      regions.reduce((s, r) => s + r.population, 0),
      72_000_000
    );
    assert.ok(
      Math.abs(
        macro.reduce(
          (s, r) =>
            s + r.labourEmployment!.backgroundEmployed + r.labourEmployment!.corporateEmployed,
          0
        ) - 31_715_374
      ) < 1e-6
    );
    assert.equal(await nppsCollection(db).countDocuments(), 539);
    assert.equal(await electedOfficialsCollection(db).countDocuments({ countryId: "TER" }), 422);
    assert.equal(await cabinetMembersCollection(db).countDocuments({ countryId: "TER" }), 12);
    assert.equal(await corporationsCollection(db).countDocuments(), 9);
    assert.equal(
      (await corporateSectorsCollection(db).find({}).toArray()).reduce((s, r) => s + r.workers, 0),
      67
    );
    assert.equal(await bondsCollection(db).countDocuments(), 64);
    const budget = (await federalBudgetCollection(db).findOne({ _id: "TER" }))!;
    assert.equal(budget.treasuryCashLocal, 50_000_000_000);
    assert.equal(budget.gdp, 3_240_000_000_000);
    assert.equal(await getCurrencyFxRate(db, "TRN"), 2);
    const { loadCampaignCurrencyRates, campaignLocalRate } =
      await import("../../src/lib/campaigns/campaignCurrency");
    const { exchangeRatesCollection } = await import("../../src/lib/db/repositories/exchangeRates");
    assert.deepEqual(await loadCampaignCurrencyRates(db), { TRN: 2 });
    await exchangeRatesCollection(db).updateOne({ _id: "TER" }, { $set: { rate: 2.25 } });
    resetCorpFxRateCacheForTests();
    assert.equal(campaignLocalRate("TER", await loadCampaignCurrencyRates(db), "2028-default"), 2);
    assert.equal(await getCurrencyFxRate(db, "TRN"), 2.25);
    await exchangeRatesCollection(db).updateOne({ _id: "TER" }, { $set: { rate: 2 } });
    resetCorpFxRateCacheForTests();
    assert.deepEqual(getPresetMonetaryScope("2028-default").centralBankCountries, ["TER"]);
    const assembly = await electedOfficialsCollection(db)
      .find({ countryId: "TER", officeType: "terAssembly" })
      .sort({ _id: 1 })
      .toArray();
    const president = (await electedOfficialsCollection(db).findOne({
      countryId: "TER",
      officeType: "president",
    }))!;
    const speaker = (await electedOfficialsCollection(db).findOne({
      countryId: "TER",
      officeType: "speaker",
    }))!;
    assert.equal(assembly.length, 420);
    assert.equal(speaker.seatsHeld, 0);
    assert.ok(assembly.some((a) => a.nppId!.equals(speaker.nppId!)));
    assert.equal(president.termEnds!.toISOString().slice(0, 10), "2029-01-20");
    assert.ok(assembly.every((a) => a.termEnds!.toISOString().slice(0, 10) === "2030-06-01"));
    const first = assembly[0];
    await nppsCollection(db).updateOne({ _id: first.nppId! }, { $set: { politicalInfluence: 91 } });
    await seedTER(db, false, () => {}, "2028-default", options);
    assert.equal((await nppsCollection(db).findOne({ _id: first.nppId! }))!.politicalInfluence, 91);
    assert.equal(await electedOfficialsCollection(db).countDocuments({ countryId: "TER" }), 422);
    assert.equal(
      (await federalBudgetCollection(db).findOne({ _id: "TER" }))!.treasuryCashLocal,
      50_000_000_000
    );
    const now = new Date("2028-01-01T00:00:00Z");
    const { insertOpenBill } = await import("../../src/lib/legislature/commands/insertOpenBill");
    const create = async (title: string, action: "grant" | "revoke") => {
      const _id = new ObjectId();
      await insertOpenBill(db, {
        _id,
        countryId: "TER",
        title,
        summary: "Explicit hypothetical institutional fixture",
        status: "active",
        originChamber: "terAssembly",
        currentChamber: "terAssembly",
        stateId: "ter_national",
        category: "economic",
        sponsorId: null,
        sponsorNppId: first.nppId,
        sponsorName: first.characterName,
        sponsorParty: first.party,
        coSponsors: [],
        votes: Object.fromEntries(assembly.map((a) => [`npp_${a.nppId}`, "for"])),
        votesFor: 420,
        votesAgainst: 0,
        votesAbstain: 0,
        votingEndsOnTurn: 1,
        votingStartedAt: now,
        votingEndsAt: now,
        proposedAt: now,
        createdAt: now,
        updatedAt: now,
        provisions: [{ type: "central_bank_independence", action }],
      } as never);
      return _id;
    };
    const run = async (turn: number, target: Db = db) => {
      // An isolated institutional clock input, never a claim of complete world turns.
      await gameStateCollection(target).updateOne(
        { _id: "current" },
        { $set: { currentTurn: turn } }
      );
      return processTerenaBills(now, {
        db: target,
        currentTurn: turn,
        preset: "2028-default",
        rng: () => 0.5,
      });
    };
    const passed = await create("TER fixture monetary oversight", "revoke");
    const failed = await create("TER fixture insufficient repassage", "grant");
    assert.equal(
      (
        await scheduleTerenaBill(db, {
          billId: passed,
          actorId: president.nppId!,
          actorKind: "npp",
          now,
          turn: 1,
        })
      ).status,
      403
    );
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        assert.equal(
          (
            await scheduleTerenaBill(tx, {
              billId: passed,
              actorId: speaker.nppId!,
              actorKind: "npp",
              now,
              turn: 1,
            })
          ).status,
          200
        );
        throw new Error("deliberate Speaker scheduling rollback");
      }),
      /deliberate Speaker scheduling rollback/
    );
    assert.equal((await billsCollection(db).findOne({ _id: passed }))!.status, "proposed");
    const agendaStartedAt = performance.now();
    await run(1);
    const agendaOpeningMs = performance.now() - agendaStartedAt;
    assert.equal((await billsCollection(db).findOne({ _id: passed }))!.status, "active");
    const opened = (await billsCollection(db).findOne({ _id: passed }))!;
    assert.equal(
      (
        await scheduleTerenaBill(db, {
          billId: passed,
          actorId: speaker.nppId!,
          actorKind: "npp",
          now,
          turn: 2,
        })
      ).status,
      409
    );
    assert.equal(
      (await billsCollection(db).findOne({ _id: passed }))!.votingEndsOnTurn,
      opened.votingEndsOnTurn
    );
    await run(opened.votingEndsOnTurn!);
    assert.equal((await billsCollection(db).findOne({ _id: passed }))!.status, "enrolled");
    const unauthorized = await executePresidentialBillAction(
      db,
      passed,
      first.nppId!,
      "veto",
      "Fixture objections",
      "npp"
    );
    assert.equal(unauthorized.success, false);
    assert.equal(
      (
        await executePresidentialBillAction(
          db,
          passed,
          president.nppId!,
          "veto",
          "Fixture objections",
          "npp"
        )
      ).success,
      true
    );
    assert.equal(
      (
        await executePresidentialBillAction(
          db,
          passed,
          president.nppId!,
          "veto",
          "Fixture repeated return",
          "npp"
        )
      ).success,
      false
    );
    const returned = (await billsCollection(db).findOne({ _id: passed }))!;
    assert.ok(returned.vetoedByNppId?.equals(president.nppId!));
    assert.equal(returned.vetoedByCharacterId, undefined);
    // Ballots are fixture inputs. Native tally, enactment and policy consequences are not edited.
    await billsCollection(db).updateOne(
      { _id: passed },
      {
        $set: {
          vetoOverrideVotes: Object.fromEntries(
            assembly.map((a, i) => [`npp_${a.nppId}`, i < 280 ? "for" : "against"])
          ),
        },
      }
    );
    assert.equal(
      (
        await executePresidentialBillAction(
          db,
          failed,
          president.nppId!,
          "veto",
          "Fixture objections",
          "npp"
        )
      ).success,
      true
    );
    await billsCollection(db).updateOne(
      { _id: failed },
      {
        $set: {
          vetoOverrideVotes: Object.fromEntries(
            assembly.map((a, i) => [`npp_${a.nppId}`, i < 279 ? "for" : "against"])
          ),
        },
      }
    );
    const beforePolicy = JSON.stringify(await centralBanksCollection(db).findOne({ _id: "TER" }));
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await run(returned.overrideVotingEndsOnTurn!, tx);
        throw new Error("deliberate native institutional consequence rollback");
      }),
      /deliberate native institutional consequence rollback/
    );
    assert.equal((await billsCollection(db).findOne({ _id: passed }))!.status, "veto_override");
    assert.equal(
      JSON.stringify(await centralBanksCollection(db).findOne({ _id: "TER" })),
      beforePolicy
    );
    await run(returned.overrideVotingEndsOnTurn!);
    const enacted = (await billsCollection(db).findOne({ _id: passed }))!;
    assert.equal(enacted.status, "signed");
    assert.equal(enacted.presidentAction, "override");
    assert.equal(enacted.overrideDisplaySnapshot?.house.for, 280);
    assert.equal(enacted.overrideDisplaySnapshot?.house.seats, 420);
    assert.equal(
      (await centralBanksCollection(db).findOne({ _id: "TER" }))!.governmentControlled,
      true
    );
    const after = JSON.stringify(await centralBanksCollection(db).findOne({ _id: "TER" }));
    await run(returned.overrideVotingEndsOnTurn!);
    assert.equal(JSON.stringify(await centralBanksCollection(db).findOne({ _id: "TER" })), after);
    assert.equal((await billsCollection(db).findOne({ _id: failed }))!.status, "override_failed");
    const fiscalAfter = (await federalBudgetCollection(db).findOne({ _id: "TER" }))!;
    assert.equal(fiscalAfter.revenue.total, 1_101_600_000_000);
    assert.equal(fiscalAfter.spending.total, 1_198_800_000_000);
    const priorityIds = await Promise.all(
      Array.from({ length: 4 }, (_, i) => create(`TER priority fixture ${i}`, "grant"))
    );
    const priorityResults = await Promise.all(
      priorityIds.map((billId) =>
        designateTerenaPriority(db, {
          billId,
          actorId: president.nppId!,
          actorKind: "npp",
          now,
        })
      )
    );
    assert.deepEqual(priorityResults.map((r) => r.status).sort(), [200, 200, 200, 409]);
    const designated = await billsCollection(db)
      .find({ terenaPriority: { $exists: true } })
      .toArray();
    assert.equal(designated.length, 3);
    assert.equal(
      (
        await designateTerenaPriority(db, {
          billId: designated[0]._id,
          actorId: president.nppId!,
          actorKind: "npp",
          now,
        })
      ).status,
      200
    );
    assert.equal(
      await billsCollection(db).countDocuments({ terenaPriority: { $exists: true } }),
      3
    );
    assert.throws(() => assertSeedContractForReset("2028-default"), /not a shipping preset/);
    const { checkSeedContract } = await import("../../src/lib/seeds/contract/checkSeedContract");
    const { getSuccessionRule } = await import("../../src/lib/elections/rules/executiveSuccession");
    const { COUNTRY_BILL_PHASES, COUNTRY_ELECTION_PHASES } =
      await import("../../src/lib/turn/countryPhases");
    assert.equal(COUNTRY_BILL_PHASES.TER?.fn, processTerenaBills);
    assert.equal(COUNTRY_ELECTION_PHASES.TER?.length ?? 0, 1);
    assert.throws(() => getSuccessionRule("TER", "presidential"), /No executive succession rule/);
    const { buildTerenaPresidentialMandate, terenaCivilDateTurn } =
      await import("../../src/lib/countries/ter/rules/presidentialElection");
    const { processTerenaPresidentialTransition } =
      await import("../../src/lib/countries/ter/elections/presidentialTransition");
    const { initElectionVoteTally } =
      await import("../../src/lib/elections/engine/tallyInitialization");
    const { electionsCollection } = await import("../../src/lib/db/repositories/elections");
    const { electionCandidatesCollection } =
      await import("../../src/lib/db/repositories/electionCandidates");
    const { electionVoteTalliesCollection } =
      await import("../../src/lib/db/repositories/electionVoteTallies");
    const cabinetHolderIds = new Set(
      (await cabinetMembersCollection(db).find({ countryId: "TER" }).toArray()).flatMap((m) =>
        m.nppId ? [m.nppId.toHexString()] : []
      )
    );
    const nominees = await nppsCollection(db)
      .find({
        _id: {
          $in: assembly
            .filter(
              (a) =>
                !a.nppId!.equals(speaker.nppId!) && !cabinetHolderIds.has(a.nppId!.toHexString())
            )
            .map((a) => a.nppId!),
        },
        countryId: "TER",
        retiredAt: null,
        birthYear: { $lte: 1992 },
      })
      .sort({ _id: 1 })
      .limit(3)
      .toArray();
    assert.equal(nominees.length, 3);
    const presidentialRaceId = new ObjectId();
    const presidentialBinding = buildTerenaPresidentialMandate("2028-10-14");
    await electionsCollection(db).insertOne({
      _id: presidentialRaceId,
      countryId: "TER",
      electionType: "president",
      state: "TER",
      totalSeats: 1,
      cycle: 1,
      electionYear: 2028,
      status: "completed",
      terenaPresidentialMandate: presidentialBinding,
      createdAt: now,
      updatedAt: now,
    });
    const raceCandidates = nominees.map((npp) => ({
      _id: new ObjectId(),
      electionId: presidentialRaceId,
      characterId: npp._id,
      characterName: npp.name,
      party: npp.party!,
      nppId: npp._id,
      isNPP: true,
      status: "active" as const,
      enteredAt: now,
    }));
    const { accumulateGeneralElectionVotes } = await import("../../src/lib/turn/primaryResolution");
    const nativeRaceId = new ObjectId();
    const nativeCandidates = raceCandidates.map((candidate) => ({
      ...candidate,
      _id: new ObjectId(),
      electionId: nativeRaceId,
    }));
    await electionsCollection(db).insertOne({
      _id: nativeRaceId,
      countryId: "TER",
      electionType: "president",
      state: "TER",
      totalSeats: 1,
      cycle: 1,
      electionYear: 2028,
      status: "active",
      terenaPresidentialMandate: presidentialBinding,
      startTurn: 36,
      primaryEndTurn: 36,
      endTurn: 40,
      startTime: now,
      primaryEndTime: now,
      endTime: new Date(now.getTime() + 4 * 3_600_000),
      createdAt: now,
      updatedAt: now,
    });
    await electionCandidatesCollection(db).insertMany(nativeCandidates);
    await initElectionVoteTally(nativeRaceId, nativeCandidates, "TER");
    assert.equal(
      (await electionVoteTalliesCollection(db).findOne({ electionId: nativeRaceId }))!
        .countingMethod,
      "pr_stv"
    );
    const nativeScope = { electionIds: [nativeRaceId] };
    const firstAccumulationStarted = performance.now();
    await accumulateGeneralElectionVotes(now, 37, nativeScope);
    const firstAccumulationMs = performance.now() - firstAccumulationStarted;
    const firstNativeTally = (await electionVoteTalliesCollection(db).findOne({
      electionId: nativeRaceId,
    }))!;
    validateRankedBallots(firstNativeTally.rankedBallots, firstNativeTally.totalVotes);
    const firstNativeVotes = Object.values(firstNativeTally.totalVotes).reduce((a, b) => a + b, 0);
    assert(firstNativeVotes > 0, "Native regional census must produce real ranked ballots");
    await accumulateGeneralElectionVotes(now, 37, nativeScope);
    assert.deepEqual(
      (await electionVoteTalliesCollection(db).findOne({ electionId: nativeRaceId }))!.totalVotes,
      firstNativeTally.totalVotes
    );
    const secondAccumulationStarted = performance.now();
    await accumulateGeneralElectionVotes(now, 38, nativeScope);
    const secondAccumulationMs = performance.now() - secondAccumulationStarted;
    const secondNativeTally = (await electionVoteTalliesCollection(db).findOne({
      electionId: nativeRaceId,
    }))!;
    validateRankedBallots(secondNativeTally.rankedBallots, secondNativeTally.totalVotes);
    const secondNativeVotes = Object.values(secondNativeTally.totalVotes).reduce(
      (a, b) => a + b,
      0
    );
    assert(secondNativeVotes > firstNativeVotes);
    const nativeElectionVoteAccumulation = {
      nativeHost: "accumulateGeneralElectionVotes",
      regionalCensusRecords: await db
        .collection("stateDemographics")
        .countDocuments({ countryId: "TER" }),
      periods: [37, 38],
      firstPeriodVotes: firstNativeVotes,
      secondPeriodCumulativeVotes: secondNativeVotes,
      nativeAgeEligiblePopulation,
      firstAccumulationMs,
      secondAccumulationMs,
      weightedRankings: secondNativeTally.rankedBallots!.length,
      samePeriodReplay: "passed",
      ordinaryNominationDemonstrated: false,
    };
    await electionCandidatesCollection(db).insertMany(raceCandidates);
    await initElectionVoteTally(presidentialRaceId, raceCandidates, "TER", undefined, {
      countingMethod: "pr_stv",
    });
    const candidateIds = raceCandidates.map((c) => c._id.toHexString());
    // Authored ballot evidence exercises native counting, not nomination or voter accumulation.
    await electionVoteTalliesCollection(db).updateOne(
      { electionId: presidentialRaceId },
      {
        $set: {
          totalVotes: { [candidateIds[0]]: 40, [candidateIds[1]]: 35, [candidateIds[2]]: 25 },
          rankedBallots: [
            { preferences: candidateIds, weight: 40 },
            { preferences: [candidateIds[1], candidateIds[0], candidateIds[2]], weight: 35 },
            { preferences: [candidateIds[2], candidateIds[1], candidateIds[0]], weight: 25 },
          ],
        },
      }
    );
    const transitionPhase = COUNTRY_ELECTION_PHASES.TER![0];
    assert.equal(transitionPhase.name, "terPresidentialTransition");
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await processTerenaPresidentialTransition(tx, now, 49);
        throw new Error("deliberate native presidential certification rollback");
      }),
      /deliberate native presidential certification rollback/
    );
    assert.equal(
      (await electionVoteTalliesCollection(db).findOne({ electionId: presidentialRaceId }))!
        .finalized,
      false
    );
    assert.equal(
      (await electionsCollection(db).findOne({ _id: presidentialRaceId }))!
        .terenaPresidentialMandate!.certification,
      undefined
    );
    assert.deepEqual(await transitionPhase.fn(now, 49), { certified: 1, assumed: 0 });
    const certifiedRace = (await electionsCollection(db).findOne({ _id: presidentialRaceId }))!;
    assert.equal(
      certifiedRace.terenaPresidentialMandate!.certification!.winnerCandidateId,
      candidateIds[1]
    );
    assert.equal(
      (await electedOfficialsCollection(db).findOne({
        countryId: "TER",
        officeType: "president",
      }))!.nppId!.toHexString(),
      president.nppId!.toHexString()
    );
    assert.equal(
      await electedOfficialsCollection(db).countDocuments({
        countryId: "TER",
        officeType: "terAssembly",
        nppId: nominees[1]._id,
      }),
      1
    );
    const assumptionTurn = Math.ceil(terenaCivilDateTurn(presidentialBinding.assumptionDate, 2028));
    assert.deepEqual(await transitionPhase.fn(now, assumptionTurn - 1), {
      certified: 0,
      assumed: 0,
    });
    const cabinetBeforeAssumption = JSON.stringify(
      await cabinetMembersCollection(db).find({ countryId: "TER" }).sort({ _id: 1 }).toArray()
    );
    await assert.rejects(
      withSessionDb(db, async (tx) => {
        await processTerenaPresidentialTransition(tx, now, assumptionTurn);
        throw new Error("deliberate native presidential assumption rollback");
      }),
      /deliberate native presidential assumption rollback/
    );
    assert.equal(
      (await electedOfficialsCollection(db).findOne({
        countryId: "TER",
        officeType: "president",
      }))!.nppId!.toHexString(),
      president.nppId!.toHexString()
    );
    assert.equal(
      JSON.stringify(
        await cabinetMembersCollection(db).find({ countryId: "TER" }).sort({ _id: 1 }).toArray()
      ),
      cabinetBeforeAssumption
    );
    assert.equal(
      (await nppsCollection(db).findOne({ _id: nominees[1]._id }))!.executiveTermsServed?.TER ?? 0,
      0
    );
    assert.equal(
      await electedOfficialsCollection(db).countDocuments({
        countryId: "TER",
        officeType: "terAssembly",
        nppId: nominees[1]._id,
      }),
      1
    );
    const transitionStartedAt = performance.now();
    const assumptionResults = await Promise.all([
      transitionPhase.fn(now, assumptionTurn),
      transitionPhase.fn(now, assumptionTurn),
    ]);
    assert.deepEqual(
      assumptionResults.map((r) => (r as { assumed: number }).assumed).sort(),
      [0, 1]
    );
    const presidentialAssumptionMs = performance.now() - transitionStartedAt;
    const newPresident = (await electedOfficialsCollection(db).findOne({
      countryId: "TER",
      officeType: "president",
    }))!;
    assert.equal(newPresident.nppId!.toHexString(), nominees[1]._id.toHexString());
    assert.equal(newPresident.termEnds!.toISOString().slice(0, 10), "2034-01-20");
    assert.equal(
      JSON.stringify(
        await cabinetMembersCollection(db).find({ countryId: "TER" }).sort({ _id: 1 }).toArray()
      ),
      cabinetBeforeAssumption
    );
    assert.equal(
      (await nppsCollection(db).findOne({ _id: nominees[1]._id }))!.executiveTermsServed!.TER,
      1
    );
    assert.equal(
      await electedOfficialsCollection(db).countDocuments({
        countryId: "TER",
        officeType: "terAssembly",
        nppId: nominees[1]._id,
      }),
      0
    );
    assert.deepEqual(await transitionPhase.fn(now, assumptionTurn), { certified: 0, assumed: 0 });
    assert.equal(
      (await nppsCollection(db).findOne({ _id: nominees[1]._id }))!.executiveTermsServed!.TER,
      1
    );
    assert.equal(
      await electedOfficialsCollection(db).countDocuments({
        countryId: "TER",
        officeType: "vicePresident",
      }),
      0
    );
    assert.equal(
      (await federalBudgetCollection(db).findOne({ _id: "TER" }))!.treasuryCashLocal,
      50_000_000_000
    );
    console.log(
      JSON.stringify({
        database,
        cleanOpeningCoexistence: true,
        fullWorldBootstrap: false,
        completeNativeTurns: 0,
        firstFullTurnAttempted: false,
        nativeSeedContractGaps: checkSeedContract("2028-default"),
        nativeElectionPhaseCount: COUNTRY_ELECTION_PHASES.TER?.length ?? 0,
        nativeDraftWorldManifest: {
          entities: draftManifest.entries.map((row) => row.entityId),
          qualification: draftManifest.developmentQualification,
          autonomousAndPlayerGates: "blocked",
          campaignGdpPerCapitaTrn: 45_000,
        },
        nativeElectionVoteAccumulation,
        presidentialTransition: {
          nativeInitializedRankedTally: true,
          authoredFixtureBallots: 100,
          nativeVoterAccumulationDemonstrated: false,
          ordinaryNominationDemonstrated: false,
          incumbentPreservedBeforeAssumption: true,
          assumptionDate: presidentialBinding.assumptionDate,
          firstProcessingTurnOnOrAfterAssumption: assumptionTurn,
          contractualTermEnd: "2034-01-20",
          nativeExecutiveSeating: true,
          cabinetContinuity: "other native appointments retained unchanged",
          nativeIncompatibleOfficeVacatedAtAssumption: true,
          certificationRollback: "passed",
          concurrentAssumptionAttempts: 2,
          rollback: "passed",
          replay: "passed",
          presidentialAssumptionMs,
        },
        nativeSuccessionHost:
          "missing TER civil-calendar rule; generic turn deadlines are incompatible",
        population: 72_000_000,
        nationalEmployed: 31_715_374,
        nativeSiteJobs: 67,
        canonicalPoliticians: 530,
        independentBusinessNpcs: 9,
        assemblyMandates: 420,
        speakerRetainsMandate: true,
        presidencyAssumption: "2029-01-20",
        assemblyAssumption: "2030-06-01",
        monetaryScope: ["TER"],
        fxLocalPerAnchor: 2,
        nativeNationalReadModel: national,
        rollback: "passed",
        nativePolicyRollback: "passed",
        speakerSchedulingRollback: "passed",
        nativeNpcAgendaOpening: "passed",
        agendaOpeningMs,
        priorityConcurrentAnnualLimit: "passed",
        frozenTrnConsumers: "passed",
        changedStateReplay: "passed",
        unauthorizedNpcRejected: true,
        secondReturnRejected: true,
        override280: "enacted with persisted central-bank policy consequence",
        override279: "failed without consequence",
        externalRequestsDenied: deniedExternalRequests,
        ordinaryPlayerAdmission: "closed",
        fixturePolicyMutated: true,
      })
    );
  } finally {
    await client.close();
    const pending = global._mongoClientPromise;
    global._mongoClientPromise = undefined;
    await (await pending?.catch(() => null))?.close();
    globalThis.fetch = originalFetch;
  }
}
// Native host imports can retain timers after the isolated database clients close.
main().then(
  () => process.stdout.write("", () => process.exit(0)),
  (error) =>
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`, () =>
      process.exit(1)
    )
);
