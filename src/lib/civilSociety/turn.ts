import { createHash } from "node:crypto";
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyCivicEvent,
  CivilSocietyMembership,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyCivicEventsCollection,
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { billsCollection } from "@/lib/db/repositories/bills";
import { macroMetricsCollection } from "@/lib/db/repositories/macroMetrics";
import { unionsCollection } from "@/lib/db/repositories/unions";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { getNppAutonomyLevel, nppAutonomyLevelAtLeast } from "@/lib/nppAutonomy/featureFlag";
import { getNationalDocId } from "@/lib/constants/nationalScope";
import { processNppUnionBehavior } from "@/lib/turn/unions/nppUnionBehavior";
import { fileTerenaConstitutionalCase } from "@/lib/countries/ter/judicial";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import { ensureTerenaConstitutionalCourt } from "@/lib/countries/ter/judicial";
import { loadCivilSocietyConstitution, organizationAlignmentWithGovernment } from "./constitution";
import { seedTerenaCivilSociety, refreshCivilSocietyConstituents } from "./seed";
import {
  CIVIL_SOCIETY_EVENT_CAPACITY_COST,
  CIVIL_SOCIETY_MAX_CAPACITY,
  CIVIL_SOCIETY_EVENT_MIN_DURATION,
  clamp,
  evaluateOrgBillStance,
  inferIssueIdsFromBill,
  nextCapacity,
  organizationCapacityTarget,
  organizationConstituentWeight,
  restrictionReliefActive,
  round1,
  round2,
} from "./rules";
import { processMediaDeskTurn, type MediaDeskResult } from "./media";
import { computeAndStoreOpinionSnapshot } from "./opinion";

export interface CivilSocietyTurnResult {
  seeded: number;
  eventsActivated: number;
  eventsCompleted: number;
  npcActions: number;
  unionLeadersElected: number;
  unionCampaignsOpened: number;
  unionAgreementsSettled: number;
  unionDisputesEscalated: number;
  media: MediaDeskResult[];
  opinionTurn: number;
  restrictionsImposed: number;
  restrictionsLifted: number;
}

function deterministicId(parts: string): ObjectId {
  return new ObjectId(createHash("sha1").update(parts).digest("hex").slice(0, 24));
}

function hashNumber(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index++) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function issueLabel(issueId: string | undefined): string {
  const labels: Record<string, string> = {
    ISS_LABOR: "labor and collective bargaining",
    ISS_WELFARE: "taxes and social provision",
    ISS_OWNERSHIP: "public ownership",
    ISS_TRADE: "trade and industrial policy",
    ISS_HOUSING: "housing and land use",
    ISS_CLIMATE: "climate and energy",
    ISS_LIBERTY: "civil liberties",
    ISS_IMMIGRATION: "immigration and integration",
    ISS_POLICING: "crime and policing",
    ISS_DECENT: "provincial autonomy",
    ISS_EXEC: "executive power",
    ISS_REFORM: "electoral and ethics reform",
    ISS_CONCORD: "Concord alignment",
    ISS_VASKARA: "policy toward Vaskara",
    ISS_DEFENSE: "defense spending",
    ISS_COURTS: "judicial independence",
  };
  return labels[issueId ?? ""] ?? "public affairs";
}

async function ensureNpcUnionDues(db: Db, now: Date) {
  await unionsCollection(db).updateMany(
    {
      countryId: "TER",
      suspended: { $ne: true },
      ownerType: "npp",
      $or: [{ duesPerWorkerAnnual: { $exists: false } }, { duesPerWorkerAnnual: { $lte: 0 } }],
    },
    { $set: { duesPerWorkerAnnual: 120, updatedAt: now } }
  );
}

function plannedParticipantsFor(org: CivilSocietyOrganization, capacity: number): number {
  const base = Math.sqrt(organizationConstituentWeight(org) + 100);
  const explicit = org.explicitMemberCount * 12;
  return Math.max(25, Math.min(120000, Math.round(base * 0.9 + explicit + capacity * 18)));
}

async function computeOrgAlignment(
  db: Db,
  org: CivilSocietyOrganization,
  governingLean: number
): Promise<number> {
  return organizationAlignmentWithGovernment(db, org, governingLean);
}

