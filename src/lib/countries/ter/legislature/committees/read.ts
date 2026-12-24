import { ObjectId, type Db } from "mongodb";
import { billsCollection } from "@/lib/db/repositories/bills";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { terenaAssemblyCommitteesCollection } from "@/lib/db/repositories/terenaAssemblyCommittees";
import {
  TERENA_ASSEMBLY_COMMITTEES,
  TERENA_COMMITTEE_IDS,
  committeeForBill,
  committeeRecommendationLabel,
  planCommitteeMemberships,
  tallyCommitteeRecommendations,
  type TerenaCommitteeId,
  type TerenaCommitteeRecommendation,
} from "./rules";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import {
  loadTerenaAssemblyRoster,
  type TerenaCommitteeAssignmentRequest,
  type TerenaCommitteeAssignmentSource,
  type TerenaCommitteeAssignmentWindow,
  type TerenaCommitteeDocument,
  type TerenaCommitteeMember,
  type TerenaCommitteeOversightRecord,
  type TerenaCommitteeReviewRecord,
} from "./host";

export interface TerenaCommitteeReviewView {
  memberId: string;
  memberName: string;
  party: string;
  partyName: string;
  recommendation: TerenaCommitteeRecommendation;
  recommendationLabel: string;
  note: string;
  amendment?: { title: string; text: string };
  recordedAtTurn: number;
}

export interface TerenaCommitteeBillReviewView {
  billId: string;
  billTitle: string;
  report: {
    status: "pending" | "reported";
    recommendation: TerenaCommitteeRecommendation;
    recommendationLabel: string;
    recorded: number;
    quorum: number;
    counts: Record<TerenaCommitteeRecommendation, number>;
  };
  reviews: TerenaCommitteeReviewView[];
}

export interface TerenaCommitteeChairElectionView {
  id: string;
  status: "open" | "completed";
  openedTurn: number;
  closesTurn: number;
  candidates: Array<{
    memberId: string;
    name: string;
    party: string;
    partyName: string;
    nominatedBy: "party" | "self";
  }>;
  ballotsCast: number;
  counts: Record<string, number>;
  winnerMemberId: string | null;
  winnerName: string | null;
  viewerBallotCandidateId: string | null;
}

export interface TerenaCommitteePartyGroup {
  party: string;
  partyName: string;
  partyColor: string;
  seats: number;
  members: Array<{
    memberId: string;
    name: string;
    sequentialId: number | null;
    isNPP: boolean;
    avatarUrl: string | null;
    constituencyId: string | null;
  }>;
}

export interface TerenaCommitteeView {
  id: TerenaCommitteeId;
  name: string;
  shortName: string;
  description: string;
  termCycle: number;
  chair: {
    memberId: string;
    name: string;
    party: string;
    partyName: string;
    sinceTurn: number;
    avatarUrl: string | null;
  } | null;
  chairHistory: Array<{
    memberId: string;
    name: string;
    partyName: string;
    sinceTurn: number;
    endedTurn?: number;
    endedReason?: string;
  }>;
  chairElection: TerenaCommitteeChairElectionView | null;
  assignmentWindow: TerenaCommitteeAssignmentWindow | null;
  assignmentRequests: TerenaCommitteeAssignmentRequest[];
  termArchive: Array<{
    termCycle: number;
    archivedTurn: number;
    memberCount: number;
    chairName: string | null;
  }>;
  members: Array<{
    memberId: string;
    name: string;
    party: string;
    partyName: string;
    partyColor: string;
    isNPP: boolean;
    sequentialId: number | null;
    avatarUrl: string | null;
    constituencyId: string | null;
    source: TerenaCommitteeAssignmentSource;
  }>;
  partyGroups: TerenaCommitteePartyGroup[];
  reviews: TerenaCommitteeBillReviewView[];
  oversight: Array<{
    id: string;
    question: string;
    targetOffice: string;
    askedBy: string;
    askedByName: string;
    askedByParty: string;
    askedAtTurn: number;
    status: "open" | "answered";
    answer?: string;
    answeredByName?: string;
    answeredAtTurn?: number;
  }>;
}

