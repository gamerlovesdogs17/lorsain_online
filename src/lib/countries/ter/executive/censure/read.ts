/**
 * Terena ministerial censure read model: cabinet seats, open motions, live
 * tallies, viewer voting eligibility and certified history.
 */
import type { Db, ObjectId } from "mongodb";
import type {
  TerenaCensureCertification,
  TerenaCensureChoice,
  TerenaCensureMotion,
  TerenaCensureStatus,
  TerenaCensureTally,
} from "@/lib/db/types/terenaCensure";
import { terenaCensureMotionsCollection } from "@/lib/db/repositories/terenaCensureMotions";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { TER_CABINET_POSITIONS } from "../../cabinet/positions";
import { loadTerenaAssemblyRoster, targetSnapshotOf } from "./shared";
import { tallyTerenaCensureVotes } from "./rules";

export interface TerenaCensureTallyRead {
  totalSeats: number;
  seatsFor: number;
  seatsAgainst: number;
  seatsAbstain: number;
  seatsNotVoting: number;
  seatsRequired: number;
  thresholdMet: boolean;
  eligibleVoters: number;
  votesCast: number;
  ballotsFor: number;
  ballotsAgainst: number;
  ballotsAbstain: number;
}

export interface TerenaCensureVoteRead {
  identity: string;
  voterKind: "human" | "npp";
  voterName: string;
  party: string | null;
  partyName: string | null;
  choice: TerenaCensureChoice;
  seats: number;
  castTurn: number;
}

export interface TerenaCensureMotionRead {
  id: string;
  status: TerenaCensureStatus;
  target: {
    cabinetMemberId: string;
    positionId: string;
    positionName: string;
    holderKind: "character" | "npp";
    holderName: string;
    party: string | null;
    partyName: string | null;
  };
  filedByCharacterId: string;
  filedByName: string;
  filedByParty: string | null;
  filedByPartyName: string | null;
  filedTurn: number;
  statement: string | null;
  debateEndsTurn: number;
  votingStartsTurn: number;
  votingEndsTurn: number;
  votes: TerenaCensureVoteRead[];
  tally: TerenaCensureTallyRead;
  certification: TerenaCensureCertification | null;
  retryAfterTurn: number | null;
  cancelReason: string | null;
  resolvedTurn: number | null;
  resolvedAt: string | null;
  viewerVote: TerenaCensureChoice | null;
}

export interface TerenaCensureCabinetSeatRead {
  positionId: string;
  positionName: string;
  order: number;
  vacant: boolean;
  cabinetMemberId: string | null;
  holderKind: "character" | "npp" | null;
  holderName: string | null;
  party: string | null;
  partyName: string | null;
  appointedAt: string | null;
  openMotionId: string | null;
}

export interface TerenaCensureViewerRead {
  characterId: string | null;
  name: string | null;
  isAssemblyMember: boolean;
  seatsHeld: number;
  party: string | null;
  partyName: string | null;
  canFile: boolean;
  canVote: boolean;
}

export interface TerenaCensureReadModel {
  currentTurn: number;
  thresholdPercent: number;
  viewer: TerenaCensureViewerRead;
  cabinet: TerenaCensureCabinetSeatRead[];
  activeMotions: TerenaCensureMotionRead[];
  history: TerenaCensureMotionRead[];
}

function tallyRead(tally: TerenaCensureTally): TerenaCensureTallyRead {
  return {
    totalSeats: tally.totalSeats,
    seatsFor: tally.seatsFor,
    seatsAgainst: tally.seatsAgainst,
    seatsAbstain: tally.seatsAbstain,
    seatsNotVoting: tally.seatsNotVoting,
    seatsRequired: tally.seatsRequired,
    thresholdMet: tally.thresholdMet,
    eligibleVoters: tally.eligibleVoters,
    votesCast: tally.votesCast,
    ballotsFor: tally.ballotsFor,
    ballotsAgainst: tally.ballotsAgainst,
    ballotsAbstain: tally.ballotsAbstain,
  };
}