function eventOutcome(
  event: CivilSocietyCivicEvent,
  org: CivilSocietyOrganization,
  alignment: number,
  restrictionReviewable: boolean
): NonNullable<CivilSocietyCivicEvent["effects"]> & { summary: string } {
  const participants = Math.max(0, event.actualParticipants);
  const participation = clamp(Math.log10(1 + participants) / 5, 0.05, 0.85);
  const kindWeight: Record<CivilSocietyCivicEvent["kind"], number> = {
    petition: 0.4,
    campaign: 0.65,
    protest: 0.85,
    demonstration: 0.7,
    meeting: 0.2,
  };
  const weight = kindWeight[event.kind];
  const sign = alignment >= 0.1 ? 1 : alignment <= -0.1 ? -1 : 0;
  const approvalModifier = round2(clamp(sign * weight * participation * 0.5, -0.6, 0.6));
  const issueSalienceDelta = round1(clamp(weight * (1 + participation * 3), 0.3, 5));
  const institutionalTrustDelta = round2(
    clamp(weight * (restrictionReviewable ? 0.3 : -0.4), -0.6, 0.4)
  );
  const summary = `${event.orgName} completed ${event.kind} "${event.title}" after ${event.durationTurns} turn${event.durationTurns === 1 ? "" : "s"}. ${participants.toLocaleString("en-US")} participants were recorded. Pressured priority: ${issueLabel(event.issueId)}. Approval signal ${approvalModifier >= 0 ? "+" : ""}${approvalModifier.toFixed(2)}.`;
  return { approvalModifier, issueSalienceDelta, institutionalTrustDelta, summary };
}

function permitDecision(
  input: {
    kind: CivilSocietyCivicEvent["kind"];
    org: CivilSocietyOrganization;
    alignment: number;
    restrictionReviewable: boolean;
  },
  civilRule: Awaited<ReturnType<typeof loadCivilSocietyConstitution>>["civilRule"]
): { permitStatus: CivilSocietyCivicEvent["permitStatus"]; permitNote?: string; blocked: boolean } {
  const needsPermit =
    (input.kind === "protest" || input.kind === "demonstration") &&
    civilRule.permitRequiredForProtest
      ? true
      : (input.kind === "campaign" || input.kind === "petition") &&
        civilRule.permitRequiredForCampaign;
  if (!needsPermit) return { permitStatus: "not_required", blocked: false };
  if (civilRule.mode === "restricted_political_expression" && input.alignment < -0.15) {
    return {
      permitStatus: "denied",
      permitNote:
        "The permit was refused because the action criticizes the governing order under the restricted expression regime.",
      blocked: true,
    };
  }
  if (input.org.restriction?.status === "active") {
    return {
      permitStatus: "denied",
      permitNote:
        "The organization is under an active restriction and cannot obtain a public event permit.",
      blocked: true,
    };
  }
  return {
    permitStatus: "granted",
    permitNote: "A permit was granted under the security-qualified assembly rules.",
    blocked: false,
  };
}

async function processCivicEventLifecycle(
  db: Db,
  turn: number,
  now: Date,
  constitution: Awaited<ReturnType<typeof loadCivilSocietyConstitution>>,
  orgById: Map<string, CivilSocietyOrganization>
): Promise<{
  activated: number;
  completed: number;
  alignmentByOrg: Map<string, number>;
}> {
  const collection = civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db);
  const events = await collection
    .find({
      countryId: "TER",
      $or: [
        { status: "planned", startTurn: { $lte: turn } },
        { status: "active", endTurn: { $lte: turn } },
      ],
    })
    .toArray();
  let activated = 0;
  let completed = 0;
  const alignmentByOrg = new Map<string, number>();
  const eventOps: AnyBulkWriteOperation<CivilSocietyCivicEvent>[] = [];
  for (const event of events) {
    const orgKey = event.orgId.toHexString();
    const org = orgById.get(orgKey);
    if (!org) continue;
    let alignment = alignmentByOrg.get(orgKey);
    if (alignment === undefined) {
      alignment = await computeOrgAlignment(db, org, constitution.governingLean);
      alignmentByOrg.set(orgKey, alignment);
    }
    if (event.status === "planned") {
      const permit = permitDecision(
        {
          kind: event.kind,
          org,
          alignment,
          restrictionReviewable: constitution.civilRule.restrictionReviewable,
        },
        constitution.civilRule
      );
      if (permit.blocked) {
        eventOps.push({
          updateOne: {
            filter: { _id: event._id, status: "planned" },
            update: {
              $set: {
                status: "blocked",
                permitStatus: permit.permitStatus,
                permitNote: permit.permitNote,
                outcomeSummary: permit.permitNote ?? "The event was blocked before it began.",
                updatedAt: now,
              },
            },
          },
        });
        continue;
      }
      eventOps.push({
        updateOne: {
          filter: { _id: event._id, status: "planned" },
          update: {
            $set: {
              status: "active",
              permitStatus: permit.permitStatus,
              ...(permit.permitNote ? { permitNote: permit.permitNote } : {}),
              actualParticipants: Math.max(event.actualParticipants, event.plannedParticipants),
              updatedAt: now,
            },
          },
        },
      });
      activated += 1;
      continue;
    }
    if (event.endTurn <= turn) {
      const outcome = eventOutcome(
        event,
        org,
        alignment,
        constitution.civilRule.restrictionReviewable
      );
      eventOps.push({
        updateOne: {
          filter: { _id: event._id, status: "active" },
          update: {
            $set: {
              status: "completed",
              effects: {
                approvalModifier: outcome.approvalModifier,
                issueSalienceDelta: outcome.issueSalienceDelta,
                institutionalTrustDelta: outcome.institutionalTrustDelta,
              },
              outcomeSummary: outcome.summary,
              updatedAt: now,
            },
          },
        },
      });
      completed += 1;
    }
  }
  if (eventOps.length > 0) await collection.bulkWrite(eventOps);
  return { activated, completed, alignmentByOrg };
}

