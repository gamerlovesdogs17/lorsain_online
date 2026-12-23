import { ObjectId, type Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import type {
  CivilSocietyAdvocacyRecord,
  CivilSocietyCivicEvent,
  CivilSocietyMembership,
  CivilSocietyOrganization,
} from "@/lib/db/types/civilSociety";
import type { NewsPost } from "@/lib/db/types/newsPost";
import {
  civilSocietyAdvocacyCollection,
  civilSocietyCivicEventsCollection,
  civilSocietyMembershipsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { corporationsCollection } from "@/lib/db/repositories/corporations";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { displayDomesticCurrencyText } from "@/lib/currency/lorsainCurrency";
import { billsCollection } from "@/lib/db/repositories/bills";
import { newsPostsCollection } from "@/lib/db/repositories/newsPosts";
import { statesCollection } from "@/lib/db/repositories/states";
import { unionsCollection } from "@/lib/db/repositories/unions";
import { bargainingCampaignsCollection } from "@/lib/db/repositories/bargainingCampaigns";
import { collectiveAgreementsCollection } from "@/lib/db/repositories/collectiveAgreements";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  CIVIL_SOCIETY_CATEGORIES,
  CIVIL_SOCIETY_CATEGORY_LABELS,
  type CivilSocietyCategory,
} from "@/lib/db/types/civilSociety";
import issuesData from "@/lib/countries/ter/data/terena_issues.json";
import { loadCivilSocietyConstitution, organizationAlignmentWithGovernment } from "./constitution";
import { getActiveMembership, resolveOrganizationBySlug, serializeEvent } from "./commands";
import { loadLatestOpinionSnapshot } from "./opinion";
import { evaluateOrgBillStance, inferIssueIdsFromBill, round1 } from "./rules";

const ISSUE_NAMES: Record<string, string> = Object.fromEntries(
  ((issuesData as { issues: Array<{ id: string; name: string }> }).issues ?? []).map((row) => [
    row.id,
    row.name,
  ])
);

export function issueName(issueId: string | undefined): string {
  if (!issueId) return "General public affairs";
  return ISSUE_NAMES[issueId] ?? "Public affairs";
}

function categoryLabel(category: CivilSocietyCategory): string {
  return CIVIL_SOCIETY_CATEGORY_LABELS[category] ?? "Civic organization";
}

export const CIVIC_EVENT_KIND_LABELS: Record<CivilSocietyCivicEvent["kind"], string> = {
  petition: "Petition",
  campaign: "Public campaign",
  protest: "Protest",
  demonstration: "Demonstration",
  meeting: "Public meeting",
};

export function serializeMediaPost(
  post: NewsPost & {
    newsKind?: "report" | "editorial";
    organizationId?: ObjectId;
    organizationSlug?: string;
    sourceName?: string;
    sourceOwnership?: string;
    editorialStance?: number;
    civilSocietyTurn?: number;
    regionIds?: string[];
  },
  outletByOrgId?: Map<string, CivilSocietyOrganization>,
  stateNames?: Map<string, string>
) {
  const outlet = post.organizationId
    ? outletByOrgId?.get(post.organizationId.toHexString())
    : undefined;
  return {
    id: post._id.toHexString(),
    title: post.title ?? "Dispatch",
    content: post.content,
    newsKind: post.newsKind ?? "report",
    authorName: post.authorName ?? outlet?.name ?? "Terena desk",
    organizationSlug: post.organizationSlug ?? outlet?.slug ?? null,
    organizationName: outlet?.name ?? post.sourceName ?? null,
    ownership: outlet?.mediaProfile?.ownership ?? post.sourceOwnership ?? null,
    editorialStance: outlet?.mediaProfile?.editorialStance ?? post.editorialStance ?? null,
    credibility: outlet?.mediaProfile?.credibility ?? null,
    regions: (post.regionIds ?? []).map((id) => stateNames?.get(id) ?? id),
    turn: post.civilSocietyTurn ?? null,
    createdAt: post.createdAt ? new Date(post.createdAt).toISOString() : new Date().toISOString(),
  };
}

async function loadStateNames(db: Db): Promise<Map<string, string>> {
  const states = await statesCollection(db)
    .find({ countryId: "TER" }, { projection: { _id: 1, name: 1 } })
    .toArray();
  return new Map(states.map((row) => [String(row._id), row.name ?? String(row._id)]));
}

export async function loadCivilSocietyDirectory(db: Db, viewerCharacter: Character | null) {
  const [
    orgs,
    events,
    opinion,
    constitution,
    mediaPosts,
    memberships,
    stateNames,
    gameState,
    unions,
  ] = await Promise.all([
    civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db)
      .find({ countryId: "TER" })
      .sort({ category: 1, name: 1 })
      .toArray(),
    civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db)
      .find({ countryId: "TER" })
      .sort({ updatedAt: -1, createdTurn: -1 })
      .limit(40)
      .toArray(),
    loadLatestOpinionSnapshot(db),
    loadCivilSocietyConstitution(db).catch(() => null),
    newsPostsCollection<
      NewsPost & {
        newsKind?: "report" | "editorial";
        organizationId?: ObjectId;
        organizationSlug?: string;
        sourceName?: string;
        sourceOwnership?: string;
        editorialStance?: number;
        civilSocietyTurn?: number;
        regionIds?: string[];
      }
    >(db)
      .find({ newsKind: { $in: ["report", "editorial"] } })
      .sort({ createdAt: -1 })
      .limit(48)
      .toArray(),
    viewerCharacter
      ? civilSocietyMembershipsCollection<CivilSocietyMembership>(db)
          .find({
            countryId: "TER",
            memberKind: "character",
            memberId: viewerCharacter._id,
            status: "active",
          })
          .toArray()
      : Promise.resolve([]),
    loadStateNames(db),
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentTurn: 1, currentYear: 1, preset: 1 } }
    ),
    unionsCollection(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            _id: 1,
            name: 1,
            sectorType: 1,
            approval: 1,
            ownerType: 1,
            ownerId: 1,
            suspended: 1,
          },
        }
      )
      .toArray(),
  ]);
  const slugByOrgId = new Map(orgs.map((org) => [org._id.toHexString(), org.slug]));
  const outletByOrgId = new Map(
    orgs.filter((org) => org.category === "media").map((org) => [org._id.toHexString(), org])
  );
  const membershipByOrg = new Map(
    memberships.map((membership) => [membership.orgId.toHexString(), membership])
  );
  const unionById = new Map(unions.map((union) => [union._id.toHexString(), union]));
  return {
    seeded: orgs.length > 0,
    currentTurn: gameState?.currentTurn ?? 1,
    currentYear: gameState?.currentYear ?? 2028,
    constitution: constitution
      ? {
          civilLiberties: constitution.civilRule.mode,
          pressFreedom: constitution.pressRule.mode,
          civilSocietyNote: constitution.civilRule.note,
          pressNote: constitution.pressRule.note,
          organizingCapacityBonus: constitution.civilRule.organizingCapacityBonus,
          protestPermitRequired: constitution.civilRule.permitRequiredForProtest,
          editorialLicenseRequired: constitution.pressRule.licenseRequiredForEditorials,
        }
      : null,
    categories: CIVIL_SOCIETY_CATEGORIES.map((id) => ({
      id,
      label: categoryLabel(id),
    })),
    regions: [...stateNames.entries()].map(([id, name]) => ({ id, name })),
    organizations: orgs.map((org) => {
      const viewerMembership = membershipByOrg.get(org._id.toHexString()) ?? null;
      return {
        id: org._id.toHexString(),
        slug: org.slug,
        canonicalId: org.canonicalId,
        name: org.name,
        shortName: org.shortName,
        category: org.category,
        categoryLabel: categoryLabel(org.category),
        description: org.description,
        constituencyLabel: org.constituencyLabel,
        regions: org.regionIds.map((id) => stateNames.get(id) ?? id),
        issueIds: org.issueIds,
        issues: org.issueIds.map(issueName),
        priorities: org.priorities,
        status: org.status,
        leadership: {
          kind: org.leadership.kind,
          name:
            org.leadership.name ??
            (org.leadership.kind === "vacant" ? "Seat vacant" : "Leadership"),
          title: org.leadership.title,
        },
        treasury: org.treasury,
        capacity: org.capacity,
        baseConstituents: org.baseConstituents,
        explicitMemberCount: org.explicitMemberCount,
        linkedSectorTypes: org.linkedSectorTypes,
        nativeUnionCount: org.linkedNativeUnionIds.length,
        mediaProfile: org.mediaProfile
          ? {
              ownership: org.mediaProfile.ownership,
              editorialStance: org.mediaProfile.editorialStance,
              audienceSize: org.mediaProfile.audienceSize,
              credibility: org.mediaProfile.credibility,
              licenseStatus: org.mediaProfile.licenseStatus,
              reportsPerTurn: org.mediaProfile.reportsPerTurn,
              editorialCapacity: org.mediaProfile.editorialCapacity,
              reach: (org.mediaProfile.reachRegionIds.length > 0
                ? org.mediaProfile.reachRegionIds
                : org.regionIds
              ).map((id) => stateNames.get(id) ?? id),
            }
          : null,
        restriction:
          org.restriction?.status === "active"
            ? {
                reason: org.restriction.reason,
                imposedTurn: org.restriction.imposedTurn,
                caseFiled: Boolean(org.restriction.caseId),
              }
            : null,
        viewerMembership: viewerMembership
          ? {
              role: viewerMembership.role,
              isLeader:
                org.leadership.kind === "character" &&
                org.leadership.characterId?.toHexString() === viewerCharacter?._id.toHexString(),
              participationScore: viewerMembership.participationScore,
            }
          : null,
        nativeUnions: org.linkedNativeUnionIds
          .map((id) => unionById.get(id.toHexString()))
          .filter((row): row is (typeof unions)[number] => Boolean(row))
          .map((union) => ({
            id: union._id.toHexString(),
            name: union.name,
            sectorType: union.sectorType,
            approval: union.approval ?? 50,
            suspended: union.suspended === true,
            hasPlayerLeader:
              union.ownerType === "character" || (union.ownerType == null && union.ownerId != null),
          })),
      };
    }),
    events: events.map((event) => ({
      ...serializeEvent(event),
      orgSlug: slugByOrgId.get(event.orgId.toHexString()) ?? null,
      regionNames: event.regionIds.map((id) => stateNames.get(id) ?? id),
    })),
    media: mediaPosts.map((post) => serializeMediaPost(post, outletByOrgId, stateNames)),
    opinion: opinion
      ? {
          turn: opinion.turn,
          national: opinion.national,
          regions: Object.entries(opinion.regions).map(([regionId, region]) => ({
            regionId,
            regionName: stateNames.get(regionId) ?? regionId,
            governmentApproval: region.governmentApproval,
            institutionalTrust: region.institutionalTrust,
            confidence: region.confidence,
            topIssues: Object.entries(region.issueSalience)
              .sort((left, right) => right[1] - left[1])
              .slice(0, 3)
              .map(([issueId, value]) => ({ issueId, name: issueName(issueId), salience: value })),
            drivers: region.drivers,
          })),
          groups: Object.entries(opinion.groups).map(([groupId, group]) => ({
            groupId,
            name: group.name,
            weight: group.weight,
            governmentApproval: group.governmentApproval,
            institutionalTrust: group.institutionalTrust,
            topIssues: group.topIssues.map(issueName),
          })),
          drivers: opinion.drivers,
          mediaCoverage: opinion.mediaCoverage,
          civilSocietyActivity: opinion.civilSocietyActivity,
          uncertainty: opinion.uncertainty,
          prevDelta: opinion.prevDelta,
        }
      : null,
    nativeUnions: unions.map((union) => ({
      id: union._id.toHexString(),
      name: union.name,
      sectorType: union.sectorType,
      approval: union.approval ?? 50,
      suspended: union.suspended === true,
      hasPlayerLeader:
        union.ownerType === "character" || (union.ownerType == null && union.ownerId != null),
    })),
    viewer: viewerCharacter
      ? {
          characterId: viewerCharacter._id.toHexString(),
          name: viewerCharacter.name,
          actions: viewerCharacter.actions,
        }
      : null,
  };
}