export interface TerenaCommitteesReadModel {
  currentTurn: number;
  committees: TerenaCommitteeView[];
  openBills: Array<{
    id: string;
    title: string;
    status: string;
    category: string | null;
    committeeId: TerenaCommitteeId | null;
  }>;
  viewer: {
    memberId: string | null;
    committees: TerenaCommitteeId[];
    canActAsMember: boolean;
    canAnswerOversight: boolean;
    seatedMember: boolean;
    floorLeaderParties: string[];
  };
  eligibleMembers: Array<{
    memberId: string;
    name: string;
    party: string;
    partyName: string;
    sequentialId: number | null;
    isNPP: boolean;
  }>;
}

function partyGroupsOf(members: readonly TerenaCommitteeMember[]): TerenaCommitteePartyGroup[] {
  const groups = new Map<string, TerenaCommitteePartyGroup>();
  for (const member of members) {
    const group = groups.get(member.party) ?? {
      party: member.party,
      partyName: member.partyName,
      partyColor: member.partyColor,
      seats: 0,
      members: [],
    };
    group.seats += 1;
    group.members.push({
      memberId: member.memberId,
      name: member.name,
      sequentialId: member.sequentialId ?? null,
      isNPP: member.isNPP,
      avatarUrl: member.avatarUrl ?? null,
      constituencyId: member.constituencyId ?? null,
    });
    groups.set(member.party, group);
  }
  return Array.from(groups.values()).sort(
    (a, b) => b.seats - a.seats || a.partyName.localeCompare(b.partyName)
  );
}

function latestReviewsByBill(
  reviews: readonly TerenaCommitteeReviewRecord[],
  memberIds: readonly string[],
  partyNameOf: (party: string) => string
): TerenaCommitteeBillReviewView[] {
  const byBill = new Map<string, Map<string, TerenaCommitteeReviewRecord>>();
  for (const review of reviews) {
    const perMember = byBill.get(review.billId) ?? new Map<string, TerenaCommitteeReviewRecord>();
    const prior = perMember.get(review.memberId);
    if (!prior || prior.recordedAtTurn <= review.recordedAtTurn) {
      perMember.set(review.memberId, review);
    }
    byBill.set(review.billId, perMember);
  }
  return Array.from(byBill.entries())
    .map(([billId, perMember]) => {
      const rows = Array.from(perMember.values()).sort(
        (a, b) => a.recordedAtTurn - b.recordedAtTurn || a.memberName.localeCompare(b.memberName)
      );
      const report = tallyCommitteeRecommendations(
        rows.map((row) => ({
          memberId: row.memberId,
          recommendation: row.recommendation,
          recordedAtTurn: row.recordedAtTurn,
        })),
        memberIds
      );
      return {
        billId,
        billTitle: rows[0]?.billTitle ?? "Bill",
        report: {
          ...report,
          recommendationLabel: committeeRecommendationLabel(report.recommendation),
        },
        reviews: rows.map((row) => ({
          memberId: row.memberId,
          memberName: row.memberName,
          party: row.party,
          partyName: partyNameOf(row.party),
          recommendation: row.recommendation,
          recommendationLabel: committeeRecommendationLabel(row.recommendation),
          note: row.note,
          ...(row.amendment ? { amendment: row.amendment } : {}),
          recordedAtTurn: row.recordedAtTurn,
        })),
      };
    })
    .sort((a, b) => {
      const aTurn = Math.max(...a.reviews.map((row) => row.recordedAtTurn), 0);
      const bTurn = Math.max(...b.reviews.map((row) => row.recordedAtTurn), 0);
      return bTurn - aTurn || a.billTitle.localeCompare(b.billTitle);
    });
}