async function liftRestrictionsAfterReview(
  db: Db,
  turn: number,
  now: Date,
  orgs: CivilSocietyOrganization[]
): Promise<number> {
  const restricted = orgs.filter(
    (org) => org.restriction?.status === "active" && org.restriction.caseId
  );
  if (restricted.length === 0) return 0;
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { "terenaJudicial.cases": 1 } }
  );
  const cases: Array<{
    id: string;
    status?: string;
    outcome?: { invalidatesChallengedAct?: boolean };
  }> = row?.terenaJudicial?.cases ?? [];
  const caseById = new Map(cases.map((legalCase) => [legalCase.id, legalCase]));
  const collection = civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db);
  const ops: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  for (const org of restricted) {
    const legalCase = org.restriction?.caseId ? caseById.get(org.restriction.caseId) : undefined;
    if (!legalCase || legalCase.status !== "decided") continue;
    if (!legalCase.outcome?.invalidatesChallengedAct) continue;
    ops.push({
      updateOne: {
        filter: { _id: org._id },
        update: {
          $set: {
            status: "active",
            "restriction.status": "lifted",
            "restriction.liftedTurn": turn,
            "restriction.liftedByCaseId": legalCase.id,
            updatedAt: now,
          },
        },
      },
    });
  }
  if (ops.length > 0) await collection.bulkWrite(ops);
  return ops.length;
}

async function imposeRestrictionsIfAuthorized(
  db: Db,
  turn: number,
  now: Date,
  civilDate: string,
  constitution: Awaited<ReturnType<typeof loadCivilSocietyConstitution>>,
  orgs: CivilSocietyOrganization[],
  alignmentByOrg: Map<string, number>
): Promise<number> {
  if (constitution.civilRule.suspensionAuthority !== "government_order") return 0;
  const collection = civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db);
  const orgOps: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  const advocacyOps: AnyBulkWriteOperation<CivilSocietyAdvocacyRecord>[] = [];
  for (const org of orgs) {
    if (org.status !== "active" || org.category === "media") continue;
    if (org.restriction?.status === "active") continue;
    if (restrictionReliefActive(org.restriction, turn)) continue;
    if (org.leanPartyIds.length === 0) continue;
    const alignment =
      alignmentByOrg.get(org._id.toHexString()) ??
      (await computeOrgAlignment(db, org, constitution.governingLean));
    alignmentByOrg.set(org._id.toHexString(), alignment);
    if (alignment >= -0.35) continue;
    if (hashNumber(`${turn}:${org._id.toHexString()}:restriction`) % 6 !== 0) continue;
    const caseId = deterministicId(
      `civil-restriction-case:${turn}:${org._id.toHexString()}`
    ).toHexString();
    const reason =
      constitution.civilRule.mode === "restricted_political_expression"
        ? "Suspended by government order for political expression outside the registered limits."
        : "Restricted by government order on public order grounds pending constitutional review.";
    let linkedCase: string | undefined;
    if (constitution.civilRule.restrictionReviewable) {
      const reviewCase = await fileTerenaConstitutionalCase(db, {
        caseId,
        title: `${org.name} restriction challenge`,
        kind: "constitutional_review",
        ground:
          constitution.order.judicialReview === "deferential_review"
            ? "manifest"
            : "proportionality",
        challengedType: "executive_act",
        challengedId: org._id.toHexString(),
        filedBy: "Civil society restriction review host",
        question: `Is the government restriction on ${org.name} compatible with the operative civil liberties guarantee?`,
        turn,
        date: civilDate,
        now,
      });
      if (reviewCase.ok) linkedCase = reviewCase.legalCase.id;
    }
    orgOps.push({
      updateOne: {
        filter: { _id: org._id },
        update: {
          $set: {
            status: "suspended",
            restriction: {
              reason,
              imposedTurn: turn,
              status: "active",
              ...(linkedCase ? { caseId: linkedCase } : {}),
            },
            updatedAt: now,
          },
        },
      },
    });
    const advocacyId = deterministicId(`civil-restriction-adv:${turn}:${org._id.toHexString()}`);
    advocacyOps.push({
      updateOne: {
        filter: { _id: advocacyId },
        update: {
          $setOnInsert: {
            _id: advocacyId,
            orgId: org._id,
            countryId: "TER",
            kind: "public_statement",
            targetKind: "government",
            targetName: "Republic of Terena",
            stance: "oppose",
            turn,
            active: true,
            expiresTurn: turn + 8,
            note: reason,
            actorKind: "npc",
            actorName: "Government order",
            evidenceRefs: [
              linkedCase ? `case:${linkedCase}` : `restriction:${org._id.toHexString()}`,
            ],
            createdAt: now,
          },
        },
        upsert: true,
      },
    });
  }
  if (orgOps.length > 0) await collection.bulkWrite(orgOps);
  if (advocacyOps.length > 0) {
    await civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(db).bulkWrite(advocacyOps);
  }
  return orgOps.length;
}