export async function readTerenaCensure(
  db: Db,
  input: { viewerCharacterId: ObjectId | null; currentTurn: number }
): Promise<TerenaCensureReadModel> {
  const [roster, motions, cabinetMembers, parties] = await Promise.all([
    loadTerenaAssemblyRoster(db),
    terenaCensureMotionsCollection(db)
      .find({ countryId: "TER" })
      .sort({ filedTurn: -1, _id: -1 })
      .limit(120)
      .toArray(),
    cabinetMembersCollection(db).find({ countryId: "TER" }).toArray(),
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1 } })
      .toArray(),
  ]);
  const partyNameById = new Map<string, string>();
  for (const party of parties) {
    if (typeof party.sequentialId === "number" && party.name)
      partyNameById.set(String(party.sequentialId), party.name);
  }
  const partyName = (party: string | null | undefined): string | null => {
    if (!party) return null;
    if (party === "independent") return "Independent";
    return partyNameById.get(party) ?? party;
  };

  const viewerKey = input.viewerCharacterId
    ? `player:${input.viewerCharacterId.toHexString()}`
    : null;
  const viewerBloc = viewerKey ? roster.byIdentity.get(viewerKey) : undefined;
  const viewerEligible =
    !!viewerBloc && viewerBloc.kind === "human" && viewerBloc.eligibleSeats >= 1;
  const viewer: TerenaCensureViewerRead = {
    characterId: input.viewerCharacterId ? input.viewerCharacterId.toHexString() : null,
    name: viewerBloc?.name ?? null,
    isAssemblyMember: viewerEligible,
    seatsHeld: viewerEligible && viewerBloc ? viewerBloc.seats : 0,
    party: viewerBloc?.party ?? null,
    partyName: viewerBloc ? partyName(viewerBloc.party) : null,
    canFile: viewerEligible,
    canVote: viewerEligible,
  };

  const openMotionByPosition = new Map<string, string>();
  for (const motion of motions) {
    if (motion.status === "debating" || motion.status === "voting") {
      if (!openMotionByPosition.has(motion.target.positionId)) {
        openMotionByPosition.set(motion.target.positionId, motion._id.toHexString());
      }
    }
  }
  const memberByPosition = new Map(cabinetMembers.map((member) => [member.positionId, member]));
  const cabinet: TerenaCensureCabinetSeatRead[] = [...TER_CABINET_POSITIONS]
    .sort((a, b) => a.order - b.order)
    .map((position) => {
      const member = memberByPosition.get(position.id);
      if (!member) {
        return {
          positionId: position.id,
          positionName: position.name,
          order: position.order,
          vacant: true,
          cabinetMemberId: null,
          holderKind: null,
          holderName: null,
          party: null,
          partyName: null,
          appointedAt: null,
          openMotionId: null,
        };
      }
      const snapshot = targetSnapshotOf(member);
      return {
        positionId: position.id,
        positionName: position.name,
        order: position.order,
        vacant: false,
        cabinetMemberId: member._id.toHexString(),
        holderKind: snapshot.holderKind,
        holderName: member.characterName,
        party: member.party ?? null,
        partyName: partyName(member.party),
        appointedAt: member.appointedAt ? member.appointedAt.toISOString() : null,
        openMotionId: openMotionByPosition.get(position.id) ?? null,
      };
    });

  const toRead = (motion: TerenaCensureMotion): TerenaCensureMotionRead => {
    const live = tallyTerenaCensureVotes({
      voterSeats: roster.voterSeats,
      votes: motion.votes ?? {},
    });
    const tally = motion.tally ? tallyRead(motion.tally) : live;
    const votes: TerenaCensureVoteRead[] = Object.entries(motion.votes ?? {})
      .map(([identity, vote]) => ({
        identity,
        voterKind: vote.voterKind,
        voterName: vote.voterName,
        party: vote.party ?? null,
        partyName: partyName(vote.party),
        choice: vote.choice,
        seats: vote.seats,
        castTurn: vote.castTurn,
      }))
      .sort((a, b) => b.seats - a.seats || a.voterName.localeCompare(b.voterName));
    return {
      id: motion._id.toHexString(),
      status: motion.status,
      target: {
        cabinetMemberId: motion.target.cabinetMemberId.toHexString(),
        positionId: motion.target.positionId,
        positionName: motion.target.positionName,
        holderKind: motion.target.holderKind,
        holderName: motion.target.holderName,
        party: motion.target.party ?? null,
        partyName: partyName(motion.target.party),
      },
      filedByCharacterId: motion.filedByCharacterId.toHexString(),
      filedByName: motion.filedByName,
      filedByParty: motion.filedByParty ?? null,
      filedByPartyName: partyName(motion.filedByParty),
      filedTurn: motion.filedTurn,
      statement: motion.statement ?? null,
      debateEndsTurn: motion.debateEndsTurn,
      votingStartsTurn: motion.votingStartsTurn,
      votingEndsTurn: motion.votingEndsTurn,
      votes,
      tally,
      certification: motion.certification ?? null,
      retryAfterTurn: motion.retryAfterTurn ?? null,
      cancelReason: motion.cancelReason ?? null,
      resolvedTurn: motion.resolvedTurn ?? null,
      resolvedAt: motion.resolvedAt ? motion.resolvedAt.toISOString() : null,
      viewerVote: viewerKey ? (motion.votes?.[viewerKey]?.choice ?? null) : null,
    };
  };

  const all = motions.map(toRead);
  return {
    currentTurn: input.currentTurn,
    thresholdPercent: 55,
    viewer,
    cabinet,
    activeMotions: all
      .filter((motion) => motion.status === "debating" || motion.status === "voting")
      .sort((a, b) => b.filedTurn - a.filedTurn || b.id.localeCompare(a.id)),
    history: all
      .filter(
        (motion) =>
          motion.status === "passed" || motion.status === "failed" || motion.status === "cancelled"
      )
      .sort(
        (a, b) =>
          (b.resolvedTurn ?? b.filedTurn) - (a.resolvedTurn ?? a.filedTurn) ||
          b.id.localeCompare(a.id)
      )
      .slice(0, 40),
  };
}
