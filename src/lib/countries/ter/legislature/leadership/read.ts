import { ObjectId, type Db } from "mongodb";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { terenaAssemblyLeadershipElectionsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipElections";
import { terenaAssemblyLeadershipTermsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipTerms";
import { terenaLeadershipPermissions, type TerenaLeadershipPermissions } from "./rules";
import {
  loadTerenaAssemblyDelegation,
  representedTerenaParties,
  terenaLeadershipOfficeLabel,
  type TerenaDelegationMember,
} from "./host";
import type {
  TerenaLeadershipCandidate,
  TerenaLeadershipElection,
  TerenaLeadershipElectionStatus,
  TerenaLeadershipOffice,
  TerenaLeadershipTerm,
  TerenaLeadershipTermEndReason,
} from "./types";

function profileHref(isNPP: boolean, sequentialId: number | null, id: ObjectId): string {
  if (sequentialId != null) {
    return isNPP ? `/politicians/npp/${sequentialId}` : `/character/${sequentialId}`;
  }
  return isNPP ? `/politicians/npp/${id.toHexString()}` : `/character/${id.toHexString()}`;
}

function activeRoundOf(election: TerenaLeadershipElection): 1 | 2 {
  return (election.runoffEndsTurn ?? null) != null ? 2 : 1;
}

function roundEndOf(election: TerenaLeadershipElection, round: 1 | 2): number {
  return round === 2
    ? (election.runoffEndsTurn ?? election.votingEndsTurn)
    : election.votingEndsTurn;
}

export interface TerenaLeadershipReadModel {
  currentTurn: number;
  parties: Array<{
    party: string;
    partyName: string;
    partyColor: string;
    seats: number;
    floorLeader: LeaderView | null;
    whip: LeaderView | null;
    permissions: Record<TerenaLeadershipOffice, TerenaLeadershipPermissions>;
    contests: ContestView[];
  }>;
  recentElections: ContestView[];
  history: TermView[];
  viewer: {
    identity: string | null;
    party: string | null;
    seated: boolean;
    canNominate: Array<{ electionId: string; office: TerenaLeadershipOffice }>;
  };
}

export interface LeaderView {
  office: TerenaLeadershipOffice;
  officeLabel: string;
  identity: string;
  name: string;
  isNPP: boolean;
  party: string;
  partyName: string;
  partyColor: string;
  avatarUrl: string | null;
  sequentialId: number | null;
  profileHref: string;
  electedTurn: number;
  termCycle: number;
  source: TerenaLeadershipTerm["source"];
  termId: string;
}

export interface ContestCandidateView {
  id: string;
  identity: string;
  name: string;
  isNPP: boolean;
  avatarUrl: string | null;
  sequentialId: number | null;
  profileHref: string;
  nominatedBy: TerenaLeadershipCandidate["nominatedBy"];
  votes: number;
  isViewer: boolean;
}

export interface ContestView {
  electionId: string;
  party: string;
  partyName: string;
  partyColor: string;
  office: TerenaLeadershipOffice;
  officeLabel: string;
  reason: TerenaLeadershipElection["reason"];
  status: TerenaLeadershipElectionStatus;
  cycle: number;
  openedTurn: number;
  nominationEndsTurn: number;
  votingEndsTurn: number;
  round: 1 | 2;
  roundEndsTurn: number;
  candidates: ContestCandidateView[];
  ballotsCast: number;
  quorum: number;
  delegationSeats: number;
  winnerIdentity: string | null;
  winnerName: string | null;
  completedTurn: number | null;
  viewerHasVoted: boolean;
  viewerBallotCandidateId: string | null;
}

export interface TermView {
  termId: string;
  party: string;
  partyName: string;
  office: TerenaLeadershipOffice;
  officeLabel: string;
  holderIdentity: string;
  holderName: string;
  isNPP: boolean;
  profileHref: string | null;
  electedTurn: number;
  endedTurn: number | null;
  endedReason: TerenaLeadershipTermEndReason | null;
  termCycle: number;
  source: TerenaLeadershipTerm["source"];
}

function termHolderView(
  term: TerenaLeadershipTerm,
  member: TerenaDelegationMember | undefined
): LeaderView {
  const partyColor = member?.partyColor ?? "#607086";
  const personId = term.nppId ?? term.characterId ?? new ObjectId("000000000000000000000000");
  return {
    office: term.office,
    officeLabel: terenaLeadershipOfficeLabel(term.office),
    identity: term.holderIdentity,
    name: term.holderName,
    isNPP: term.isNPP,
    party: term.party,
    partyName: term.partyName,
    partyColor,
    avatarUrl: member?.avatarUrl ?? null,
    sequentialId: member?.sequentialId ?? null,
    profileHref: member?.profileHref ?? profileHref(term.isNPP, null, personId),
    electedTurn: term.electedTurn,
    termCycle: term.cycle,
    source: term.source,
    termId: term._id.toHexString(),
  };
}

function contestView(
  election: TerenaLeadershipElection,
  input: {
    party: { partyColor: string; seats: number };
    viewerIdentity: string | null;
    byIdentity: Map<string, TerenaDelegationMember>;
  }
): ContestView {
  const round = activeRoundOf(election);
  const roundEndsTurn = roundEndOf(election, round);
  const votes: Record<string, number> = {};
  for (const [identity, ballot] of Object.entries(election.ballots)) {
    const member = input.byIdentity.get(identity);
    if (!member) continue;
    votes[ballot.candidateId] = (votes[ballot.candidateId] ?? 0) + 1;
  }
  return {
    electionId: election._id.toHexString(),
    party: election.party,
    partyName: election.partyName,
    partyColor: input.party.partyColor,
    office: election.office,
    officeLabel: terenaLeadershipOfficeLabel(election.office),
    reason: election.reason,
    status: election.status,
    cycle: election.cycle,
    openedTurn: election.openedTurn,
    nominationEndsTurn: election.nominationEndsTurn,
    votingEndsTurn: election.votingEndsTurn,
    round,
    roundEndsTurn,
    candidates: election.candidates.map((candidate) => {
      const member = input.byIdentity.get(candidate.identity);
      const id = candidate._id.toHexString();
      return {
        id,
        identity: candidate.identity,
        name: candidate.name,
        isNPP: candidate.isNPP,
        avatarUrl: candidate.avatarUrl ?? member?.avatarUrl ?? null,
        sequentialId: candidate.sequentialId ?? member?.sequentialId ?? null,
        profileHref:
          member?.profileHref ??
          profileHref(
            candidate.isNPP,
            candidate.sequentialId ?? null,
            candidate.nppId ?? candidate.characterId ?? candidate._id
          ),
        nominatedBy: candidate.nominatedBy,
        votes: votes[id] ?? 0,
        isViewer: input.viewerIdentity != null && candidate.identity === input.viewerIdentity,
      };
    }),
    ballotsCast: election.ballots ? Object.keys(election.ballots).length : 0,
    quorum: Math.floor(Math.max(0, input.party.seats) / 2) + 1,
    delegationSeats: input.party.seats,
    winnerIdentity: election.winnerIdentity ?? null,
    winnerName: election.winnerName ?? null,
    completedTurn: election.completedTurn ?? null,
    viewerHasVoted:
      input.viewerIdentity != null && Boolean(election.ballots?.[input.viewerIdentity]),
    viewerBallotCandidateId:
      input.viewerIdentity != null
        ? (election.ballots?.[input.viewerIdentity]?.candidateId ?? null)
        : null,
  };
}

export async function readTerenaAssemblyLeadership(
  db: Db,
  input: { currentTurn: number; viewerCharacterId?: ObjectId | null }
): Promise<TerenaLeadershipReadModel> {
  const [{ members }, terms, elections, viewerCharacter] = await Promise.all([
    loadTerenaAssemblyDelegation(db),
    terenaAssemblyLeadershipTermsCollection(db)
      .find({ countryId: "TER" })
      .sort({ endedTurn: -1, electedTurn: -1, _id: -1 })
      .limit(300)
      .toArray(),
    terenaAssemblyLeadershipElectionsCollection(db)
      .find({ countryId: "TER" })
      .sort({ openedTurn: -1, _id: -1 })
      .limit(60)
      .toArray(),
    input.viewerCharacterId
      ? charactersCollection(db).findOne(
          { _id: input.viewerCharacterId, countryId: "TER" },
          { projection: { _id: 1 } }
        )
      : Promise.resolve(null),
  ]);
  const byIdentity = new Map(members.map((member) => [member.identity, member]));
  const viewerIdentity = viewerCharacter ? `player:${viewerCharacter._id.toHexString()}` : null;
  const viewerMember = viewerIdentity ? byIdentity.get(viewerIdentity) : undefined;
  const parties = representedTerenaParties(members);
  const activeTerms = terms.filter((term) => term.endedTurn == null);
  const partyViews = parties.map((party) => {
    const floorLeaderTerm = activeTerms.find(
      (term) => term.party === party.party && term.office === "floorLeader"
    );
    const whipTerm = activeTerms.find(
      (term) => term.party === party.party && term.office === "whip"
    );
    const contests = elections
      .filter(
        (election) =>
          election.party === party.party &&
          (election.status === "nominating" || election.status === "voting")
      )
      .map((election) => contestView(election, { party, viewerIdentity, byIdentity }));
    return {
      party: party.party,
      partyName: party.partyName,
      partyColor: party.partyColor,
      seats: party.seats,
      floorLeader: floorLeaderTerm
        ? termHolderView(floorLeaderTerm, byIdentity.get(floorLeaderTerm.holderIdentity))
        : null,
      whip: whipTerm ? termHolderView(whipTerm, byIdentity.get(whipTerm.holderIdentity)) : null,
      permissions: {
        floorLeader: terenaLeadershipPermissions("floorLeader"),
        whip: terenaLeadershipPermissions("whip"),
      },
      contests,
    };
  });
  const recentElections = elections
    .filter((election) => election.status === "completed" || election.status === "cancelled")
    .map((election) => {
      const party = parties.find((row) => row.party === election.party) ?? {
        partyColor: "#607086",
        seats: 0,
      };
      return contestView(election, { party, viewerIdentity, byIdentity });
    });
  const canNominate: Array<{ electionId: string; office: TerenaLeadershipOffice }> = [];
  if (viewerMember) {
    for (const election of elections) {
      if (
        election.status === "nominating" &&
        election.party === viewerMember.party &&
        !election.candidates.some((candidate) => candidate.identity === viewerMember.identity)
      ) {
        canNominate.push({ electionId: election._id.toHexString(), office: election.office });
      }
    }
  }
  return {
    currentTurn: input.currentTurn,
    parties: partyViews,
    recentElections,
    history: terms.slice(0, 100).map((term) => {
      const member = byIdentity.get(term.holderIdentity);
      return {
        termId: term._id.toHexString(),
        party: term.party,
        partyName: term.partyName,
        office: term.office,
        officeLabel: terenaLeadershipOfficeLabel(term.office),
        holderIdentity: term.holderIdentity,
        holderName: term.holderName,
        isNPP: term.isNPP,
        profileHref: member?.profileHref ?? null,
        electedTurn: term.electedTurn,
        endedTurn: term.endedTurn,
        endedReason: term.endedReason,
        termCycle: term.cycle,
        source: term.source,
      } satisfies TermView;
    }),
    viewer: {
      identity: viewerIdentity,
      party: viewerMember?.party ?? null,
      seated: Boolean(viewerMember),
      canNominate,
    },
  };
}