async function runNpcOrganizationActions(
  db: Db,
  turn: number,
  now: Date,
  constitution: Awaited<ReturnType<typeof loadCivilSocietyConstitution>>,
  orgs: CivilSocietyOrganization[],
  existingEvents: CivilSocietyCivicEvent[]
): Promise<number> {
  const orgCollection = civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db);
  const advocacyCollection = civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(db);
  const eventCollection = civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db);
  const [bills, nationalMetric] = await Promise.all([
    billsCollection(db)
      .find(
        { countryId: "TER", status: { $in: ["active", "signed"] } },
        {
          projection: {
            _id: 1,
            title: 1,
            summary: 1,
            status: 1,
            sponsorId: 1,
            sponsorName: 1,
            issueIds: 1,
            categories: 1,
            legislationTypeId: 1,
            policyDomain: 1,
            policyOptionIndex: 1,
            updatedAt: 1,
          },
        }
      )
      .sort({ updatedAt: -1 })
      .limit(24)
      .toArray(),
    macroMetricsCollection(db).findOne(
      { _id: getNationalDocId("TER") },
      {
        projection: {
          "economic.unemploymentRate.value": 1,
          "economic.costOfLiving.value": 1,
          "economic.costOfLiving.trend": 1,
          "economic.povertyRate.value": 1,
          "economic.gdpGrowth.value": 1,
        },
      }
    ),
  ]);
  const economic = nationalMetric?.economic as Record<string, unknown> | undefined;
  const unemployment = Number(
    (economic?.unemploymentRate as { value?: number } | undefined)?.value ?? 0
  );
  const costTrend = Number(
    (economic?.costOfLiving as { value?: number; trend?: number } | undefined)?.trend ?? 0
  );
  const poverty = Number((economic?.povertyRate as { value?: number } | undefined)?.value ?? 0);
  const gdpGrowth = Number((economic?.gdpGrowth as { value?: number } | undefined)?.value ?? 0);
  const economicDistress =
    unemployment >= 12 || costTrend >= 1.5 || poverty >= 24 || gdpGrowth <= -2;
  const recentEventByOrg = new Map<string, CivilSocietyCivicEvent>();
  for (const event of existingEvents) {
    const key = event.orgId.toHexString();
    if (!recentEventByOrg.has(key)) recentEventByOrg.set(key, event);
  }
  const maxActions = 6;
  const ordered = [...orgs]
    .filter((org) => org.category !== "media" && org.status === "active")
    .sort(
      (left, right) =>
        hashNumber(`${turn}:${left._id.toHexString()}`) -
          hashNumber(`${turn}:${right._id.toHexString()}`) ||
        left._id.toHexString().localeCompare(right._id.toHexString())
    );
  interface PlannedAction {
    kind: "event" | "advocacy";
    orgId: ObjectId;
    targetId: ObjectId;
    event?: CivilSocietyCivicEvent;
    advocacy?: CivilSocietyAdvocacyRecord;
    orgUpdate: { $set: Record<string, unknown> };
  }
  const plans: PlannedAction[] = [];
  for (const org of ordered) {
    if (org.lastActionTurn === turn) continue;
    if (org.capacity < 18) continue;
    const alignment = await computeOrgAlignment(db, org, constitution.governingLean);
    const activeBill = bills.find((bill) => {
      const issues = inferIssueIdsFromBill(bill);
      return (
        issues.length > 0 &&
        issues.some((issueId) => org.priorities.some((priority) => priority.issueId === issueId))
      );
    });
    const lastEvent = recentEventByOrg.get(org._id.toHexString());
    const eventCooldownPassed = !lastEvent || lastEvent.createdTurn <= turn - 4;
    const deterministicRoll = hashNumber(`${turn}:${org._id.toHexString()}:civic`) % 10;
    const canMobilize =
      org.capacity >= 30 &&
      eventCooldownPassed &&
      (org.category === "union" ||
        org.category === "civil_liberties" ||
        org.category === "environmental" ||
        org.category === "community" ||
        org.category === "employer_association" ||
        org.category === "agricultural" ||
        org.category === "regional_advocacy");
    const shouldProtest =
      canMobilize &&
      economicDistress &&
      org.explicitMemberCount >= 0 &&
      deterministicRoll < 4 &&
      ["union", "environmental", "regional_advocacy", "agricultural", "civil_liberties"].includes(
        org.category
      );
    const shouldPetition =
      canMobilize && !shouldProtest && deterministicRoll >= 4 && deterministicRoll < 6;

    if (shouldProtest || shouldPetition) {
      const kind: CivilSocietyCivicEvent["kind"] = shouldProtest ? "protest" : "petition";
      const priority =
        org.priorities.find((row) => row.salience >= 30) ?? org.priorities[0] ?? null;
      const issueId = priority?.issueId ?? org.issueIds[0];
      const capacityCost = CIVIL_SOCIETY_EVENT_CAPACITY_COST[kind];
      if (org.capacity >= capacityCost) {
        const permit = permitDecision(
          {
            kind,
            org,
            alignment,
            restrictionReviewable: constitution.civilRule.restrictionReviewable,
          },
          constitution.civilRule
        );
        if (!permit.blocked) {
          const id = deterministicId(`civil-npc-event:${turn}:${org._id.toHexString()}:${kind}`);
          const title = shouldProtest
            ? `${org.shortName} protest over ${issueLabel(issueId)}`
            : `Petition from ${org.shortName} on ${issueLabel(issueId)}`;
          const duration = Math.min(
            4,
            Math.max(
              CIVIL_SOCIETY_EVENT_MIN_DURATION[kind],
              shouldProtest && economicDistress ? 3 : 2
            )
          );
          const planned = plannedParticipantsFor(org, org.capacity);
          const regionIds = org.regionIds.length > 0 ? org.regionIds.slice(0, 3) : ["FDV"];
          const event: CivilSocietyCivicEvent = {
            _id: id,
            orgId: org._id,
            orgName: org.name,
            countryId: "TER",
            kind,
            title,
            description: shouldProtest
              ? `${org.name} is organizing a public protest over ${issueLabel(issueId)} in response to recorded economic conditions: unemployment ${round1(unemployment)} percent, cost of living trend ${round1(costTrend)}, poverty ${round1(poverty)} percent and output growth ${round1(gdpGrowth)} percent.`
              : `${org.name} is circulating a petition on ${issueLabel(issueId)} based on its members' priorities and the current public record.`,
            issueId,
            regionIds,
            status: "planned",
            startTurn: turn + 1,
            durationTurns: duration,
            endTurn: turn + 1 + duration,
            plannedParticipants: planned,
            actualParticipants: 0,
            participantCharacterIds: [],
            capacityCost,
            moneyCost: 0,
            evidenceRefs: [
              `macro:TER:unemployment:${round1(unemployment)}`,
              `macro:TER:costOfLivingTrend:${round1(costTrend)}`,
              `macro:TER:poverty:${round1(poverty)}`,
              `macro:TER:gdpGrowth:${round1(gdpGrowth)}`,
              `org:${org.canonicalId}`,
            ],
            permitStatus: permit.permitStatus,
            ...(permit.permitNote ? { permitNote: permit.permitNote } : {}),
            createdByKind: "npc",
            createdByName: org.leadership.name ?? `${org.shortName} leadership`,
            createdTurn: turn,
            updatedAt: now,
          };
          plans.push({
            kind: "event",
            orgId: org._id,
            targetId: id,
            event,
            orgUpdate: {
              $set: {
                capacity: round1(clamp(org.capacity - capacityCost, 0, CIVIL_SOCIETY_MAX_CAPACITY)),
                lastActionTurn: turn,
                lastProcessedTurn: turn,
                updatedAt: now,
              },
            },
          });
          continue;
        }
      }
    }

    if (activeBill) {
      const evaluation = evaluateOrgBillStance(org, activeBill);
      if (evaluation.issueIds.length > 0 && evaluation.stance !== "conditional") {
        const id = deterministicId(
          `civil-npc-advocacy:${turn}:${org._id.toHexString()}:${activeBill._id.toHexString()}`
        );
        const kind = evaluation.stance === "support" ? "legislative_recommendation" : "bill_stance";
        const note =
          evaluation.stance === "support"
            ? `${org.name} recommends support for "${activeBill.title ?? "the bill"}" because it advances ${issueLabel(evaluation.issueIds[0])}.`
            : `${org.name} opposes "${activeBill.title ?? "the bill"}" because it conflicts with the organization's position on ${issueLabel(evaluation.issueIds[0])}.`;
        const nextRelationships = [...(org.relationships ?? [])];
        if (activeBill.sponsorId) {
          const index = nextRelationships.findIndex(
            (row) => row.subjectId === String(activeBill.sponsorId)
          );
          const delta = evaluation.stance === "support" ? 2 : -1;
          if (index >= 0) {
            nextRelationships[index] = {
              ...nextRelationships[index]!,
              score: clamp(nextRelationships[index]!.score + delta, -100, 100),
              lastTurn: turn,
            };
          } else {
            nextRelationships.push({
              subjectKind: "character",
              subjectId: String(activeBill.sponsorId),
              subjectName: activeBill.sponsorName ?? "Bill sponsor",
              score: delta,
              lastTurn: turn,
            });
          }
        }
        plans.push({
          kind: "advocacy",
          orgId: org._id,
          targetId: id,
          advocacy: {
            _id: id,
            orgId: org._id,
            countryId: "TER",
            kind,
            targetKind: "bill",
            targetId: activeBill._id.toHexString(),
            targetName: activeBill.title ?? "Legislation",
            stance: evaluation.stance,
            issueId: evaluation.issueIds[0],
            turn,
            active: true,
            expiresTurn: turn + 6,
            note,
            actorKind: "npc",
            actorName: org.leadership.name ?? `${org.shortName} leadership`,
            evidenceRefs: [
              `bill:${activeBill._id.toHexString()}`,
              `issue:${evaluation.issueIds[0]}`,
            ],
            createdAt: now,
          },
          orgUpdate: {
            $set: {
              capacity: round1(clamp(org.capacity - 8, 0, CIVIL_SOCIETY_MAX_CAPACITY)),
              lastActionTurn: turn,
              lastProcessedTurn: turn,
              ...(nextRelationships.length > 0
                ? { relationships: nextRelationships.slice(-24) }
                : {}),
              updatedAt: now,
            },
          },
        });
        continue;
      }
    }

    if (activeBill && activeBill.sponsorId && org.capacity >= 14) {
      const id = deterministicId(
        `civil-npc-meeting:${turn}:${org._id.toHexString()}:${activeBill._id.toHexString()}`
      );
      const nextRelationships = [...(org.relationships ?? [])];
      const index = nextRelationships.findIndex(
        (row) => row.subjectId === String(activeBill.sponsorId)
      );
      if (index >= 0) {
        nextRelationships[index] = {
          ...nextRelationships[index]!,
          score: clamp(nextRelationships[index]!.score + 1, -100, 100),
          lastTurn: turn,
        };
      } else {
        nextRelationships.push({
          subjectKind: "character",
          subjectId: String(activeBill.sponsorId),
          subjectName: activeBill.sponsorName ?? "Legislative sponsor",
          score: 1,
          lastTurn: turn,
        });
      }
      plans.push({
        kind: "advocacy",
        orgId: org._id,
        targetId: id,
        advocacy: {
          _id: id,
          orgId: org._id,
          countryId: "TER",
          kind: "meeting",
          targetKind: "character",
          targetId: String(activeBill.sponsorId),
          targetName: activeBill.sponsorName ?? "Legislative sponsor",
          issueId: org.issueIds[0],
          turn,
          active: true,
          expiresTurn: turn + 6,
          note: `${org.name} met with ${activeBill.sponsorName ?? "the sponsor"} to discuss ${activeBill.title ?? "pending legislation"}.`,
          actorKind: "npc",
          actorName: org.leadership.name ?? `${org.shortName} leadership`,
          evidenceRefs: [`bill:${activeBill._id.toHexString()}`],
          createdAt: now,
        },
        orgUpdate: {
          $set: {
            capacity: round1(clamp(org.capacity - 6, 0, CIVIL_SOCIETY_MAX_CAPACITY)),
            lastActionTurn: turn,
            lastProcessedTurn: turn,
            relationships: nextRelationships.slice(-24),
            updatedAt: now,
          },
        },
      });
    }
  }
  if (plans.length === 0) return 0;

  const eventIds = plans.filter((plan) => plan.kind === "event").map((plan) => plan.targetId);
  const advocacyIds = plans.filter((plan) => plan.kind === "advocacy").map((plan) => plan.targetId);
  const [existingEventDocs, existingAdvocacyDocs] = await Promise.all([
    eventIds.length > 0
      ? eventCollection.find({ _id: { $in: eventIds } }, { projection: { _id: 1 } }).toArray()
      : Promise.resolve([]),
    advocacyIds.length > 0
      ? advocacyCollection.find({ _id: { $in: advocacyIds } }, { projection: { _id: 1 } }).toArray()
      : Promise.resolve([]),
  ]);
  const existingEventIds = new Set(existingEventDocs.map((row) => row._id.toHexString()));
  const existingAdvocacyIds = new Set(existingAdvocacyDocs.map((row) => row._id.toHexString()));
  const accepted = plans
    .filter((plan) =>
      plan.kind === "event"
        ? !existingEventIds.has(plan.targetId.toHexString())
        : !existingAdvocacyIds.has(plan.targetId.toHexString())
    )
    .slice(0, maxActions);
  if (accepted.length === 0) return 0;

  const eventOps: AnyBulkWriteOperation<CivilSocietyCivicEvent>[] = [];
  const advocacyOps: AnyBulkWriteOperation<CivilSocietyAdvocacyRecord>[] = [];
  const orgOps: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  for (const plan of accepted) {
    if (plan.event) {
      eventOps.push({
        updateOne: {
          filter: { _id: plan.targetId },
          update: { $setOnInsert: plan.event },
          upsert: true,
        },
      });
    }
    if (plan.advocacy) {
      advocacyOps.push({
        updateOne: {
          filter: { _id: plan.targetId },
          update: { $setOnInsert: plan.advocacy },
          upsert: true,
        },
      });
    }
    orgOps.push({
      updateOne: {
        filter: { _id: plan.orgId },
        update: plan.orgUpdate as never,
      },
    });
  }
  const writes: Array<Promise<unknown>> = [];
  if (eventOps.length > 0) writes.push(eventCollection.bulkWrite(eventOps));
  if (advocacyOps.length > 0) writes.push(advocacyCollection.bulkWrite(advocacyOps));
  if (orgOps.length > 0) writes.push(orgCollection.bulkWrite(orgOps));
  await Promise.all(writes);
  return accepted.length;
}

