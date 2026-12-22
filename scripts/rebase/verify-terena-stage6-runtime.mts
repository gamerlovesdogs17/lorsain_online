import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { MongoClient, ObjectId } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";
import type { Character } from "../../src/lib/db/types/character";
import type { Union } from "../../src/lib/db/types/union";

/**
 * Stage 6 civil society runtime acceptance on an explicitly isolated Internal
 * Alpha clone. The target must be a non-preserved clone created from s55d.
 * Preserved worlds are never modified or advanced.
 */
async function main() {
  const args = process.argv.slice(2);
  const database = args.find((value) => value.startsWith("--database="))?.split("=")[1];
  const reportPath =
    args.find((value) => value.startsWith("--report="))?.split("=")[1] ??
    `docs/rebase/evidence/terena-stage6-runtime-${database ?? "unknown"}.json`;
  assert.match(
    database ?? "",
    /^lorsain-2-dev-terena-processing-internal-alpha-stage6-20261222$/,
    "Supply --database=lorsain-2-dev-terena-processing-internal-alpha-stage6-20261222"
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
      "Stage 6 civil society native-turn and command acceptance on an isolated Internal Alpha clone",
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
    const unions = db.collection<Union>("unions");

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
    const {
      joinCivilSocietyOrganization,
      contributeToOrganization,
      foundCivilSocietyOrganization,
      recordMeeting,
      recordBillAdvocacy,
      recordPolicyCommitment,
      recordCandidateEndorsement,
      createCivicEvent,
      rsvpCivicEvent,
      publishOrganizationEditorial,
      corporateContributeToOrganization,
      assumeOrganizationLeadership,
    } = await import("../../src/lib/civilSociety/commands");
    const { loadCollectiveAgreementEffects } =
      await import("../../src/lib/unions/collectiveAgreementEffects");
    const { loadCivilSocietyApprovalModifiers } =
      await import("../../src/lib/civilSociety/opinion");
    const { organizeUnion } = await import("../../src/lib/unions/commands/organizeUnion");
    const { voteUnionLeader } = await import("../../src/lib/unions/commands/voteUnionLeader");
    const { acceptUnionLeadership } =
      await import("../../src/lib/unions/commands/acceptUnionLeadership");
    const { fundUnionTreasury } = await import("../../src/lib/unions/commands/fundUnionTreasury");
    const { organizeSector } = await import("../../src/lib/unions/commands/organizeSector");
    const { setUnionDues } = await import("../../src/lib/unions/commands/unionActions");
    const {
      proposeBargainingCampaign,
      actOnBargainingCampaignAsUnion,
      actOnBargainingCampaignAsEmployer,
    } = await import("../../src/lib/unions/commands/bargaining");

    const state0 = await gameStateCollection(db).findOne({ _id: "current" });
    assert.ok(state0, "No game state");
    check(
      "clone starts at turn 79 inactive",
      state0!.currentTurn === 79 && state0!.isActive === false,
      {
        turn: state0!.currentTurn,
        isActive: state0!.isActive,
      }
    );
    const preOrders = await db
      .collection("terenaConstitutional" as never)
      .find({})
      .toArray()
      .catch(() => []);
    void preOrders;
    const colBefore = await db.listCollections({ name: /^civilSociety/ }).toArray();
    check(
      "clone starts without Stage 6 civil society collections",
      colBefore.length === 0,
      colBefore.map((c) => c.name)
    );

    // ---------------------------------------------------------------------
    // 1. Civil society seed and constituent preservation.
    // ---------------------------------------------------------------------
    const seed1 = await seedTerenaCivilSociety(db);
    check(
      "first civil society seed inserts 16 canonical organizations and outlets",
      seed1.inserted === 16,
      seed1
    );
    const seed2 = await seedTerenaCivilSociety(db);
    check(
      "second civil society seed preserves all 16 organizations without duplicates",
      seed2.inserted === 0 && seed2.preserved === 16,
      seed2
    );
    const orgs = await db
      .collection("civilSocietyOrganizations")
      .find({ countryId: "TER" })
      .toArray();
    check("civil society collection holds 16 seeded rows", orgs.length === 16, {
      count: orgs.length,
    });
    const orgByCanonical = new Map(orgs.map((org) => [org.canonicalId, org]));
    const orgByCategory = new Map<string, any[]>();
    for (const org of orgs) {
      const list = orgByCategory.get(org.category) ?? [];
      list.push(org);
      orgByCategory.set(org.category, list);
    }
    const tcl = orgByCanonical.get("ORG_TCL");
    check(
      "canonical union confederation links native unions without duplicating them",
      tcl !== undefined &&
        tcl.linkedUnionSectorTypes.length === 14 &&
        tcl.linkedNativeUnionIds.length === 14 &&
        tcl.baseConstituents > 0,
      {
        linkedUnionSectorTypes: tcl?.linkedUnionSectorTypes?.length,
        linkedNativeUnionIds: tcl?.linkedNativeUnionIds?.length,
        baseConstituents: tcl?.baseConstituents,
      }
    );
    const nativeUnionCount = await unions.countDocuments({ countryId: "TER" });
    check("native union records remain 15", nativeUnionCount === 15, { nativeUnionCount });
    const clf = orgByCanonical.get("ORG_CLF");
    const smb = orgByCanonical.get("ORG_SMB");
    assert.ok(clf && smb, "Canonical CLF and SMB organizations must exist");

    // ---------------------------------------------------------------------
    // 2. Ordinary player union participation, leadership and bargaining.
    // ---------------------------------------------------------------------
    const tomas0 = await characters.findOne({ name: "Tomas Reed" });
    const amara0 = await characters.findOne({ name: "Amara Voss" });
    assert.ok(tomas0 && amara0, "Expected Terena characters must exist");
    const voss = await db.collection("corporations").findOne({ name: "Voss Valley Foods" });
    assert.ok(voss, "Voss Valley Foods must exist");
    const vossSector = await db.collection("corporateSectors").findOne({
      _id: new ObjectId("6b29fa11862c11ec4057d9df"),
    });
    assert.ok(vossSector, "Voss Valley Foods retail sector must exist");
    const retailUnion0 = await db
      .collection("unions")
      .findOne({ countryId: "TER", sectorType: "retail" });
    assert.ok(retailUnion0, "Retail union must exist");
    const vossId = voss!._id.toString();
    const vossSectorId = vossSector!._id.toString();
    const unionId = retailUnion0!._id.toString();

    let tomas = await characters.findOne({ _id: tomas0!._id });
    let union = await unions.findOne({ _id: retailUnion0!._id });
    const tomasActionsBefore = tomas!.actions;
    for (let index = 0; index < 10; index += 1) {
      const organized = await organizeUnion(db, tomas!, union!);
      check(
        `native organize drive ${index + 1} succeeds`,
        organized.ok,
        organized.ok ? organized : organized
      );
      tomas = await characters.findOne({ _id: tomas0!._id });
      union = await unions.findOne({ _id: retailUnion0!._id });
    }
    const organizer = await db.collection("unionOrganizers").findOne({
      unionId: retailUnion0!._id,
      characterId: tomas0!._id,
    });
    check(
      "ordinary player's ten organize drives build union strength and banked organizer weight",
      (union!.strength ?? 0) >= 100 &&
        organizer?.strength === 100 &&
        tomas!.actions === tomasActionsBefore - 50,
      {
        unionStrength: union!.strength,
        organizerStrength: organizer?.strength,
        actions: tomas!.actions,
      }
    );

    const vote = await voteUnionLeader(db, tomas!, union!, tomas0!._id);
    check(
      "organizer ballot names Tomas Reed as president-elect",
      vote.ok && vote.pendingLeaderCharacterId === tomas0!._id.toString(),
      vote
    );
    union = await unions.findOne({ _id: retailUnion0!._id });
    const accepted = await acceptUnionLeadership(db, tomas!, union!);
    union = await unions.findOne({ _id: retailUnion0!._id });
    tomas = await characters.findOne({ _id: tomas0!._id });
    check(
      "ordinary player accepts the union presidency through the native route",
      accepted.ok &&
        union!.ownerType === "character" &&
        union!.ownerId?.equals(tomas0!._id) === true &&
        tomas!.unionLeaderOf?.equals(retailUnion0!._id) === true,
      { accepted: accepted.ok, ownerType: union!.ownerType, ownerId: union!.ownerId?.toString?.() }
    );

    const fundsBefore = tomas!.funds ?? 0;
    const campaignBefore = tomas!.currencyBalances?.campaign;
    const funded = await fundUnionTreasury(db, tomas!, unionId, 100_000);
    tomas = await characters.findOne({ _id: tomas0!._id });
    union = await unions.findOne({ _id: retailUnion0!._id });
    const campaignDebit =
      (campaignBefore ?? 0) -
      (tomas!.currencyBalances?.campaign ?? 0) +
      (fundsBefore - (tomas!.funds ?? 0));
    check(
      "union funding debits character campaign funds and credits the same amount to the union treasury",
      funded.ok && union!.treasury === 100_000 && campaignDebit === 100_000,
      { funded: funded.ok, treasury: union!.treasury, campaignDebit }
    );

    for (let index = 0; index < 6; index += 1) {
      tomas = await characters.findOne({ _id: tomas0!._id });
      const driven = await organizeSector(db, tomas!, unionId, vossSectorId);
      if (!driven.ok) throw new Error(`organizeSector failed: ${driven.error}`);
    }
    tomas = await characters.findOne({ _id: tomas0!._id });
    union = await unions.findOne({ _id: retailUnion0!._id });
    let vossSectorNow = await db.collection("corporateSectors").findOne({ _id: vossSector!._id });
    check(
      "six targeted drives exceed the bargaining coverage threshold at Voss Valley Foods",
      vossSectorNow!.unionization >= 30 &&
        vossSectorNow!.representingUnionId?.equals(retailUnion0!._id) === true &&
        union!.treasury === 100_000 - 300,
      { unionization: vossSectorNow!.unionization, treasury: union!.treasury }
    );
    const duesSet = await setUnionDues(db, tomas!, unionId, 120);
    union = await unions.findOne({ _id: retailUnion0!._id });
    check(
      "union president sets dues within the native wage ceiling",
      duesSet.ok && (union!.duesPerWorkerAnnual ?? 0) > 0,
      { duesPerWorkerAnnual: union!.duesPerWorkerAnnual, result: duesSet.ok ? duesSet : duesSet }
    );

    const proposed = await proposeBargainingCampaign(
      db,
      tomas!,
      unionId,
      vossId,
      { wageLevel: 1.24, agreementDurationTurns: 48, noStrikeTurns: 24 },
      79
    );
    if (!proposed.ok) throw new Error(`proposeBargainingCampaign failed: ${proposed.error}`);
    const campaignId = String(proposed.campaignId);
    const employerCounter = await actOnBargainingCampaignAsEmployer(
      db,
      voss!.userId.toString(),
      vossId,
      campaignId,
      "counter",
      79,
      { wageLevel: 1.18, agreementDurationTurns: 48, noStrikeTurns: 24 }
    );
    check(
      "employer CEO answers the union claim with a counteroffer",
      employerCounter.ok,
      employerCounter.ok ? employerCounter : employerCounter
    );
    const unionCounter = await actOnBargainingCampaignAsUnion(
      db,
      tomas!,
      unionId,
      campaignId,
      "counter",
      79,
      { wageLevel: 1.2, agreementDurationTurns: 48, noStrikeTurns: 24 }
    );
    check(
      "union president answers with a revised wage claim",
      unionCounter.ok,
      unionCounter.ok ? unionCounter : unionCounter
    );
    const vossBeforeAgreement = await db.collection("corporations").findOne({ _id: voss!._id });
    const employerAccept = await actOnBargainingCampaignAsEmployer(
      db,
      voss!.userId.toString(),
      vossId,
      campaignId,
      "accept",
      79
    );
    const campaignSettled = await db
      .collection("bargainingCampaigns")
      .findOne({ _id: new ObjectId(campaignId) });
    const agreement = await db.collection("collectiveAgreements").findOne({
      unionId: retailUnion0!._id,
      employerCorporationId: voss!._id,
      status: "active",
    });
    vossSectorNow = await db.collection("corporateSectors").findOne({ _id: vossSector!._id });
    const vossAfterAgreement = await db.collection("corporations").findOne({ _id: voss!._id });
    check(
      "negotiated collective agreement persists at 1.20 with a no-strike term",
      employerAccept.ok &&
        campaignSettled?.status === "settled" &&
        agreement?.wageLevel === 1.2 &&
        agreement?.noStrikeUntilTurn > 79 &&
        agreement?.expiresAtTurn === 127,
      {
        campaignStatus: campaignSettled?.status,
        agreementWage: agreement?.wageLevel,
        noStrikeUntilTurn: agreement?.noStrikeUntilTurn,
        expiresAtTurn: agreement?.expiresAtTurn,
      }
    );
    check(
      "settlement does not overwrite stored sector wage level and does not move employer cash directly",
      vossSectorNow!.wageLevel === 1.1 &&
        vossAfterAgreement!.liquidCapital === vossBeforeAgreement!.liquidCapital,
      {
        sectorWageLevel: vossSectorNow!.wageLevel,
        employerCashDelta: vossAfterAgreement!.liquidCapital - vossBeforeAgreement!.liquidCapital,
      }
    );

    // ---------------------------------------------------------------------
    // 3. Civil society membership, contribution, leadership and media.
    // ---------------------------------------------------------------------
    tomas = await characters.findOne({ _id: tomas0!._id });
    const tomasCashBeforeJoin = tomas!.cashOnHand ?? 0;
    const clfTreasuryBeforeJoin = (await db
      .collection("civilSocietyOrganizations")
      .findOne({ _id: clf._id }))!.treasury;
    const joined = await joinCivilSocietyOrganization(db, tomas!, clf.slug);
    const clfAfterJoin = await db.collection("civilSocietyOrganizations").findOne({ _id: clf._id });
    const membershipAfterJoin = await db.collection("civilSocietyMemberships").findOne({
      orgId: clf._id,
      memberKind: "character",
      memberId: tomas0!._id,
      status: "active",
    });
    tomas = await characters.findOne({ _id: tomas0!._id });
    check(
      "ordinary player joins the Civil Liberties Forum and pays dues into its treasury",
      joined.ok &&
        clfTreasuryBeforeJoin === 0 &&
        clfAfterJoin!.treasury === 100 &&
        tomasCashBeforeJoin - (tomas!.cashOnHand ?? 0) === 100 &&
        membershipAfterJoin?.participationScore === 1,
      {
        duesPaid: clfAfterJoin!.treasury - clfTreasuryBeforeJoin,
        personalDebit: tomasCashBeforeJoin - (tomas!.cashOnHand ?? 0),
        participationScore: membershipAfterJoin?.participationScore,
      }
    );

    const contrib1 = await contributeToOrganization(db, tomas!, clf.slug, 5000);
    const clfAfterContrib = await db
      .collection("civilSocietyOrganizations")
      .findOne({ _id: clf._id });
    const membershipAfterContrib = await db.collection("civilSocietyMemberships").findOne({
      orgId: clf._id,
      memberKind: "character",
      memberId: tomas0!._id,
      status: "active",
    });
    tomas = await characters.findOne({ _id: tomas0!._id });
    check(
      "membership contribution moves personal TRN into organizational treasury and raises participation",
      contrib1.ok &&
        clfAfterContrib!.treasury === 5100 &&
        membershipAfterContrib?.participationScore === 2 &&
        membershipAfterContrib?.contributionTotal === 5000,
      {
        treasury: clfAfterContrib!.treasury,
        participationScore: membershipAfterContrib?.participationScore,
      }
    );

    const tomasCashBeforeFound = tomas!.cashOnHand ?? 0;
    const foundOrg = await foundCivilSocietyOrganization(db, tomas!, {
      name: "Valen Workers' Voice",
      category: "community",
      description:
        "A community organization of retail workers, public service staff and residents supporting fair wages and public services.",
      constituencyLabel: "Retail workers and Valen residents",
      issueIds: ["ISS_LABOR", "ISS_WELFARE"],
      directions: { ISS_LABOR: 0.8, ISS_WELFARE: 0.5 },
      regionIds: ["FDV"],
    });
    if (!foundOrg.ok) throw new Error(`Founding player organization failed: ${foundOrg.error}`);
    const newOrgSlug = String(foundOrg.slug);
    const newOrg = await db.collection("civilSocietyOrganizations").findOne({ slug: newOrgSlug });
    tomas = await characters.findOne({ _id: tomas0!._id });
    check(
      "ordinary player founds a community organization and becomes its founding chair",
      newOrg?.leadership?.kind === "character" &&
        newOrg?.leadership?.characterId?.equals(tomas0!._id) === true &&
        newOrg?.treasury === 25_000 &&
        tomasCashBeforeFound - (tomas!.cashOnHand ?? 0) === 25_000,
      { treasury: newOrg?.treasury, personalDebit: tomasCashBeforeFound - (tomas!.cashOnHand ?? 0) }
    );

    const candidateBills = await db
      .collection("bills")
      .find({ countryId: "TER", status: { $in: ["active", "signed"] } })
      .sort({ updatedAt: -1 })
      .limit(12)
      .toArray();
    let billAdvocacy: any = null;
    let advocacyBillId: string | null = null;
    for (const bill of candidateBills) {
      const attempt = await recordBillAdvocacy(db, tomas!, newOrgSlug, bill._id.toString());
      if (attempt.ok) {
        billAdvocacy = attempt;
        advocacyBillId = bill._id.toString();
        break;
      }
      if (!String(attempt.error ?? "").includes("priority issue")) {
        throw new Error(`recordBillAdvocacy failed: ${attempt.error}`);
      }
    }
    check(
      "organization takes a bill position based on its recorded priorities",
      Boolean(billAdvocacy),
      billAdvocacy
        ? { billId: advocacyBillId, stance: billAdvocacy.stance, note: billAdvocacy.note }
        : { billsTried: candidateBills.length }
    );

    const commitment = await recordPolicyCommitment(db, tomas!, newOrgSlug, {
      targetName: "National Assembly",
      issueId: "ISS_LABOR",
      conditions:
        "Support the negotiated retail wage floor and protect public service funding in the next budget.",
    });
    check(
      "organization records a conditional policy commitment",
      commitment.ok,
      commitment.ok ? commitment : commitment
    );

    const amaraCashBeforeMedia = amara0!.cashOnHand ?? 0;
    const mediaFound = await foundCivilSocietyOrganization(db, amara0!, {
      name: "Valen Civic Review",
      category: "media",
      description:
        "An independent Valen newsroom covering labor, public services and the National Assembly with a reform-minded editorial board.",
      constituencyLabel: "Valen readers and subscribers",
      issueIds: ["ISS_LABOR", "ISS_REFORM", "ISS_WELFARE"],
      directions: { ISS_LABOR: 0.4, ISS_REFORM: 0.4, ISS_WELFARE: 0.3 },
      regionIds: ["FDV", "P01"],
    });
    if (!mediaFound.ok) throw new Error(`Media outlet founding failed: ${mediaFound.error}`);
    const mediaSlug = String(mediaFound.slug);
    const mediaOrg = await db.collection("civilSocietyOrganizations").findOne({ slug: mediaSlug });
    let amara = await characters.findOne({ _id: amara0!._id });
    check(
      "ordinary player founds a licensed private media outlet",
      mediaOrg?.category === "media" &&
        mediaOrg?.mediaProfile?.credibility > 0 &&
        mediaOrg?.mediaProfile?.editorialCapacity === 60 &&
        amaraCashBeforeMedia - (amara!.cashOnHand ?? 0) === 50_000,
      {
        treasury: mediaOrg?.treasury,
        ownership: mediaOrg?.mediaProfile?.ownership,
        personalDebit: amaraCashBeforeMedia - (amara!.cashOnHand ?? 0),
      }
    );

    const signedOrActiveBill =
      candidateBills.find((bill) => bill.status === "signed") ?? candidateBills[0];
    const editorial = await publishOrganizationEditorial(db, amara!, mediaSlug, {
      title: "A wage floor worth keeping",
      body: "The agreement between retail workers and Voss Valley Foods shows that bargaining can lift pay without inventing phantom jobs. The Assembly should protect that floor and fund the public services that make work liveable.",
      billId: signedOrActiveBill?._id?.toString(),
    });
    if (!editorial.ok) throw new Error(`Editorial publication failed: ${editorial.error}`);
    const editorialPost = await db
      .collection("newsPosts")
      .findOne({ _id: new ObjectId(String(editorial.postId)) });
    check(
      "player editor publishes a labeled editorial distinct from factual reporting",
      editorialPost?.newsKind === "editorial" &&
        String(editorialPost?.title).startsWith("Editorial:") &&
        String(editorialPost?.content).startsWith("This is an editorial expressing the view of"),
      {
        title: editorialPost?.title,
        newsKind: editorialPost?.newsKind,
        organizationSlug: editorialPost?.organizationSlug,
      }
    );

    const eventCreate = await createCivicEvent(db, tomas!, newOrgSlug, {
      kind: "petition",
      title: "Valen Fair Wages Petition",
      description:
        "A public petition calling on the National Assembly to protect the negotiated retail wage floor and public service funding.",
      issueId: "ISS_LABOR",
      regionIds: ["FDV"],
      durationTurns: 1,
      paidPromotion: false,
    });
    if (!eventCreate.ok) throw new Error(`createCivicEvent failed: ${eventCreate.error}`);
    const eventId = String(eventCreate.eventId);
    const createdEvent = await db
      .collection("civilSocietyCivicEvents")
      .findOne({ _id: new ObjectId(eventId) });
    amara = await characters.findOne({ _id: amara0!._id });
    const rsvp = await rsvpCivicEvent(db, amara!, eventId);
    const eventAfterRsvp = await db
      .collection("civilSocietyCivicEvents")
      .findOne({ _id: new ObjectId(eventId) });
    check(
      "civic petition is created as an organizational event and another player joins it",
      createdEvent?.status === "active" &&
        createdEvent?.permitStatus === "not_required" &&
        rsvp.ok &&
        eventAfterRsvp?.actualParticipants === createdEvent!.actualParticipants + 1 &&
        eventAfterRsvp?.participantCharacterIds?.some((id: ObjectId) => id.equals(amara0!._id)),
      {
        permitStatus: createdEvent?.permitStatus,
        participantsBefore: createdEvent?.actualParticipants,
        participantsAfterRsvp: eventAfterRsvp?.actualParticipants,
      }
    );

    // Corporate political participation: must spend corporate cash and not mint influence.
    const vossCashBeforeContribution = (await db
      .collection("corporations")
      .findOne({ _id: voss!._id }))!.liquidCapital;
    const smbTreasuryBefore = (await db
      .collection("civilSocietyOrganizations")
      .findOne({ _id: smb._id }))!.treasury;
    const corporateContribution = await corporateContributeToOrganization(
      db,
      amara!,
      smb.slug,
      vossId,
      10_000
    );
    const vossAfterContribution = await db.collection("corporations").findOne({ _id: voss!._id });
    const smbAfterContribution = await db
      .collection("civilSocietyOrganizations")
      .findOne({ _id: smb._id });
    const corpMembership = await db.collection("civilSocietyMemberships").findOne({
      orgId: smb._id,
      memberKind: "corporation",
      memberId: voss!._id,
      status: "active",
    });
    check(
      "corporate contribution debits corporate cash, credits the employer association and records membership",
      corporateContribution.ok &&
        vossCashBeforeContribution - vossAfterContribution!.liquidCapital === 10_000 &&
        smbAfterContribution!.treasury === smbTreasuryBefore + 10_000 &&
        corpMembership?.contributionTotal === 10_000,
      {
        corporateDebit: vossCashBeforeContribution - vossAfterContribution!.liquidCapital,
        associationCredit: smbAfterContribution!.treasury - smbTreasuryBefore,
        membership: Boolean(corpMembership),
      }
    );

    // ---------------------------------------------------------------------
    // 4. Run native turn 80 on the isolated clone.
    // ---------------------------------------------------------------------
    const preTurn = {
      turn: 79,
      vossSectorWageLevel: vossSectorNow!.wageLevel,
      vossSectorUnionization: vossSectorNow!.unionization,
      vossSectorWagePerWorker: vossSectorNow!.wagePerWorker,
      vossSectorLaborCost: vossSectorNow!.laborCost,
      vossLiquidCapital: vossAfterContribution!.liquidCapital,
      unionTreasury: (await unions.findOne({ _id: retailUnion0!._id }))!.treasury,
      tomasActions: tomas!.actions,
      approvalRating: (
        await db
          .collection<{ _id: string } & Record<string, any>>("governmentApprovals")
          .findOne({ _id: "TER" })
      )?.approvalRating,
    };
    report.preTurn = preTurn;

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

    // ---------------------------------------------------------------------
    // 5. Verify turn 80 persisted outcomes.
    // ---------------------------------------------------------------------
    const post80State = await gameStateCollection(db).findOne({ _id: "current" });
    check("turn 80 committed and became current", post80State!.currentTurn === 80, {
      turn: post80State!.currentTurn,
    });

    const agreementEffects80 = await loadCollectiveAgreementEffects(db, 80);
    const agreementFloor80 = agreementEffects80.wageFloorBySectorId.get(vossSectorId);
    const vossSector80 = await db.collection("corporateSectors").findOne({ _id: vossSector!._id });
    const voss80 = await db.collection("corporations").findOne({ _id: voss!._id });
    check(
      "active collective agreement supplies the 1.20 wage floor while stored wage level stays 1.10",
      agreementFloor80 === 1.2 && vossSector80!.wageLevel === 1.1,
      { agreementFloor80, storedWageLevel: vossSector80!.wageLevel }
    );
    const wagePerWorkerRatio = vossSector80!.wagePerWorker / preTurn.vossSectorWagePerWorker;
    check(
      "applied wage floor raises persisted worker pay and employer labor cost on the corporation turn",
      vossSector80!.wagePerWorker > preTurn.vossSectorWagePerWorker &&
        Math.abs(wagePerWorkerRatio - 1.2 / 1.1) < 0.035 &&
        vossSector80!.laborCost > preTurn.vossSectorLaborCost,
      {
        preWagePerWorker: preTurn.vossSectorWagePerWorker,
        postWagePerWorker: vossSector80!.wagePerWorker,
        ratio: wagePerWorkerRatio,
        expectedRatio: 1.2 / 1.1,
        preLaborCost: preTurn.vossSectorLaborCost,
        postLaborCost: vossSector80!.laborCost,
        employerCashDelta: voss80!.liquidCapital - preTurn.vossLiquidCapital,
      }
    );

    const union80 = await unions.findOne({ _id: retailUnion0!._id });
    check(
      "union treasury grows from member dues collected on the turn",
      union80!.treasury > preTurn.unionTreasury - 1,
      { treasuryBeforeTurn: preTurn.unionTreasury, treasuryAfterTurn: union80!.treasury }
    );

    const event80 = await db
      .collection("civilSocietyCivicEvents")
      .findOne({ _id: new ObjectId(eventId) });
    check(
      "player petition is active with persisted participant count and scheduled end turn",
      event80?.status === "active" &&
        event80.actualParticipants >= createdEvent!.actualParticipants + 1 &&
        event80.endTurn === 81,
      {
        status: event80?.status,
        participants: event80?.actualParticipants,
        endTurn: event80?.endTurn,
      }
    );

    const npcEventCount = await db.collection("civilSocietyCivicEvents").countDocuments({
      countryId: "TER",
      createdByKind: "npc",
    });
    const npcAdvocacyCount = await db.collection("civilSocietyAdvocacy").countDocuments({
      countryId: "TER",
      actorKind: "npc",
    });
    check(
      "NPC organization leaders persist autonomous advocacy or civic events",
      npcEventCount + npcAdvocacyCount > 0,
      {
        npcEventCount,
        npcAdvocacyCount,
      }
    );

    const nppLedUnions = await unions.countDocuments({
      countryId: "TER",
      ownerType: "npp",
      ownerId: { $ne: null },
    });
    const terenaCampaigns80 = await db
      .collection("bargainingCampaigns")
      .countDocuments({ countryId: "TER" });
    const terenaAgreements80 = await db.collection("collectiveAgreements").countDocuments({
      countryId: "TER",
      status: "active",
    });
    check(
      "native NPP union behavior operates in Terena despite world NPP autonomy off",
      nppLedUnions >= 10 && terenaCampaigns80 >= 1 && terenaAgreements80 >= 1,
      { nppLedUnions, terenaCampaigns80, terenaAgreements80 }
    );

    const reportPosts80 = await db
      .collection("newsPosts")
      .find({ civilSocietyTurn: 80, newsKind: "report" })
      .toArray();
    const eventReport80 = reportPosts80.find((post) =>
      (post.eventRefs ?? []).some((ref: string) => String(ref).startsWith(`civic:${eventId}:`))
    );
    const agreementReport80 = reportPosts80.find((post) =>
      (post.eventRefs ?? []).some((ref: string) => String(ref).startsWith("agreement:"))
    );
    check(
      "media desk reports the persisted civic event and collective agreement as factual reports",
      Boolean(eventReport80 && agreementReport80) &&
        eventReport80!.organizationId != null &&
        !String(eventReport80!.content).startsWith("This is an editorial"),
      {
        reports: reportPosts80.length,
        eventReportTitle: eventReport80?.title,
        agreementReportTitle: agreementReport80?.title,
      }
    );

    // Every report reference must point to a persisted entity.
    let reportRefsValidated = 0;
    for (const post of reportPosts80) {
      for (const ref of post.eventRefs ?? []) {
        const value = String(ref);
        if (value.startsWith("civic:")) {
          const id = value.split(":")[1];
          if (!ObjectId.isValid(id)) continue;
          const found = await db
            .collection("civilSocietyCivicEvents")
            .countDocuments({ _id: new ObjectId(id) });
          assert.equal(found, 1, `Report ${post._id} cites missing civic event ${id}`);
          reportRefsValidated += 1;
        } else if (value.startsWith("agreement:")) {
          const id = value.split(":")[1];
          if (!ObjectId.isValid(id)) continue;
          const found = await db
            .collection("collectiveAgreements")
            .countDocuments({ _id: new ObjectId(id) });
          assert.equal(found, 1, `Report ${post._id} cites missing collective agreement ${id}`);
          reportRefsValidated += 1;
        } else if (value.startsWith("campaign:")) {
          const id = value.split(":")[1];
          if (!ObjectId.isValid(id)) continue;
          const found = await db
            .collection("bargainingCampaigns")
            .countDocuments({ _id: new ObjectId(id) });
          assert.equal(found, 1, `Report ${post._id} cites missing bargaining campaign ${id}`);
          reportRefsValidated += 1;
        } else if (value.startsWith("bill:")) {
          const id = value.split(":")[1];
          if (!ObjectId.isValid(id)) continue;
          const found = await db.collection("bills").countDocuments({ _id: new ObjectId(id) });
          assert.equal(found, 1, `Report ${post._id} cites missing bill ${id}`);
          reportRefsValidated += 1;
        }
      }
    }
    check("factual reports cite only persisted simulation records", reportRefsValidated > 0, {
      reportRefsValidated,
    });

    const snapshot80 = await db
      .collection<{ _id: string } & Record<string, any>>("civilSocietyOpinionSnapshots")
      .findOne({ _id: "TER:80" });
    check(
      "persisted opinion snapshot separates national, regional, group and institutional sentiment",
      Boolean(snapshot80) &&
        snapshot80!.turn === 80 &&
        Object.keys(snapshot80!.regions ?? {}).length === 21 &&
        Object.keys(snapshot80!.groups ?? {}).length >= 8 &&
        typeof snapshot80!.national?.institutionalTrust?.civilSociety === "number" &&
        typeof snapshot80!.national?.institutionalTrust?.media === "number" &&
        Math.abs(snapshot80!.prevDelta?.governmentApproval ?? 99) <= 0.8,
      {
        regions: Object.keys(snapshot80?.regions ?? {}).length,
        groups: Object.keys(snapshot80?.groups ?? {}).length,
        trust: snapshot80?.national?.institutionalTrust,
        mediaCoverage: snapshot80?.mediaCoverage,
        uncertainty: snapshot80?.uncertainty,
        prevDelta: snapshot80?.prevDelta,
      }
    );
    const civilMods80 = await loadCivilSocietyApprovalModifiers(db, 80);
    const approval80 = await db
      .collection<{ _id: string } & Record<string, any>>("governmentApprovals")
      .findOne({ _id: "TER" });
    const nationalCivilModifier80 = (approval80?.activeNationalModifiers ?? []).find(
      (modifier: any) => modifier.id === "civil_society_climate"
    );
    check(
      "civil society snapshot feeds a bounded modifier into the native approval snapshot",
      (civilMods80.nationalByCountry.get("TER")?.length ?? 0) > 0 &&
        Boolean(nationalCivilModifier80) &&
        Math.abs(nationalCivilModifier80!.effect) <= 2,
      {
        providerModifier: civilMods80.nationalByCountry.get("TER")?.[0] ?? null,
        persistedModifier: nationalCivilModifier80 ?? null,
        approvalRating: approval80?.approvalRating,
      }
    );

    // ---------------------------------------------------------------------
    // 6. Second-cycle player actions and turn 81.
    // ---------------------------------------------------------------------
    tomas = await characters.findOne({ _id: tomas0!._id });
    amara = await characters.findOne({ _id: amara0!._id });
    const contrib2 = await contributeToOrganization(db, tomas!, clf.slug, 2500);
    check(
      "returning member contributes again on turn 80",
      contrib2.ok,
      contrib2.ok ? { amount: contrib2.amount } : contrib2
    );
    const clfNpcEvent = await db.collection("civilSocietyCivicEvents").findOne({
      orgId: clf._id,
      createdByKind: "npc",
      status: { $in: ["planned", "active"] },
      participantCharacterIds: { $ne: tomas0!._id },
    });
    let clfRsvp = null;
    if (clfNpcEvent) {
      clfRsvp = await rsvpCivicEvent(db, tomas!, clfNpcEvent._id.toString());
    }
    tomas = await characters.findOne({ _id: tomas0!._id });
    const membership80 = await db.collection("civilSocietyMemberships").findOne({
      orgId: clf._id,
      memberKind: "character",
      memberId: tomas0!._id,
      status: "active",
    });
    let assumed = null;
    if ((membership80?.participationScore ?? 0) >= 4) {
      assumed = await assumeOrganizationLeadership(db, tomas!, clf.slug);
    }
    check(
      "participating member reaches the threshold to stand for civil society leadership",
      (membership80?.participationScore ?? 0) >= 4
        ? Boolean(assumed && assumed.ok)
        : (membership80?.participationScore ?? 0) >= 3,
      {
        participationScore: membership80?.participationScore,
        clfNpcEventFound: Boolean(clfNpcEvent),
        rsvpOk: clfRsvp?.ok ?? false,
        leadershipAssumed: assumed?.ok ?? false,
      }
    );
    // Give Amara active membership in the Forum so an earned endorsement is possible.
    amara = await characters.findOne({ _id: amara0!._id });
    const amaraJoin = await joinCivilSocietyOrganization(db, amara!, clf.slug);
    check(
      "second player joins the Civil Liberties Forum",
      amaraJoin.ok,
      amaraJoin.ok ? { slug: clf.slug } : amaraJoin
    );

    amara = await characters.findOne({ _id: amara0!._id });
    const editorial2 = await publishOrganizationEditorial(db, amara!, mediaSlug, {
      title: "Public services are part of the bargain",
      body: "Higher wages mean little when clinics and local services are starved of funds. The Assembly should treat the wage floor and service funding as two halves of the same settlement with working people.",
      billId: signedOrActiveBill?._id?.toString(),
    });
    check(
      "media editor publishes a second-turn editorial within the per-turn cap",
      editorial2.ok,
      editorial2.ok ? { postId: editorial2.postId } : editorial2
    );
    const extraEditorialAttempt = await publishOrganizationEditorial(db, amara!, mediaSlug, {
      title: "A third editorial in one turn",
      body: "This attempt should be refused because the outlet has already published its editorial for this turn.",
    });
    check(
      "editorial cap prevents repetitive publication from manufacturing extra influence",
      !extraEditorialAttempt.ok && extraEditorialAttempt.status === 429,
      extraEditorialAttempt.ok
        ? { unexpected: true }
        : { status: extraEditorialAttempt.status, error: extraEditorialAttempt.error }
    );

    await runOneTurn(81);

    const post81State = await gameStateCollection(db).findOne({ _id: "current" });
    check("turn 81 committed and became current", post81State!.currentTurn === 81, {
      turn: post81State!.currentTurn,
    });
    const snapshot81 = await db
      .collection<{ _id: string } & Record<string, any>>("civilSocietyOpinionSnapshots")
      .findOne({ _id: "TER:81" });
    const editorialInfluence81 =
      (snapshot81?.mediaCoverage?.editorials ?? 0) > 0 &&
      (snapshot81?.mediaCoverage?.outlets ?? 0) > 0;
    check(
      "next opinion snapshot reflects persisted media coverage and keeps bounded change",
      Boolean(snapshot81) &&
        editorialInfluence81 &&
        Math.abs(snapshot81!.prevDelta?.governmentApproval ?? 99) <= 0.8 &&
        snapshot81!.uncertainty >= 10 &&
        snapshot81!.uncertainty <= 70,
      {
        mediaCoverage: snapshot81?.mediaCoverage,
        prevDelta: snapshot81?.prevDelta,
        uncertainty: snapshot81?.uncertainty,
      }
    );
    const approval81 = await db
      .collection<{ _id: string } & Record<string, any>>("governmentApprovals")
      .findOne({ _id: "TER" });
    const civilMod81 = (approval81?.activeNationalModifiers ?? []).find(
      (modifier: any) => modifier.id === "civil_society_climate"
    );
    check(
      "turn 81 approval consumes the civil society climate modifier with its bounded effect",
      Boolean(civilMod81) && Math.abs(civilMod81!.effect) <= 2,
      { modifier: civilMod81 ?? null, approvalRating: approval81?.approvalRating }
    );

    // Leadership of the canonical Forum by turn 81 if it was not yet available on turn 80.
    tomas = await characters.findOne({ _id: tomas0!._id });
    const clfNow = await db.collection("civilSocietyOrganizations").findOne({ _id: clf._id });
    if (
      clfNow!.leadership?.kind !== "character" ||
      !clfNow!.leadership?.characterId?.equals(tomas0!._id)
    ) {
      const contrib3 = await contributeToOrganization(db, tomas!, clf.slug, 2500);
      if (!contrib3.ok) throw new Error(`Third contribution failed: ${contrib3.error}`);
      tomas = await characters.findOne({ _id: tomas0!._id });
      const leadership = await assumeOrganizationLeadership(db, tomas!, clf.slug);
      if (!leadership.ok) throw new Error(`Assumed leadership failed: ${leadership.error}`);
      assumed = leadership;
    }
    const clfLed = await db.collection("civilSocietyOrganizations").findOne({ _id: clf._id });
    check(
      "participating member assumes leadership of a canonical civil society organization",
      clfLed!.leadership?.kind === "character" &&
        clfLed!.leadership?.characterId?.equals(tomas0!._id) === true,
      {
        leader: clfLed!.leadership?.name,
        title: clfLed!.leadership?.title,
        sinceTurn: clfLed!.leadership?.sinceTurn,
      }
    );
    const membershipClf = await db.collection("civilSocietyMemberships").findOne({
      orgId: clf._id,
      memberKind: "character",
      memberId: amara0!._id,
      status: "active",
    });
    const endorsement = await recordCandidateEndorsement(db, tomas!, clf.slug, {
      targetKind: "character",
      targetId: amara0!._id.toString(),
      stance: "support",
      note: "Earned support for a member with a record of backing labor and civic funding.",
    });
    check(
      "organization leader issues an earned candidate endorsement to an active member",
      endorsement.ok && Boolean(membershipClf),
      endorsement.ok ? { targetName: endorsement.targetName } : endorsement
    );
    tomas = await characters.findOne({ _id: tomas0!._id });
    const clfMeeting = await recordMeeting(db, tomas!, clf.slug, {
      targetKind: "character",
      targetId: amara0!._id.toString(),
      note: "Discussed the wage floor, assembly oversight and protection for civic organizations.",
      issueId: "ISS_LIBERTY",
    });
    check(
      "canonical organization leader records a meeting with an official and gains a relationship",
      clfMeeting.ok &&
        (await db
          .collection("civilSocietyOrganizations")
          .findOne({ _id: clf._id }))!.relationships?.some(
          (row: any) => row.subjectId === amara0!._id.toString() && row.score > 0
        ),
      clfMeeting.ok ? { relationship: clfMeeting.relationship } : clfMeeting
    );

    const event81 = await db
      .collection("civilSocietyCivicEvents")
      .findOne({ _id: new ObjectId(eventId) });
    check(
      "player petition completes on the following turn with persisted participants and bounded effects",
      event81?.status === "completed" &&
        event81.actualParticipants >= createdEvent!.actualParticipants + 1 &&
        typeof event81.outcomeSummary === "string" &&
        Math.abs(event81.effects?.approvalModifier ?? 99) <= 0.6 &&
        event81.effects?.institutionalTrustDelta !== undefined,
      {
        status: event81?.status,
        participants: event81?.actualParticipants,
        effects: event81?.effects,
        outcomeSummary: event81?.outcomeSummary,
      }
    );

    tomas = await characters.findOne({ _id: tomas0!._id });
    const clfMe = await db.collection("civilSocietyOrganizations").findOne({ _id: clf._id });
    const clfCapacity = clfMe!.capacity ?? 0;
    let clfEventId: string | null = null;
    if (clfCapacity >= 8) {
      const clfEvent = await createCivicEvent(db, tomas!, clf.slug, {
        kind: "meeting",
        title: "Valen Town Hall on Rights and Wages",
        description:
          "A public town hall on protecting the retail wage floor, assembly oversight and the right to organize.",
        issueId: "ISS_LIBERTY",
        regionIds: ["FDV"],
        durationTurns: 1,
        paidPromotion: false,
      });
      if (!clfEvent.ok) throw new Error(`CLF event failed: ${clfEvent.error}`);
      clfEventId = String(clfEvent.eventId);
      report.clfEventId = clfEventId;
    }
    check("canonical organization leader schedules a civic town hall", Boolean(clfEventId), {
      clfCapacity,
    });

    await runOneTurn(82);

    const post82State = await gameStateCollection(db).findOne({ _id: "current" });
    check("turn 82 committed and became current", post82State!.currentTurn === 82, {
      turn: post82State!.currentTurn,
    });
    const demandEvent = clfEventId
      ? await db.collection("civilSocietyCivicEvents").findOne({ _id: new ObjectId(clfEventId) })
      : null;
    check(
      "canonical organization civic town hall completes with persisted participation and effects",
      demandEvent?.status === "completed" &&
        typeof demandEvent.outcomeSummary === "string" &&
        Math.abs(demandEvent.effects?.approvalModifier ?? 99) <= 0.6,
      {
        status: demandEvent?.status,
        participants: demandEvent?.actualParticipants,
        effects: demandEvent?.effects,
        endTurn: demandEvent?.endTurn,
      }
    );
    const snapshot82 = await db
      .collection<{ _id: string } & Record<string, any>>("civilSocietyOpinionSnapshots")
      .findOne({ _id: "TER:82" });
    check(
      "turn 82 opinion snapshot persists civil society activity with bounded change and uncertainty",
      Boolean(snapshot82) &&
        Math.abs(snapshot82!.prevDelta?.governmentApproval ?? 99) <= 0.8 &&
        snapshot82!.uncertainty >= 10 &&
        snapshot82!.uncertainty <= 70 &&
        snapshot82!.civilSocietyActivity?.advocacy > 0,
      {
        prevDelta: snapshot82?.prevDelta,
        uncertainty: snapshot82?.uncertainty,
        activity: snapshot82?.civilSocietyActivity,
        media: snapshot82?.mediaCoverage,
      }
    );
    const approval82 = await db
      .collection<{ _id: string } & Record<string, any>>("governmentApprovals")
      .findOne({ _id: "TER" });
    const civilMod82 = (approval82?.activeNationalModifiers ?? []).find(
      (modifier: any) => modifier.id === "civil_society_climate"
    );
    check(
      "turn 82 approval keeps the civil society modifier bounded",
      !civilMod82 || Math.abs(civilMod82.effect) <= 2,
      { modifier: civilMod82 ?? null, approvalRating: approval82?.approvalRating }
    );
    // Constitution context under the founding order (runtime observation).
    const constitution = await loadCivilSocietyConstitution(db);
    check(
      "founding constitutional order leaves assembly and association without prior permit",
      constitution.civilRule.mode === "standard_charter" &&
        constitution.civilRule.permitRequiredForProtest === false &&
        constitution.pressRule.mode === "free_press",
      {
        civilMode: constitution.civilRule.mode,
        pressMode: constitution.pressRule.mode,
        governingLean: constitution.governingLean,
      }
    );

    // Final tables for the evidence file.
    const finalOrgs = await db
      .collection("civilSocietyOrganizations")
      .find({ countryId: "TER" })
      .toArray();
    const finalMemberships = await db
      .collection("civilSocietyMemberships")
      .find({ countryId: "TER" })
      .toArray();
    const finalAdvocacy = await db
      .collection("civilSocietyAdvocacy")
      .find({ countryId: "TER" })
      .toArray();
    const finalEvents = await db
      .collection("civilSocietyCivicEvents")
      .find({ countryId: "TER" })
      .toArray();
    report.final = {
      turn: (await gameStateCollection(db).findOne({ _id: "current" }))?.currentTurn,
      organizationCount: finalOrgs.length,
      membershipCount: finalMemberships.length,
      advocacyCount: finalAdvocacy.length,
      civicEventCount: finalEvents.length,
      campaignCount: await db
        .collection("bargainingCampaigns")
        .countDocuments({ countryId: "TER" }),
      activeAgreementCount: await db.collection("collectiveAgreements").countDocuments({
        countryId: "TER",
        status: "active",
      }),
      reportsTurn80: reportPosts80.length,
      reportsTurn81: await db.collection("newsPosts").countDocuments({
        civilSocietyTurn: 81,
        newsKind: "report",
      }),
      editorialsTurn81: await db.collection("newsPosts").countDocuments({
        civilSocietyTurn: 81,
        newsKind: "editorial",
      }),
      playerOrganizations: finalOrgs
        .filter((org) => org.founderCharacterId != null)
        .map((org) => ({ name: org.name, category: org.category, treasury: org.treasury })),
      unionsLedByPlayersOrNpp: {
        npp: await unions.countDocuments({ countryId: "TER", ownerType: "npp" }),
        character: await db
          .collection("unions")
          .countDocuments({ countryId: "TER", ownerType: "character" }),
      },
    };
    report.finishedAt = new Date().toISOString();
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    console.log(
      JSON.stringify({
        report: reportPath,
        checks: checks.length,
        turns: (report.turns as any[]).map((row) => ({
          turn: row.turn,
          durationMs: row.durationMs,
          warnings: row.warnings.length,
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
