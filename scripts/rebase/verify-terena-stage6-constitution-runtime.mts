import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient, ObjectId } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";
import type { Character } from "../../src/lib/db/types/character";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyCivicEvent,
  CivilSocietyOrganization,
} from "../../src/lib/db/types/civilSociety";

/**
 * Stage 6 isolated constitutional-restriction acceptance on a fresh Internal
 * Alpha clone. Fixture-ratified Article II and Article VIII records drive the
 * operative constitutional order; native turns then exercise the restricted
 * expression regime, licensed press, security-qualified deferential review,
 * a manifest-breach court strike, judicial relief and fresh lifecycle state.
 */
async function main() {
  const args = process.argv.slice(2);
  const database = args.find((value) => value.startsWith("--database="))?.split("=")[1];
  const reportPath =
    args.find((value) => value.startsWith("--report="))?.split("=")[1] ??
    `docs/rebase/evidence/terena-stage6-constitution-${database ?? "unknown"}.json`;
  assert.match(
    database ?? "",
    /^lorsain-2-dev-terena-processing-internal-alpha-s6r-20261222$/,
    "Supply --database=lorsain-2-dev-terena-processing-internal-alpha-s6r-20261222"
  );

  process.env.MONGODB_URI = localMongoTarget(database!);
  process.env.MONGODB_DB = database!;
  process.env.MONGO_DB_NAME = database!;
  process.env.DISABLE_DEV_BACKGROUND = "1";
  process.env.CRON_OWNER = "none";
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    process.env[key] = randomBytes(32).toString("hex");

  const report: Record<string, unknown> = {
    database,
    scope:
      "Stage 6 isolated constitutional-restriction scenario: restricted expression and licensed press, then security-qualified deferential review, court strike, relief and fresh lifecycle state",
    sourceRevision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    startedAt: new Date().toISOString(),
    checks: [] as Array<Record<string, unknown>>,
    turns: [] as Array<Record<string, unknown>>,
  };
  const checks = report.checks as Array<Record<string, unknown>>;
  const check = (name: string, condition: unknown, detail?: unknown) => {
    if (!condition) {
      throw new Error(
        `CHECK FAILED: ${name}${detail === undefined ? "" : ` :: ${JSON.stringify(detail)}`}`
      );
    }
    checks.push({ name, detail: detail ?? true });
  };
  let stop: (() => Promise<unknown>) | undefined;

  const adminClient = new MongoClient(localMongoTarget(database!), {
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await adminClient.connect();
    assertLocalReplicaPrimary(await adminClient.db("admin").command({ hello: 1 }));
    await adminClient.close();

    const { getDb } = await import("../../src/lib/mongodb");
    const db = await getDb();
    const characters = db.collection<Character>("characters");
    const organizations = db.collection<CivilSocietyOrganization>("civilSocietyOrganizations");
    const memberships = db.collection<Record<string, any>>("civilSocietyMemberships");
    const events = db.collection<CivilSocietyCivicEvent>("civilSocietyCivicEvents");
    const advocacy = db.collection<CivilSocietyAdvocacyRecord>("civilSocietyAdvocacy");
    const countryStates = db.collection<
      { _id: string; terenaConstitutional?: any; terenaJudicial?: any } & Record<string, any>
    >("countryGameStates");
    const newsPosts = db.collection<{
      civilSocietyTurn?: number;
      newsKind?: string;
      organizationId?: ObjectId;
    }>("newsPosts");
    const { gameStateCollection } = await import("../../src/lib/db/repositories/gameState");
    const { startTurnSystem, stopTurnSystem, processTurn } =
      await import("../../src/lib/turnSystem");
    const { drainDeferredTurnWork, pendingDeferredTurnWork, deferredTurnWorkOutcome } =
      await import("../../src/lib/turn/deferredTurnWork");
    const { terenaInternalAlphaProcessingRefusal } =
      await import("../../src/lib/countries/ter/processingQualification");
    const { seedTerenaCivilSociety } = await import("../../src/lib/civilSociety/seed");
    const { loadCivilSocietyConstitution } =
      await import("../../src/lib/civilSociety/constitution");
    const { createCivicEvent } = await import("../../src/lib/civilSociety/commands");
    const { restrictionReliefActive } = await import("../../src/lib/civilSociety/rules");
    const {
      findTerenaAmendmentAlternative,
      terenaConstitutionalOrder,
      terenaCurrentClauseText,
      terenaNormalizedOrderPatch,
    } = await import("../../src/lib/countries/ter/rules/constitutionalAmendments");
    const { emptyConstitutionalOrder } =
      await import("../../src/lib/countries/ter/rules/constitutionalOrder");
    const { terenaJudicialReviewRule } =
      await import("../../src/lib/countries/ter/rules/constitutionalLaw");
    const { terenaCivilDateAtTurn } =
      await import("../../src/lib/countries/ter/rules/presidentialElection");

    const state0 = await gameStateCollection(db).findOne({ _id: "current" });
    assert.ok(state0, "No game state");
    check(
      "clone starts at turn 79 inactive",
      state0!.currentTurn === 79 && state0!.isActive === false,
      { turn: state0!.currentTurn, isActive: state0!.isActive }
    );
    const dateAtTurn = (turn: number) =>
      terenaCivilDateAtTurn(turn, state0!.startingYear ?? 2028, {
        preIterationActive: state0!.preIteration?.active,
        preIterationTurns: state0!.preIterationTurns ?? 0,
      });
    const hashNumber = (value: string) => {
      let hash = 0;
      for (let index = 0; index < value.length; index++)
        hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
      return hash;
    };
    const ratifyRecord = (subjectId: string, alternativeId: string, turn: number) => {
      const found = findTerenaAmendmentAlternative(subjectId, alternativeId);
      assert.ok(found, `Unknown amendment ${subjectId}/${alternativeId}`);
      assert.equal(found!.selectable, true, `Amendment ${alternativeId} must be selectable`);
      return {
        proposalId: `stage6-fixture-${subjectId}-${alternativeId}`,
        subjectId: found!.subject.id,
        articleId: found!.subject.articleId,
        targetClauseId: found!.subject.targetClauseId,
        alternativeId: found!.alternative.id,
        title: `${found!.subject.subject}: ${found!.alternative.label}`,
        clauseText: found!.alternative.proposedClauseText,
        priorClauseText:
          terenaCurrentClauseText(emptyConstitutionalOrder(), found!.subject.targetClauseId) ??
          found!.alternative.proposedClauseText,
        ratifiedTurn: turn,
        ratifiedDate: dateAtTurn(turn),
        orderPatch: terenaNormalizedOrderPatch(found!.alternative),
      };
    };
    const setRatified = async (records: unknown[], turn: number) => {
      await countryStates.updateOne(
        { _id: "TER" },
        {
          $set: {
            terenaConstitutional: { proposals: [], ratified: records },
            updatedAt: new Date(),
          },
          $setOnInsert: { countryId: "TER", createdAt: new Date() },
        },
        { upsert: true }
      );
      const row = await countryStates.findOne(
        { _id: "TER" },
        { projection: { terenaConstitutional: 1 } }
      );
      return terenaConstitutionalOrder(
        row?.terenaConstitutional ?? { proposals: [], ratified: [] }
      );
    };

    const seeded = await seedTerenaCivilSociety(db);
    check(
      "isolated clone seeds 16 canonical organizations for the scenario",
      seeded.inserted === 16,
      seeded
    );
    const orgs = await organizations.find({ countryId: "TER" }).toArray();
    const orgByCanonical = new Map(orgs.map((org) => [org.canonicalId, org]));
    const clf = orgByCanonical.get("ORG_CLF");
    const can = orgByCanonical.get("ORG_CAN");
    const pub = orgByCanonical.get("ORG_PUB");
    const northmarch = orgByCanonical.get("MEDIA_NORTHMARCH_DISPATCH");
    const valen = orgByCanonical.get("MEDIA_VALEN_LEDGER");
    const solenne = orgByCanonical.get("MEDIA_SOLENNE_HERALD");
    const publicBroadcast = orgByCanonical.get("MEDIA_TERENA_PUBLIC_BROADCAST");
    assert.ok(
      clf && can && pub && northmarch && valen && solenne && publicBroadcast,
      "Expected canonical civil society organizations and outlets"
    );
    const tomas0 = await characters.findOne({ name: "Tomas Reed" });
    assert.ok(tomas0, "Expected Tomas Reed character");
    const now = new Date();
    // Fixture: Tomas leads the Civil Liberties Forum so a real player command
    // can seek a protest permit before and after the constitutional changes.
    await organizations.updateOne(
      { _id: clf!._id },
      {
        $set: {
          status: "active",
          capacity: Math.max(Number(clf!.capacity ?? 0), 80),
          leadership: {
            kind: "character",
            characterId: tomas0!._id,
            name: tomas0!.name,
            title: clf!.leadership?.title || "Director",
            sinceTurn: 79,
          },
          updatedAt: now,
        },
        $unset: { restriction: "" },
      }
    );
    await memberships.updateOne(
      { orgId: clf!._id, memberKind: "character", memberId: tomas0!._id },
      {
        $set: {
          memberName: tomas0!.name,
          role: "leader",
          status: "active",
          participationScore: 10,
          updatedAt: now,
        },
        $setOnInsert: {
          _id: new ObjectId(),
          orgId: clf!._id,
          countryId: "TER",
          memberKind: "character",
          memberId: tomas0!._id,
          joinedTurn: 79,
          duesPaidTotal: 0,
          contributionTotal: 5000,
          createdAt: now,
        },
      },
      { upsert: true }
    );
    await characters.updateOne({ _id: tomas0!._id }, { $set: { actions: 140, updatedAt: now } });

    // -----------------------------------------------------------------------
    // Phase 1: restricted political expression + licensed press, turn 80-81.
    // -----------------------------------------------------------------------
    const phase1Order = await setRatified(
      [ratifyRecord("art2_civil_liberties", "restricted_political_expression", 80)],
      80
    );
    const phase1Context = await loadCivilSocietyConstitution(db);
    check(
      "fixture-ratified restricted expression record resolves the operative order",
      phase1Order.civilLiberties === "restricted_political_expression" &&
        phase1Order.pressFreedom === "licensed_press" &&
        phase1Context.order.civilLiberties === "restricted_political_expression" &&
        phase1Context.order.pressFreedom === "licensed_press",
      {
        civilLiberties: phase1Order.civilLiberties,
        pressFreedom: phase1Order.pressFreedom,
        ratified: phase1Order.lastAmendedDate,
      }
    );
    check(
      "restricted expression rules require permits, block critical advocacy and remove court review",
      phase1Context.civilRule.mode === "restricted_political_expression" &&
        phase1Context.civilRule.registrationRequired === true &&
        phase1Context.civilRule.permitRequiredForProtest === true &&
        phase1Context.civilRule.permitRequiredForCampaign === true &&
        phase1Context.civilRule.restrictionReviewable === false &&
        phase1Context.civilRule.suspensionAuthority === "government_order" &&
        phase1Context.civilRule.allowCriticalAdvocacy === false &&
        phase1Context.civilRule.organizingCapacityBonus === -4,
      phase1Context.civilRule
    );
    check(
      "licensed press rules impose one editorial per turn and critical-outlet reach limits",
      phase1Context.pressRule.mode === "licensed_press" &&
        phase1Context.pressRule.licenseRequiredForEditorials === true &&
        phase1Context.pressRule.editorialCapPerTurn === 1 &&
        phase1Context.pressRule.criticalOutletReachMultiplier === 0.65 &&
        phase1Context.pressRule.alignedOutletReachMultiplier === 1.2 &&
        Math.abs(phase1Context.governingLean - -0.1345238095) < 0.0001,
      {
        pressRule: phase1Context.pressRule,
        governingLean: phase1Context.governingLean,
      }
    );

    let tomas = await characters.findOne({ _id: tomas0!._id });
    const actionsBeforeDeniedEvent = tomas!.actions;
    const deniedEvent = (await createCivicEvent(db, tomas!, clf!.slug, {
      kind: "protest",
      title: "Civil liberties protest",
      description:
        "Residents gather to defend free expression and assembly under the restricted expression regime.",
      issueId: "ISS_LIBERTY",
      regionIds: ["FDV"],
      durationTurns: 2,
    })) as Record<string, any>;
    const deniedEventDoc = await events.findOne({
      _id: new ObjectId(String(deniedEvent.eventId)),
    });
    tomas = await characters.findOne({ _id: tomas0!._id });
    check(
      "restricted expression denies a critical organization's protest permit",
      deniedEvent.ok === true &&
        deniedEvent.statusLabel === "blocked" &&
        deniedEvent.permitStatus === "denied" &&
        deniedEventDoc?.status === "blocked" &&
        deniedEventDoc?.permitStatus === "denied" &&
        deniedEventDoc?.actualParticipants === 0 &&
        /refused because the action criticizes the governing order/i.test(
          String(deniedEventDoc?.permitNote ?? "")
        ) &&
        tomas!.actions === actionsBeforeDeniedEvent - 2,
      {
        result: deniedEvent,
        persistedStatus: deniedEventDoc?.status,
        permitStatus: deniedEventDoc?.permitStatus,
        permitNote: deniedEventDoc?.permitNote,
        actionsBefore: actionsBeforeDeniedEvent,
        actionsAfter: tomas!.actions,
      }
    );

    const plannedCanEventId = new ObjectId();
    await events.insertOne({
      _id: plannedCanEventId,
      orgId: can!._id,
      orgName: can!.name,
      countryId: "TER",
      kind: "protest",
      title: "Climate justice march",
      description:
        "A planned Climate Action Network march that must obey the operative assembly-permit regime.",
      issueId: can!.issueIds[0] ?? "ISS_CLIMATE",
      regionIds: ["P01"],
      status: "planned",
      startTurn: 81,
      durationTurns: 2,
      endTurn: 83,
      plannedParticipants: 500,
      actualParticipants: 0,
      participantCharacterIds: [],
      capacityCost: 26,
      moneyCost: 0,
      evidenceRefs: ["stage6-fixture:planned-can-march"],
      permitStatus: "not_required",
      createdByKind: "npc",
      createdByName: `${can!.shortName} leadership`,
      createdTurn: 80,
      updatedAt: now,
    });

    const until = async () => {
      await drainDeferredTurnWork();
      const deadline = Date.now() + 60_000;
      while ((globalThis as any)._ahdPostTurnScansRunning && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 100));
      assert.notEqual(
        (globalThis as any)._ahdPostTurnScansRunning,
        true,
        "Post-turn scans did not finish"
      );
    };
    const started = await startTurnSystem();
    assert.equal(started.success, true, started.message);
    stop = stopTurnSystem;
    const runOneTurn = async (expected: number) => {
      const state = await gameStateCollection(db).findOne({ _id: "current" });
      assert.equal(state!.currentTurn, expected - 1, "Unexpected turn before processing");
      const refusal = await terenaInternalAlphaProcessingRefusal(db, state, {
        databaseName: database!,
        expectedTurn: state!.currentTurn,
      });
      if (refusal) throw new Error(`Processing refused: ${JSON.stringify(refusal)}`);
      const deferredBefore = deferredTurnWorkOutcome();
      const startedAt = Date.now();
      const result = await processTurn();
      await until();
      const warnings = result.warnings ?? [];
      const row = {
        turn: result.turn,
        expected,
        durationMs: Date.now() - startedAt,
        success: result.success,
        message: result.message,
        warnings,
        health: result.health,
      };
      (report.turns as Array<Record<string, unknown>>).push(row);
      assert.equal(result.success, true, `Turn ${expected} failed: ${result.message}`);
      assert.equal(result.turn, expected, `Expected turn ${expected}, got ${result.turn}`);
      assert.equal(pendingDeferredTurnWork(), 0, "Deferred work still pending");
      assert.equal(deferredTurnWorkOutcome().failed, deferredBefore.failed, "Deferred work failed");
      assert.equal(warnings.length, 0, `Turn ${expected} warnings: ${JSON.stringify(warnings)}`);
      return result;
    };

    await runOneTurn(80);

    const after80Can = await organizations.findOne({ _id: can!._id });
    const after80Pub = await organizations.findOne({ _id: pub!._id });
    const outletsAfter80 = await organizations
      .find({ countryId: "TER", category: "media" })
      .toArray();
    const outletByCanonicalAfter80 = new Map(
      outletsAfter80.map((outlet) => [outlet.canonicalId, outlet])
    );
    check(
      "turn 80 preserves critical organizations until a restriction trigger and applies licensed press status",
      after80Can?.status === "active" &&
        after80Can?.restriction == null &&
        after80Pub?.status === "active" &&
        after80Pub?.restriction == null &&
        outletByCanonicalAfter80.get("MEDIA_NORTHMARCH_DISPATCH")?.mediaProfile?.licenseStatus ===
          "restricted" &&
        outletByCanonicalAfter80.get("MEDIA_VALEN_LEDGER")?.mediaProfile?.licenseStatus ===
          "licensed" &&
        outletByCanonicalAfter80.get("MEDIA_SOLENNE_HERALD")?.mediaProfile?.licenseStatus ===
          "licensed" &&
        outletByCanonicalAfter80.get("MEDIA_TERENA_PUBLIC_BROADCAST")?.mediaProfile
          ?.licenseStatus === "public_charter",
      {
        canStatus: after80Can?.status ?? null,
        pubStatus: after80Pub?.status ?? null,
        licenseStatuses: outletsAfter80.map((outlet) => ({
          name: outlet.shortName,
          licenseStatus: outlet.mediaProfile?.licenseStatus,
        })),
      }
    );

    await runOneTurn(81);

    const canAfter81 = await organizations.findOne({ _id: can!._id });
    const pubAfter81 = await organizations.findOne({ _id: pub!._id });
    const judicialAfter81 = await countryStates.findOne(
      { _id: "TER" },
      { projection: { terenaJudicial: 1 } }
    );
    const casesAfter81: any[] = judicialAfter81?.terenaJudicial?.cases ?? [];
    const canRestrictionAdvocacy = await advocacy.findOne({
      orgId: can!._id,
      kind: "public_statement",
      actorName: "Government order",
      turn: 81,
    });
    check(
      "turn 81 suspends critical organizations without a court case under restricted expression",
      canAfter81?.status === "suspended" &&
        canAfter81?.restriction?.status === "active" &&
        canAfter81?.restriction?.imposedTurn === 81 &&
        canAfter81?.restriction?.caseId == null &&
        /Suspended by government order for political expression outside the registered limits/i.test(
          String(canAfter81?.restriction?.reason ?? "")
        ) &&
        pubAfter81?.status === "suspended" &&
        pubAfter81?.restriction?.status === "active" &&
        pubAfter81?.restriction?.caseId == null &&
        casesAfter81.filter((row) => row.challengedId === can!._id.toHexString()).length === 0 &&
        casesAfter81.filter((row) => row.challengedId === pub!._id.toHexString()).length === 0,
      {
        canStatus: canAfter81?.status,
        canRestriction: canAfter81?.restriction ?? null,
        pubStatus: pubAfter81?.status,
        pubRestriction: pubAfter81?.restriction ?? null,
        casesAfter81: casesAfter81.map((row) => ({
          id: row.id,
          ground: row.ground,
          challengedId: row.challengedId,
          status: row.status,
        })),
      }
    );
    check(
      "restricted-expression suspension records a government-order advocacy statement without a case reference",
      canRestrictionAdvocacy?.kind === "public_statement" &&
        canRestrictionAdvocacy?.stance === "oppose" &&
        canRestrictionAdvocacy?.evidenceRefs?.includes(`restriction:${can!._id.toHexString()}`) ===
          true &&
        canRestrictionAdvocacy?.evidenceRefs?.some((ref) => ref.startsWith("case:")) !== true,
      {
        advocacy: canRestrictionAdvocacy
          ? {
              kind: canRestrictionAdvocacy.kind,
              actorName: canRestrictionAdvocacy.actorName,
              evidenceRefs: canRestrictionAdvocacy.evidenceRefs,
              note: canRestrictionAdvocacy.note,
            }
          : null,
      }
    );
    const plannedCanEventAfter81 = await events.findOne({ _id: plannedCanEventId });
    check(
      "lifecycle reads the fresh restricted organization and blocks the planned protest",
      plannedCanEventAfter81?.status === "blocked" &&
        plannedCanEventAfter81?.permitStatus === "denied" &&
        plannedCanEventAfter81?.actualParticipants === 0 &&
        /refused because the action criticizes the governing order/i.test(
          String(plannedCanEventAfter81?.permitNote ?? "")
        ),
      {
        status: plannedCanEventAfter81?.status,
        permitStatus: plannedCanEventAfter81?.permitStatus,
        permitNote: plannedCanEventAfter81?.permitNote,
      }
    );
    const editorialCounts81 = await newsPosts
      .aggregate<{ _id: ObjectId; count: number }>([
        { $match: { civilSocietyTurn: 81, newsKind: "editorial" } },
        { $group: { _id: "$organizationId", count: { $sum: 1 } } },
      ])
      .toArray();
    const editorialCount = (orgId: ObjectId) =>
      editorialCounts81.find((row) => String(row._id) === orgId.toHexString())?.count ?? 0;
    const totalEditorials81 = editorialCounts81.reduce((sum, row) => sum + row.count, 0);
    const northmarchAfter81 = await organizations.findOne({ _id: northmarch!._id });
    check(
      "licensed press blocks the restricted outlet's editorials and caps each licensed outlet at one per turn",
      northmarchAfter81?.mediaProfile?.licenseStatus === "restricted" &&
        editorialCount(northmarch!._id) === 0 &&
        editorialCount(valen!._id) <= 1 &&
        editorialCount(solenne!._id) <= 1 &&
        editorialCount(publicBroadcast!._id) <= 1 &&
        totalEditorials81 >= 1,
      {
        northmarchLicense: northmarchAfter81?.mediaProfile?.licenseStatus,
        editorialCounts: {
          northmarch: editorialCount(northmarch!._id),
          valen: editorialCount(valen!._id),
          solenne: editorialCount(solenne!._id),
          publicBroadcast: editorialCount(publicBroadcast!._id),
        },
        totalEditorials81,
      }
    );

    // -----------------------------------------------------------------------
    // Phase 2: security-qualified liberties + deferential review + licensed press.
    // -----------------------------------------------------------------------
    // Clear the phase-1 unrestricted suspensions as an explicit scenario fixture
    // reset so the same clone can isolate the court-reviewed restriction branch.
    await organizations.updateMany(
      { _id: { $in: [can!._id, pub!._id] } },
      { $set: { status: "active", updatedAt: new Date() }, $unset: { restriction: "" } }
    );
    const phase2Order = await setRatified(
      [
        ratifyRecord("art2_civil_liberties", "security_qualified_liberties", 82),
        ratifyRecord("art8_judicial_review", "deferential_review", 82),
        ratifyRecord("art2_press_freedom", "licensed_press", 82),
      ],
      82
    );
    const phase2Context = await loadCivilSocietyConstitution(db);
    const reviewRule = terenaJudicialReviewRule(phase2Order);
    check(
      "fixture-ratified security-qualified and deferential records resolve the operative order",
      phase2Order.civilLiberties === "security_qualified_liberties" &&
        phase2Order.judicialReview === "deferential_review" &&
        phase2Order.pressFreedom === "licensed_press" &&
        phase2Context.order.judicialReview === "deferential_review",
      {
        civilLiberties: phase2Order.civilLiberties,
        judicialReview: phase2Order.judicialReview,
        pressFreedom: phase2Order.pressFreedom,
      }
    );
    check(
      "security-qualified liberties permit protest with review while deferential review reaches manifest breaches only",
      phase2Context.civilRule.mode === "security_qualified_liberties" &&
        phase2Context.civilRule.registrationRequired === true &&
        phase2Context.civilRule.permitRequiredForProtest === true &&
        phase2Context.civilRule.permitRequiredForCampaign === false &&
        phase2Context.civilRule.restrictionReviewable === true &&
        phase2Context.civilRule.suspensionAuthority === "government_order" &&
        phase2Context.civilRule.allowCriticalAdvocacy === true &&
        phase2Context.civilRule.organizingCapacityBonus === 0 &&
        reviewRule.mode === "deferential_review" &&
        reviewRule.manifestBreachOnly === true &&
        reviewRule.proportionalityReview === false &&
        reviewRule.executiveActsReviewable === true,
      {
        civilRule: phase2Context.civilRule,
        reviewRule,
      }
    );

    await runOneTurn(82);

    const canAfter82 = await organizations.findOne({ _id: can!._id });
    check(
      "turn 82 leaves the reset critical organization active before the next restriction trigger",
      canAfter82?.status === "active" && canAfter82?.restriction == null,
      {
        status: canAfter82?.status ?? null,
        restriction: canAfter82?.restriction ?? null,
      }
    );

    await runOneTurn(83);

    const canAfter83 = await organizations.findOne({ _id: can!._id });
    const judicialAfter83 = await countryStates.findOne(
      { _id: "TER" },
      { projection: { terenaJudicial: 1 } }
    );
    const casesAfter83: any[] = judicialAfter83?.terenaJudicial?.cases ?? [];
    const canCase = casesAfter83.find((row) => row.id === canAfter83?.restriction?.caseId);
    const seatedJustices = await db.collection("electedOfficials").countDocuments({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      seatsHeld: { $gt: 0 },
    });
    check(
      "turn 83 restricts the critical organization with a linked manifest review case",
      canAfter83?.status === "suspended" &&
        canAfter83?.restriction?.status === "active" &&
        canAfter83?.restriction?.imposedTurn === 83 &&
        typeof canAfter83?.restriction?.caseId === "string" &&
        canAfter83!.restriction!.caseId!.length > 0 &&
        /Restricted by government order on public order grounds pending constitutional review/i.test(
          String(canAfter83?.restriction?.reason ?? "")
        ) &&
        canCase?.kind === "constitutional_review" &&
        canCase?.ground === "manifest" &&
        canCase?.challengedType === "executive_act" &&
        canCase?.challengedId === can!._id.toHexString(),
      {
        status: canAfter83?.status,
        restriction: canAfter83?.restriction ?? null,
        case: canCase
          ? {
              id: canCase.id,
              kind: canCase.kind,
              ground: canCase.ground,
              challengedType: canCase.challengedType,
              challengedId: canCase.challengedId,
              openedTurn: canCase.openedTurn,
            }
          : null,
      }
    );
    check(
      "NPC Justices vote on the linked case and the deferential Court strikes the manifest breach",
      canCase?.status === "decided" &&
        canCase?.decision === "strike" &&
        canCase?.outcome?.mode === "deferential_review" &&
        canCase?.outcome?.invalidatesChallengedAct === true &&
        canCase?.outcome?.binding === true &&
        canCase?.outcome?.seatedJustices === seatedJustices &&
        seatedJustices > 0 &&
        canCase?.outcome?.participatingJustices === seatedJustices &&
        canCase?.outcome?.strikeVotes === seatedJustices &&
        canCase?.outcome?.upholdVotes === 0 &&
        Object.keys(canCase?.votes ?? {}).length === seatedJustices,
      {
        seatedJustices,
        caseId: canCase?.id ?? null,
        decision: canCase?.decision ?? null,
        outcome: canCase?.outcome ?? null,
        voteCount: Object.keys(canCase?.votes ?? {}).length,
      }
    );

    const plannedLiftEventId = new ObjectId();
    await events.insertOne({
      _id: plannedLiftEventId,
      orgId: can!._id,
      orgName: can!._id ? can!.name : can!.name,
      countryId: "TER",
      kind: "protest",
      title: "Climate justice assembly",
      description:
        "A planned assembly on the lift turn that must see the organization's fresh post-review state.",
      issueId: can!.issueIds[0] ?? "ISS_CLIMATE",
      regionIds: ["P01"],
      status: "planned",
      startTurn: 84,
      durationTurns: 2,
      endTurn: 86,
      plannedParticipants: 600,
      actualParticipants: 0,
      participantCharacterIds: [],
      capacityCost: 26,
      moneyCost: 0,
      evidenceRefs: ["stage6-fixture:planned-post-review-assembly"],
      permitStatus: "not_required",
      createdByKind: "npc",
      createdByName: `${can!.shortName} leadership`,
      createdTurn: 83,
      updatedAt: new Date(),
    });

    await runOneTurn(84);

    const canAfter84 = await organizations.findOne({ _id: can!._id });
    const pubAfter84 = await organizations.findOne({ _id: pub!._id });
    const plannedLiftEvent = await events.findOne({ _id: plannedLiftEventId });
    const canCaseId = canCase?.id as string;
    check(
      "turn 84 lifts the invalidated restriction through the Court's relief path",
      canAfter84?.status === "active" &&
        canAfter84?.restriction?.status === "lifted" &&
        canAfter84?.restriction?.liftedTurn === 84 &&
        canAfter84?.restriction?.liftedByCaseId === canCaseId &&
        canAfter84?.restriction?.imposedTurn === 83 &&
        canAfter84?.restriction?.caseId === canCaseId &&
        restrictionReliefActive(canAfter84?.restriction ?? null, 84) === true &&
        pubAfter84?.restriction?.status === "lifted" &&
        pubAfter84?.restriction?.liftedTurn === 84 &&
        restrictionReliefActive(pubAfter84?.restriction ?? null, 84) === true,
      {
        canStatus: canAfter84?.status,
        canRestriction: canAfter84?.restriction ?? null,
        pubStatus: pubAfter84?.status,
        pubRestriction: pubAfter84?.restriction ?? null,
      }
    );
    check(
      "civic-event lifecycle uses fresh post-lift organization state and grants the permit",
      plannedLiftEvent?.status === "active" &&
        plannedLiftEvent?.permitStatus === "granted" &&
        /security-qualified assembly rules/i.test(String(plannedLiftEvent?.permitNote ?? "")) &&
        Number(plannedLiftEvent?.actualParticipants ?? 0) >= 600,
      {
        status: plannedLiftEvent?.status ?? null,
        permitStatus: plannedLiftEvent?.permitStatus ?? null,
        permitNote: plannedLiftEvent?.permitNote ?? null,
        actualParticipants: plannedLiftEvent?.actualParticipants ?? null,
      }
    );

    tomas = await characters.findOne({ _id: tomas0!._id });
    const actionsBeforeClfEvent = tomas!.actions;
    const clfEvent = (await createCivicEvent(db, tomas!, clf!.slug, {
      kind: "protest",
      title: "Civil liberties assembly",
      description:
        "Residents assemble under the security-qualified charter to defend civil liberties and judicial review.",
      issueId: "ISS_LIBERTY",
      regionIds: ["FDV"],
      durationTurns: 2,
    })) as Record<string, any>;
    const clfEventDoc = await events.findOne({ _id: new ObjectId(String(clfEvent.eventId)) });
    tomas = await characters.findOne({ _id: tomas0!._id });
    check(
      "security-qualified rules grant a CLF protest permit once the organization is active",
      clfEvent.ok === true &&
        clfEvent.statusLabel === "active" &&
        clfEvent.permitStatus === "granted" &&
        clfEventDoc?.status === "active" &&
        clfEventDoc?.permitStatus === "granted" &&
        /security-qualified assembly rules/i.test(String(clfEventDoc?.permitNote ?? "")) &&
        tomas!.actions === actionsBeforeClfEvent - 2,
      {
        result: clfEvent,
        persistedStatus: clfEventDoc?.status ?? null,
        permitStatus: clfEventDoc?.permitStatus ?? null,
        permitNote: clfEventDoc?.permitNote ?? null,
        actionsBefore: actionsBeforeClfEvent,
        actionsAfter: tomas!.actions,
      }
    );

    await runOneTurn(85);

    const canAfter85 = await organizations.findOne({ _id: can!._id });
    const pubAfter85 = await organizations.findOne({ _id: pub!._id });
    const judicialAfter85 = await countryStates.findOne(
      { _id: "TER" },
      { projection: { terenaJudicial: 1 } }
    );
    const casesAfter85: any[] = judicialAfter85?.terenaJudicial?.cases ?? [];
    const canCasesAfter85 = casesAfter85.filter(
      (row) => row.challengedId === can!._id.toHexString()
    );
    const canTrigger85 = hashNumber(`85:${can!._id.toHexString()}:restriction`) % 6 === 0;
    const pubTrigger85 = hashNumber(`85:${pub!._id.toHexString()}:restriction`) % 6 === 0;
    check(
      "turn 85 matches the same restriction trigger but judicial relief prevents reimposition",
      canTrigger85 &&
        canAfter85?.status === "active" &&
        canAfter85?.restriction?.status === "lifted" &&
        canAfter85?.restriction?.liftedTurn === 84 &&
        canAfter85?.restriction?.imposedTurn === 83 &&
        canAfter85?.restriction?.caseId === canCaseId &&
        canAfter85?.restriction?.liftedByCaseId === canCaseId &&
        pubAfter85?.status === "active" &&
        pubAfter85?.restriction?.status === "lifted" &&
        pubAfter85?.restriction?.liftedTurn === 84 &&
        canCasesAfter85.length === 1 &&
        restrictionReliefActive(canAfter85?.restriction ?? null, 85) === true &&
        restrictionReliefActive(canAfter85?.restriction ?? null, 96) === false,
      {
        canTrigger85,
        pubTrigger85,
        canStatus: canAfter85?.status ?? null,
        canRestriction: canAfter85?.restriction ?? null,
        pubStatus: pubAfter85?.status ?? null,
        pubRestriction: pubAfter85?.restriction ?? null,
        canCasesAfter85: canCasesAfter85.map((row) => ({
          id: row.id,
          ground: row.ground,
          openedTurn: row.openedTurn,
          decision: row.decision,
        })),
      }
    );

    report.final = {
      turn: (await gameStateCollection(db).findOne({ _id: "current" }))?.currentTurn,
      phase1: {
        mode: phase1Context.civilRule.mode,
        pressMode: phase1Context.pressRule.mode,
        deniedPermitEventId: deniedEvent.eventId ?? null,
        suspendedOrganizations: [
          {
            name: can!.name,
            status: canAfter81?.status,
            restriction: canAfter81?.restriction ?? null,
          },
          {
            name: pub!.name,
            status: pubAfter81?.status,
            restriction: pubAfter81?.restriction ?? null,
          },
        ],
        editorialCounts81: {
          northmarch: editorialCount(northmarch!._id),
          valen: editorialCount(valen!._id),
          solenne: editorialCount(solenne!._id),
          publicBroadcast: editorialCount(publicBroadcast!._id),
        },
      },
      phase2: {
        mode: phase2Context.civilRule.mode,
        judicialReview: phase2Context.order.judicialReview,
        pressMode: phase2Context.pressRule.mode,
        caseId: canCaseId,
        decision: canCase?.decision ?? null,
        outcome: canCase?.outcome ?? null,
        liftedRestriction: canAfter85?.restriction ?? null,
        liftedEvent: plannedLiftEvent
          ? {
              status: plannedLiftEvent.status,
              permitStatus: plannedLiftEvent.permitStatus,
              permitNote: plannedLiftEvent.permitNote ?? null,
            }
          : null,
        clfPermit: clfEventDoc
          ? {
              eventId: clfEventDoc._id.toString(),
              status: clfEventDoc.status,
              permitStatus: clfEventDoc.permitStatus,
              permitNote: clfEventDoc.permitNote ?? null,
            }
          : null,
      },
    };
    report.finishedAt = new Date().toISOString();
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(
      JSON.stringify({
        report: reportPath,
        checks: checks.length,
        turns: (report.turns as Array<Record<string, unknown>>).map((row) => ({
          turn: row.turn,
          durationMs: row.durationMs,
          warnings: (row.warnings as unknown[]).length,
        })),
        final: report.final,
      })
    );
  } finally {
    if (stop) await stop();
  }
}

await main();
process.exit(0);