export async function processCivilSocietyTurn(
  db: Db,
  newTurn: number,
  now = new Date()
): Promise<CivilSocietyTurnResult> {
  const seededResult = await seedTerenaCivilSociety(db, now);
  const constitution = await loadCivilSocietyConstitution(db);
  const calendarState = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { startingYear: 1, preIterationTurns: 1, preIteration: 1 } }
  );
  const orgCollection = civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db);
  const membershipCollection = civilSocietyMembershipsCollection<CivilSocietyMembership>(db);
  const orgs = await orgCollection.find({ countryId: "TER" }).toArray();

  const memberships = await membershipCollection
    .find({ countryId: "TER", status: "active" })
    .toArray();
  const memberCount = new Map<string, number>();
  const participation = new Map<string, number>();
  for (const membership of memberships) {
    const key = membership.orgId.toHexString();
    memberCount.set(key, (memberCount.get(key) ?? 0) + 1);
    participation.set(key, (participation.get(key) ?? 0) + (membership.participationScore ?? 0));
  }

  // Refresh capacity and media editorial capacity once per turn.
  const capacityOps: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  for (const org of orgs) {
    if (org.status === "suspended") continue;
    if (org.lastProcessedTurn === newTurn) continue;
    const explicit = memberCount.get(org._id.toHexString()) ?? 0;
    const orgForCalc = { ...org, explicitMemberCount: explicit };
    const target = organizationCapacityTarget(
      orgForCalc,
      constitution.civilRule,
      participation.get(org._id.toHexString()) ?? 0
    );
    const update: Record<string, unknown> = {
      capacity: nextCapacity(org, target, false),
    };
    if (org.category === "media" && org.mediaProfile) {
      // Licensed press restrictions can reduce a restricted outlet's capacity.
      const factor =
        constitution.order.pressFreedom === "licensed_press" &&
        org.mediaProfile.licenseStatus === "restricted"
          ? 0.5
          : 1;
      update["mediaProfile.editorialCapacity"] = Math.min(
        100,
        Math.round((org.mediaProfile.editorialCapacity + 35) * factor)
      );
    }
    if (org.lastActionTurn !== newTurn) update.lastProcessedTurn = newTurn;
    capacityOps.push({
      updateOne: {
        filter: { _id: org._id },
        update: { $set: update } as never,
      },
    });
    org.capacity = update.capacity as number;
  }
  if (capacityOps.length > 0) await orgCollection.bulkWrite(capacityOps);

  // Ensure the native court is seated before restriction review filings.
  await ensureTerenaConstitutionalCourt(db, now).catch(() => undefined);
  const civilDate = terenaCivilDateAtTurn(newTurn, calendarState?.startingYear ?? 2028, {
    preIterationActive: calendarState?.preIteration?.active,
    preIterationTurns: calendarState?.preIterationTurns ?? 0,
  });
  const lifted = await liftRestrictionsAfterReview(db, newTurn, now, orgs);
  const activeOrgsAfterReview = await orgCollection.find({ countryId: "TER" }).toArray();
  const alignmentMap = new Map<string, number>();
  const imposed = await imposeRestrictionsIfAuthorized(
    db,
    newTurn,
    now,
    civilDate,
    constitution,
    activeOrgsAfterReview,
    alignmentMap
  );

  // Restriction changes above can alter suspension or relief state; lifecycle
  // decisions must read the organizations as they now stand.
  const orgsAfterRestrictions = await orgCollection.find({ countryId: "TER" }).toArray();
  const lifecycleOrgById = new Map(
    orgsAfterRestrictions.map((org) => [org._id.toHexString(), org])
  );
  const lifecycle = await processCivicEventLifecycle(
    db,
    newTurn,
    now,
    constitution,
    lifecycleOrgById
  );

  // Native NPP union behavior runs with its Terena adapter when the global NPC
  // autonomy switch is off. If autonomy v3 already ran, the native phase won.
  const autonomy = await getNppAutonomyLevel(db);
  let unionSummary = {
    leadersElected: 0,
    campaignsOpened: 0,
    counteroffersMade: 0,
    agreementsSettled: 0,
    disputesEscalated: 0,
    mediationsRequested: 0,
    mediationResponses: 0,
  };
  if (!nppAutonomyLevelAtLeast(autonomy, "v3")) {
    unionSummary = await processNppUnionBehavior(db, newTurn, {
      force: true,
      countryIds: ["TER"],
    });
    await ensureNpcUnionDues(db, now);
  }

  // Refresh constituents after union/collective bargaining activity and load
  // events for NPC planning and media reports.
  await refreshCivilSocietyConstituents(db);
  const refreshedOrgs = await orgCollection.find({ countryId: "TER" }).toArray();
  const recentEvents = await civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db)
    .find({ countryId: "TER", status: { $in: ["planned", "active", "completed", "blocked"] } })
    .sort({ updatedAt: -1 })
    .limit(60)
    .toArray();
  const npcActions = await runNpcOrganizationActions(
    db,
    newTurn,
    now,
    constitution,
    refreshedOrgs,
    recentEvents
  );

  const outlets = await orgCollection.find({ countryId: "TER", category: "media" }).toArray();
  const media = await processMediaDeskTurn(db, newTurn, now, constitution, outlets);

  // Refresh capacity display after spending and compute the persisted opinion snapshot.
  const afterTurnOrgs = await orgCollection.find({ countryId: "TER" }).toArray();
  const afterTurnOutlets = afterTurnOrgs.filter((org) => org.category === "media");
  const outletOps: AnyBulkWriteOperation<CivilSocietyOrganization>[] = [];
  for (const outlet of afterTurnOutlets) {
    if (outlet.mediaProfile?.lastPublishedTurn === newTurn) {
      outletOps.push({
        updateOne: {
          filter: { _id: outlet._id },
          update: { $set: { lastProcessedTurn: newTurn, updatedAt: now } },
        },
      });
    }
  }
  if (outletOps.length > 0) await orgCollection.bulkWrite(outletOps);
  const opinion = await computeAndStoreOpinionSnapshot(db, newTurn, now);
  return {
    seeded: seededResult.inserted,
    eventsActivated: lifecycle.activated,
    eventsCompleted: lifecycle.completed,
    npcActions,
    unionLeadersElected: unionSummary.leadersElected,
    unionCampaignsOpened: unionSummary.campaignsOpened,
    unionAgreementsSettled: unionSummary.agreementsSettled,
    unionDisputesEscalated: unionSummary.disputesEscalated,
    media,
    opinionTurn: opinion.turn,
    restrictionsImposed: imposed,
    restrictionsLifted: lifted,
  };
}