function viewOfDocument(
  doc: TerenaCommitteeDocument,
  definition: (typeof TERENA_ASSEMBLY_COMMITTEES)[number],
  viewerMemberId: string | null,
  partyNameBySeq: ReadonlyMap<string, string>
): TerenaCommitteeView {
  const election = doc.chairElection;
  const viewerBallot = viewerMemberId ? election?.ballots[viewerMemberId] : undefined;
  const partyNameById = new Map(doc.members.map((member) => [member.party, member.partyName]));
  const partyNameOf = (party: string) =>
    partyNameById.get(party) ??
    partyNameBySeq.get(party) ??
    (party === "independent" ? "Independent" : party);
  return {
    id: definition.id,
    name: definition.name,
    shortName: definition.shortName,
    description: definition.description,
    termCycle: doc.termCycle,
    chair: doc.chair
      ? {
          memberId: doc.chair.memberId,
          name: doc.chair.name,
          party: doc.chair.party,
          partyName: doc.chair.partyName,
          sinceTurn: doc.chair.sinceTurn,
          avatarUrl:
            doc.members.find((member) => member.memberId === doc.chair?.memberId)?.avatarUrl ??
            null,
        }
      : null,
    chairHistory: doc.chairHistory
      .slice(-8)
      .reverse()
      .map((row) => ({
        memberId: row.memberId,
        name: row.name,
        partyName: row.partyName,
        sinceTurn: row.sinceTurn,
        ...(row.endedTurn != null ? { endedTurn: row.endedTurn } : {}),
        ...(row.endedReason ? { endedReason: row.endedReason } : {}),
      })),
    chairElection: election
      ? {
          id: election.id,
          status: election.status,
          openedTurn: election.openedTurn,
          closesTurn: election.closesTurn,
          candidates: election.candidates,
          ballotsCast: Object.keys(election.ballots).length,
          counts: election.winnerMemberId
            ? Object.fromEntries(
                election.candidates.map((candidate) => [
                  candidate.memberId,
                  Object.values(election.ballots).filter(
                    (ballot) => ballot.candidateId === candidate.memberId
                  ).length,
                ])
              )
            : {},
          winnerMemberId: election.winnerMemberId ?? null,
          winnerName: election.winnerName ?? null,
          viewerBallotCandidateId: viewerBallot?.candidateId ?? null,
        }
      : null,
    assignmentWindow: doc.assignmentWindow ?? null,
    assignmentRequests: (doc.assignmentRequests ?? []).slice(-40),
    termArchive: (doc.termArchive ?? []).map((term) => ({
      termCycle: term.termCycle,
      archivedTurn: term.archivedTurn,
      memberCount: term.members.length,
      chairName: term.chair?.name ?? null,
    })),
    members: doc.members.map((member) => ({
      memberId: member.memberId,
      name: member.name,
      party: member.party,
      partyName: member.partyName,
      partyColor: member.partyColor,
      isNPP: member.isNPP,
      sequentialId: member.sequentialId ?? null,
      avatarUrl: member.avatarUrl ?? null,
      constituencyId: member.constituencyId ?? null,
      source: member.source ?? "preserved",
    })),
    partyGroups: partyGroupsOf(doc.members),
    reviews: latestReviewsByBill(
      doc.reviews,
      doc.members.map((member) => member.memberId),
      partyNameOf
    ),
    oversight: doc.oversight
      .slice(-20)
      .reverse()
      .map((row: TerenaCommitteeOversightRecord) => ({
        id: row.id,
        question: row.question,
        targetOffice: row.targetOffice,
        askedBy: row.askedBy,
        askedByName: row.askedByName,
        askedByParty: row.askedByParty,
        askedAtTurn: row.askedAtTurn,
        status: row.status,
        ...(row.answer ? { answer: row.answer } : {}),
        ...(row.answeredByName ? { answeredByName: row.answeredByName } : {}),
        ...(row.answeredAtTurn != null ? { answeredAtTurn: row.answeredAtTurn } : {}),
      })),
  };
}