export async function loadCivilSocietyOrganizationProfile(
  db: Db,
  slug: string,
  viewerCharacter: Character | null
) {
  const org = await resolveOrganizationBySlug(db, slug);
  if (!org) return null;
  const [
    stateNames,
    membership,
    memberships,
    advocacy,
    events,
    posts,
    constitution,
    gameState,
    bills,
    nativeUnions,
    corporations,
    partyRows,
  ] = await Promise.all([
    loadStateNames(db),
    viewerCharacter ? getActiveMembership(db, org._id, viewerCharacter._id) : Promise.resolve(null),
    civilSocietyMembershipsCollection<CivilSocietyMembership>(db)
      .find({ orgId: org._id, status: "active" })
      .sort({ joinedTurn: 1, createdAt: 1 })
      .limit(100)
      .toArray(),
    civilSocietyAdvocacyCollection<CivilSocietyAdvocacyRecord>(db)
      .find({ orgId: org._id })
      .sort({ turn: -1, createdAt: -1 })
      .limit(40)
      .toArray(),
    civilSocietyCivicEventsCollection<CivilSocietyCivicEvent>(db)
      .find({ orgId: org._id })
      .sort({ createdTurn: -1, updatedAt: -1 })
      .limit(25)
      .toArray(),
    org.category === "media"
      ? newsPostsCollection<
          NewsPost & {
            newsKind?: "report" | "editorial";
            organizationId?: ObjectId;
            organizationSlug?: string;
            sourceName?: string;
            sourceOwnership?: string;
            editorialStance?: number;
            civilSocietyTurn?: number;
            regionIds?: string[];
          }
        >(db)
          .find({ organizationId: org._id })
          .sort({ createdAt: -1 })
          .limit(24)
          .toArray()
      : Promise.resolve([]),
    loadCivilSocietyConstitution(db),
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { currentTurn: 1, currentYear: 1 } }
    ),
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
      .limit(20)
      .toArray()
      .catch(() => []),
    org.linkedNativeUnionIds.length > 0
      ? unionsCollection(db)
          .find({ _id: { $in: org.linkedNativeUnionIds } })
          .toArray()
      : Promise.resolve([]),
    viewerCharacter
      ? corporationsCollection(db)
          .find(
            {
              countryId: "TER",
              ceoType: "character",
              ceoId: viewerCharacter._id,
              isDefunct: { $ne: true },
            },
            { projection: { _id: 1, name: 1, type: 1, liquidCapital: 1 } }
          )
          .toArray()
      : Promise.resolve([]),
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1 } })
      .toArray()
      .catch(() => []),
  ]);
  const partyNameBySeq = new Map(
    partyRows.map((row) => [String(row.sequentialId), row.name] as const)
  );
  const partyLabel = (raw: string | null | undefined): string => {
    if (!raw || raw === "independent") return "Independent";
    return partyNameBySeq.get(String(raw)) ?? (/^\d+$/.test(String(raw)) ? "Independent" : raw);
  };
  const currentTurn = gameState?.currentTurn ?? 1;
  const alignment = await organizationAlignmentWithGovernment(
    db,
    org,
    constitution.governingLean
  ).catch(() => 0);
  const isLeaderViewer =
    viewerCharacter != null &&
    org.leadership.kind === "character" &&
    org.leadership.characterId?.equals(viewerCharacter._id) === true;
  const billOptions = bills.map((bill) => {
    const evaluation = evaluateOrgBillStance(org, bill);
    return {
      id: bill._id.toHexString(),
      title: displayDomesticCurrencyText(bill.title, "TER") ?? "Legislation",
      summary: displayDomesticCurrencyText(bill.summary, "TER") ?? "",
      status: bill.status,
      sponsorName: bill.sponsorName ?? "Sponsor not recorded",
      issues: inferIssueIdsFromBill(bill).map(issueName),
      stance: evaluation.stance,
      score: evaluation.score,
      relevant: evaluation.issueIds.length > 0,
    };
  });
  const sponsorIds = new Set<string>();
  for (const bill of bills) if (bill.sponsorId) sponsorIds.add(String(bill.sponsorId));
  for (const relationship of org.relationships ?? []) {
    if (relationship.subjectKind !== "party") sponsorIds.add(relationship.subjectId);
  }
  const sponsorObjectIds = [...sponsorIds]
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  const [sponsorCharacters, sponsorNpps] = sponsorObjectIds.length
    ? await Promise.all([
        charactersCollection(db)
          .find({ _id: { $in: sponsorObjectIds } }, { projection: { _id: 1, name: 1, party: 1 } })
          .toArray(),
        nppsCollection(db)
          .find({ _id: { $in: sponsorObjectIds } }, { projection: { _id: 1, name: 1, party: 1 } })
          .toArray(),
      ])
    : [[], []];
  const officialMap = new Map<
    string,
    {
      targetKind: "character" | "npp";
      targetId: string;
      name: string;
      party: string;
      role: string;
      relationshipScore: number;
    }
  >();
  for (const person of sponsorCharacters) {
    officialMap.set(`character:${person._id.toHexString()}`, {
      targetKind: "character",
      targetId: person._id.toHexString(),
      name: person.name,
      party: partyLabel(person.party ?? "independent"),
      role: "Legislator",
      relationshipScore:
        org.relationships?.find((row) => row.subjectId === person._id.toHexString())?.score ?? 0,
    });
  }
  for (const person of sponsorNpps) {
    officialMap.set(`npp:${person._id.toHexString()}`, {
      targetKind: "npp",
      targetId: person._id.toHexString(),
      name: person.name,
      party: partyLabel(person.party ?? "independent"),
      role: "Legislator",
      relationshipScore:
        org.relationships?.find((row) => row.subjectId === person._id.toHexString())?.score ?? 0,
    });
  }
  for (const relationship of org.relationships ?? []) {
    if (relationship.subjectKind === "party") continue;
    const key = `${relationship.subjectKind}:${relationship.subjectId}`;
    if (officialMap.has(key)) continue;
    officialMap.set(key, {
      targetKind: relationship.subjectKind,
      targetId: relationship.subjectId,
      name: relationship.subjectName ?? "Official",
      party: "Independent",
      role: "Established contact",
      relationshipScore: relationship.score,
    });
  }
  const officialOptions = [...officialMap.values()].sort(
    (left, right) => right.relationshipScore - left.relationshipScore
  );
  const members = memberships.map((row) => ({
    memberKind: row.memberKind,
    memberId: row.memberId.toHexString(),
    memberName: row.memberName,
    role: row.role,
    joinedTurn: row.joinedTurn,
    duesPaidTotal: row.duesPaidTotal,
    contributionTotal: row.contributionTotal,
    participationScore: row.participationScore,
  }));
  const candidateOptions = [
    ...members
      .filter((row) => row.memberKind === "character")
      .map((row) => ({
        targetKind: "character" as const,
        targetId: row.memberId,
        name: row.memberName,
        basis: `Active member (participation ${row.participationScore})`,
      })),
    ...officialOptions
      .filter((row) => row.relationshipScore >= 5)
      .map((row) => ({
        targetKind: row.targetKind,
        targetId: row.targetId,
        name: row.name,
        basis: `Relationship score ${row.relationshipScore}`,
      })),
  ].filter(
    (row, index, array) =>
      array.findIndex(
        (other) => other.targetKind === row.targetKind && other.targetId === row.targetId
      ) === index
  );
  const unionIds = nativeUnions.map((union) => union._id);
  const [campaigns, agreements] = unionIds.length
    ? await Promise.all([
        bargainingCampaignsCollection(db)
          .find(
            { unionId: { $in: unionIds }, status: { $in: ["negotiating", "dispute"] } },
            {
              projection: {
                _id: 1,
                unionId: 1,
                employerCorporationId: 1,
                sectorType: 1,
                status: 1,
                currentOffer: 1,
                escalationLevel: 1,
                startedAtTurn: 1,
              },
            }
          )
          .toArray(),
        collectiveAgreementsCollection(db)
          .find({ unionId: { $in: unionIds }, status: "active" })
          .sort({ expiresAtTurn: -1 })
          .limit(12)
          .toArray(),
      ])
    : [[], []];
  const outletByOrgId = new Map([[org._id.toHexString(), org]]);
  const editorialPostsThisTurn = posts.filter(
    (post) => post.newsKind === "editorial" && post.civilSocietyTurn === currentTurn
  ).length;
  const canAssumeLeadership =
    viewerCharacter != null &&
    viewerMembershipEligible(membership) &&
    org.status === "active" &&
    org.leadership.kind !== "character";
  const outletState = org.mediaProfile
    ? {
        ...org.mediaProfile,
        reach: (org.mediaProfile.reachRegionIds.length > 0
          ? org.mediaProfile.reachRegionIds
          : org.regionIds
        ).map((id) => stateNames.get(id) ?? id),
        editorialPostsThisTurn,
        allowedEditorialsThisTurn: Math.min(
          org.mediaProfile.editorialsPerTurn,
          constitution.pressRule.editorialCapPerTurn
        ),
        canPublishEditorial:
          org.status === "active" &&
          isLeaderViewer &&
          org.mediaProfile.editorialCapacity >= 25 &&
          editorialPostsThisTurn <
            Math.min(
              org.mediaProfile.editorialsPerTurn,
              constitution.pressRule.editorialCapPerTurn
            ) &&
          !(
            constitution.pressRule.licenseRequiredForEditorials &&
            org.mediaProfile.licenseStatus === "restricted"
          ),
        blockedReason:
          constitution.pressRule.licenseRequiredForEditorials &&
          org.mediaProfile.licenseStatus === "restricted"
            ? "A communications licence restriction blocks editorials under the operative press law."
            : null,
      }
    : null;
  const activeEventIds = new Set(
    events
      .filter((event) => event.status === "active" || event.status === "planned")
      .map((event) => event._id.toHexString())
  );
  return {
    currentTurn,
    currentYear: gameState?.currentYear ?? 2028,
    regions: [...stateNames.entries()].map(([id, name]) => ({ id, name })),
    organization: {
      id: org._id.toHexString(),
      slug: org.slug,
      canonicalId: org.canonicalId,
      name: org.name,
      shortName: org.shortName,
      category: org.category,
      categoryLabel: categoryLabel(org.category),
      description: org.description,
      constituencyLabel: org.constituencyLabel,
      regions: org.regionIds.map((id) => stateNames.get(id) ?? id),
      issueIds: org.issueIds,
      issues: org.issueIds.map(issueName),
      priorities: org.priorities.map((row) => ({
        issueId: row.issueId,
        name: issueName(row.issueId),
        salience: row.salience,
        direction: row.direction,
      })),
      status: org.status,
      leadership: {
        kind: org.leadership.kind,
        name:
          org.leadership.name ?? (org.leadership.kind === "vacant" ? "Seat vacant" : "Leadership"),
        title: org.leadership.title,
        sinceTurn: org.leadership.sinceTurn ?? null,
      },
      treasury: org.treasury,
      capacity: org.capacity,
      baseConstituents: org.baseConstituents,
      explicitMemberCount: org.explicitMemberCount,
      linkedSectorTypes: org.linkedSectorTypes,
      alignment: round1(alignment),
      restriction:
        org.restriction?.status === "active"
          ? {
              reason: org.restriction.reason,
              imposedTurn: org.restriction.imposedTurn,
              caseFiled: Boolean(org.restriction.caseId),
              reviewNote: constitution.civilRule.restrictionReviewable
                ? "The restriction is subject to judicial review under the operative constitutional order."
                : "No judicial review of this restriction is available under the operative constitutional order.",
            }
          : null,
    },
    viewer: viewerCharacter
      ? {
          characterId: viewerCharacter._id.toHexString(),
          name: viewerCharacter.name,
          actions: viewerCharacter.actions,
          membership: membership
            ? {
                role: membership.role,
                joinedTurn: membership.joinedTurn,
                duesPaidTotal: membership.duesPaidTotal,
                contributionTotal: membership.contributionTotal,
                participationScore: membership.participationScore,
              }
            : null,
          isLeader: isLeaderViewer,
          canAssumeLeadership,
          assumptions: canAssumeLeadership
            ? []
            : org.leadership.kind === "character"
              ? ["This organization already has a player leader."]
              : membership
                ? membership.participationScore < 4
                  ? ["Leadership requires at least 4 participation points."]
                  : []
                : ["Join the organization before standing for leadership."],
        }
      : null,
    membershipOptions: {
      joinable: org.category !== "union" && org.category !== "media" && org.status === "active",
      joinBlockedReason:
        org.category === "union"
          ? "Union membership and leadership run through the native union pages."
          : org.category === "media"
            ? "Media outlets accept contributions and reader support, not party-style membership."
            : org.status !== "active"
              ? "The organization is currently suspended."
              : null,
      dues:
        org.category === "union" || org.category === "media"
          ? 0
          : {
              employer_association: 2000,
              professional_association: 300,
              environmental: 100,
              civil_liberties: 100,
              agricultural: 150,
              regional_advocacy: 150,
              community: 50,
              civic_institution: 150,
              media: 0,
              union: 0,
            }[org.category],
      treasury: org.treasury,
    },
    members,
    advocacy: advocacy.map((row) => ({
      id: row._id.toHexString(),
      kind: row.kind,
      targetKind: row.targetKind,
      targetName: row.targetName,
      stance: row.stance,
      issueId: row.issueId,
      issueName: issueName(row.issueId),
      turn: row.turn,
      note: row.note,
      amount: row.amount,
      conditions: row.conditions,
      active: row.active,
      actorName: row.actorName,
      createdAt: row.createdAt.toISOString(),
    })),
    events: events.map((event) => ({
      ...serializeEvent(event),
      orgSlug: org.slug,
      regionNames: event.regionIds.map((id) => stateNames.get(id) ?? id),
    })),
    mediaPosts: posts.map((post) => serializeMediaPost(post as never, outletByOrgId, stateNames)),
    outletState,
    billOptions,
    officialOptions,
    candidateOptions,
    myCorporations: corporations.map((corp) => ({
      id: corp._id.toHexString(),
      name: corp.name,
      type: corp.type,
      liquidCapital: corp.liquidCapital,
    })),
    nativeUnions: nativeUnions.map((union) => ({
      id: union._id.toHexString(),
      name: union.name,
      sectorType: union.sectorType,
      approval: union.approval ?? 50,
      treasury: union.treasury ?? 0,
      duesPerWorkerAnnual: union.duesPerWorkerAnnual ?? 0,
      suspended: union.suspended === true,
      hasPlayerLeader:
        union.ownerType === "character" || (union.ownerType == null && union.ownerId != null),
      activeServices: union.activeServices ?? [],
    })),
    labourRelations: {
      campaigns: campaigns.map((campaign) => ({
        id: campaign._id.toHexString(),
        unionId: campaign.unionId.toHexString(),
        unionName:
          nativeUnions.find((union) => union._id.equals(campaign.unionId))?.name ?? "Union",
        sectorType: campaign.sectorType,
        status: campaign.status,
        currentOfferWage: campaign.currentOffer?.wageLevel ?? null,
        escalationLevel: campaign.escalationLevel ?? "none",
        startedAtTurn: campaign.startedAtTurn ?? null,
      })),
      agreements: agreements.map((agreement) => ({
        id: agreement._id.toHexString(),
        unionId: agreement.unionId.toHexString(),
        unionName:
          nativeUnions.find((union) => union._id.equals(agreement.unionId))?.name ?? "Union",
        sectorType: agreement.sectorType,
        wageLevel: agreement.wageLevel,
        status: agreement.status,
        expiresAtTurn: agreement.expiresAtTurn,
        sectorCount: agreement.sectorIds.length,
      })),
    },
    constitution: {
      civilLiberties: constitution.civilRule.mode,
      pressFreedom: constitution.pressRule.mode,
      civilSocietyNote: constitution.civilRule.note,
      pressNote: constitution.pressRule.note,
      permitRequiredForProtest: constitution.civilRule.permitRequiredForProtest,
      permitRequiredForCampaign: constitution.civilRule.permitRequiredForCampaign,
      registrationRequired: constitution.civilRule.registrationRequired,
      suspensionAuthority: constitution.civilRule.suspensionAuthority,
      restrictionReviewable: constitution.civilRule.restrictionReviewable,
    },
    activeEventCount: activeEventIds.size,
  };
}

function viewerMembershipEligible(membership: CivilSocietyMembership | null): boolean {
  return membership != null && (membership.participationScore ?? 0) >= 4;
}

export async function loadRecentOutletMedia(db: Db, limit = 14) {
  const [posts, outlets, stateNames] = await Promise.all([
    newsPostsCollection<
      NewsPost & {
        newsKind?: "report" | "editorial";
        organizationId?: ObjectId;
        organizationSlug?: string;
        sourceName?: string;
        sourceOwnership?: string;
        editorialStance?: number;
        civilSocietyTurn?: number;
        regionIds?: string[];
      }
    >(db)
      .find({ newsKind: { $in: ["report", "editorial"] } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray(),
    civilSocietyOrganizationsCollection<CivilSocietyOrganization>(db)
      .find({ countryId: "TER", category: "media" })
      .toArray(),
    loadStateNames(db),
  ]);
  const outletByOrgId = new Map(outlets.map((outlet) => [outlet._id.toHexString(), outlet]));
  return posts.map((post) => serializeMediaPost(post, outletByOrgId, stateNames));
}