/** Public read model for the committee directory, records and viewer actions. */
export async function readTerenaCommittees(
  db: Db,
  input: { currentTurn?: number; viewerCharacterId?: ObjectId | null } = {}
): Promise<TerenaCommitteesReadModel> {
  const currentTurn = input.currentTurn ?? 0;
  const viewerCharacterId = input.viewerCharacterId ?? null;
  const viewerMemberId = viewerCharacterId ? `player:${viewerCharacterId.toHexString()}` : null;
  const [docs, roster, bills, cabinetRole, electedRole, leaderTerms, partyRows] = await Promise.all(
    [
      terenaAssemblyCommitteesCollection<TerenaCommitteeDocument>(db)
        .find({ _id: { $in: [...TERENA_COMMITTEE_IDS] } })
        .toArray(),
      loadTerenaAssemblyRoster(db),
      billsCollection(db)
        .find(
          { countryId: "TER", status: { $in: ["proposed", "active", "active_both"] } },
          { projection: { title: 1, summary: 1, category: 1, status: 1, proposedAt: 1 } }
        )
        .sort({ proposedAt: -1, _id: 1 })
        .limit(40)
        .toArray(),
      viewerCharacterId
        ? cabinetMembersCollection(db).findOne({
            countryId: "TER",
            characterId: viewerCharacterId,
          })
        : Promise.resolve(null),
      viewerCharacterId
        ? electedOfficialsCollection(db).findOne({
            countryId: "TER",
            characterId: viewerCharacterId,
            isNPP: { $ne: true },
            officeType: { $in: ["president", "vicePresident", "primeMinister"] },
          })
        : Promise.resolve(null),
      viewerMemberId
        ? terenaAssemblyLeadershipTermsCollection(db)
            .find({
              countryId: "TER",
              office: "floorLeader",
              holderIdentity: viewerMemberId,
              endedTurn: null,
            })
            .toArray()
        : Promise.resolve([]),
      politicalPartiesCollection(db)
        .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1 } })
        .toArray(),
    ]
  );
  const partyNameBySeq = new Map(
    partyRows.map((row) => [String(row.sequentialId), row.name] as const)
  );
  const docById = new Map(docs.map((doc) => [doc._id, doc]));
  const fallbackPlan =
    docs.length === 0 && roster.members.length > 0
      ? planCommitteeMemberships(
          roster.members.map((member) => ({ memberId: member.memberId, party: member.party })),
          { termCycle: roster.termCycle }
        )
      : null;
  const memberById = new Map(roster.members.map((member) => [member.memberId, member]));
  const committees = TERENA_ASSEMBLY_COMMITTEES.map((definition) => {
    const doc = docById.get(definition.id);
    if (doc) return viewOfDocument(doc, definition, viewerMemberId, partyNameBySeq);
    const members = (fallbackPlan?.[definition.id] ?? [])
      .map((memberId) => memberById.get(memberId))
      .filter((member): member is TerenaCommitteeMember => Boolean(member));
    const fallback: TerenaCommitteeDocument = {
      _id: definition.id,
      committeeId: definition.id,
      name: definition.name,
      termCycle: roster.termCycle,
      members,
      chair: null,
      chairElection: null,
      chairHistory: [],
      reviews: [],
      oversight: [],
      createdAt: new Date(0),
      updatedAt: new Date(0),
    };
    return viewOfDocument(fallback, definition, viewerMemberId, partyNameBySeq);
  });
  const viewerCommittees = viewerMemberId
    ? committees
        .filter((committee) =>
          committee.members.some((member) => member.memberId === viewerMemberId)
        )
        .map((committee) => committee.id)
    : [];
  return {
    currentTurn,
    committees,
    openBills: bills.map((bill) => ({
      id: bill._id.toHexString(),
      title: bill.title,
      status: bill.status,
      category: bill.category ?? null,
      committeeId: committeeForBill(bill),
    })),
    viewer: {
      memberId: viewerMemberId,
      committees: viewerCommittees,
      canActAsMember: viewerCommittees.length > 0,
      canAnswerOversight: Boolean(cabinetRole || electedRole),
      seatedMember: Boolean(viewerMemberId && memberById.has(viewerMemberId)),
      floorLeaderParties: leaderTerms.map((term) => term.party),
    },
    eligibleMembers: roster.members.map((member) => ({
      memberId: member.memberId,
      name: member.name,
      party: member.party,
      partyName: member.partyName,
      sequentialId: member.sequentialId ?? null,
      isNPP: member.isNPP,
    })),
  };
}
