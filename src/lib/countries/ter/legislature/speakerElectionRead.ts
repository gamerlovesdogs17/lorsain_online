/**
 * Terena Speaker election read model: officeholder, active ballot, historical terms.
 */
import type { Db, ObjectId } from "mongodb";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { hasSuspendedTerenaDuties } from "../actingDuties";
import {
  terenaSpeakerQuorum,
  type TerenaSpeakerElectionState,
  type TerenaSpeakerPartyPosition,
  type TerenaSpeakerRound,
} from "../rules/speakerElection";
import { loadTerenaAssemblySpeaker } from "./speakerView";
import type { SpeakerElectionRecord } from "./speakerElectionHost";

function identityOfRow(row: { nppId?: ObjectId | null; characterId?: ObjectId | null }) {
  if (row.nppId) return `npp:${row.nppId.toHexString()}`;
  if (row.characterId) return `player:${row.characterId.toHexString()}`;
  return null;
}

function isoDate(value: Date | undefined | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function activeSpeakerDocs<
  T extends {
    countryId?: string;
    officeType: string;
    vacatedAt?: Date;
    terenaSpeakerTerm?: { status?: string };
  },
>(rows: T[]): T[] {
  return rows.filter(
    (row) =>
      (row.countryId ?? "TER") === "TER" &&
      row.officeType === "speaker" &&
      !row.vacatedAt &&
      row.terenaSpeakerTerm?.status !== "ended"
  );
}

function partyNameFor(
  parties: Array<{ sequentialId: number; name: string }>,
  party: string
): string {
  const seq = Number.parseInt(party, 10);
  const match = Number.isFinite(seq) ? parties.find((row) => row.sequentialId === seq) : undefined;
  return match?.name ?? (party === "independent" ? "Independent" : party);
}

function currentRoundEnd(election: SpeakerElectionRecord): number {
  const state = election.terenaSpeakerElection;
  return state.stage === "runoff"
    ? (state.runoffEndsTurn ?? state.votingEndsTurn)
    : state.votingEndsTurn;
}

/* ------------------------------------------------------------------ */
/* Read model                                                          */
/* ------------------------------------------------------------------ */

export interface SpeakerElectionCandidateRead {
  id: string;
  identity: string;
  name: string;
  party: string;
  partyName: string;
  isNPP: boolean;
  nominatedBy: string;
  nominationReason: string | null;
  status: string;
  result: string | null;
  memberOfficeId: string | null;
  sequentialId: number | null;
}

export interface SpeakerElectionRead {
  id: string;
  status: string;
  stage: string;
  reason: string;
  termCycle: number;
  termEnd: string;
  openedTurn: number;
  openedAt: string;
  nominationEndsTurn: number;
  votingStartsTurn: number;
  votingEndsTurn: number;
  runoffEndsTurn: number | null;
  proceduralOfficer: TerenaSpeakerElectionState["proceduralOfficer"];
  partyPositions: TerenaSpeakerPartyPosition[];
  rounds: TerenaSpeakerRound[];
  candidates: SpeakerElectionCandidateRead[];
  ballotsCast: number;
  eligibleBallotCount: number;
  totalSeats: number;
  quorum: number;
  winnerName: string | null;
  winnerPartyName: string | null;
  terminationReason: string | null;
}

export interface SpeakerHistoryEntry {
  officeId: string;
  name: string;
  partyName: string;
  isNPP: boolean;
  sequentialId: number | null;
  termStart: string | null;
  termEnd: string | null;
  endedAt: string | null;
  endedReason: string | null;
  electionId: string | null;
  current: boolean;
}

export interface SpeakerElectionReadModel {
  currentSpeaker: {
    characterName: string;
    party: string | null;
    isNPP: boolean;
    sequentialId: number | null;
    characterId: string | null;
    nppId: string | null;
    since: string | null;
    termStart: string | null;
    termEnd: string | null;
    termCycle: number | null;
    electionId: string | null;
  } | null;
  activeElection: SpeakerElectionRead | null;
  latestCompletedElection: SpeakerElectionRead | null;
  history: {
    speakers: SpeakerHistoryEntry[];
    elections: Array<{
      id: string;
      reason: string;
      termCycle: number;
      openedTurn: number;
      completedTurn: number | null;
      winnerName: string | null;
      status: string;
      rounds: number;
    }>;
  };
  viewer: {
    characterId: string;
    name: string;
    isSeatedMember: boolean;
    isSuspended: boolean;
    canNominate: boolean;
    canVote: boolean;
    hasNominated: boolean;
    candidateId: string | null;
    ballotCandidateId: string | null;
    ballotCandidateName: string | null;
    currentTurn: number;
  } | null;
}

async function readElectionModel(
  db: Db,
  election: SpeakerElectionRecord
): Promise<SpeakerElectionRead> {
  const state = election.terenaSpeakerElection;
  const candidates = await electionCandidatesCollection(db)
    .find({ electionId: election._id })
    .sort({ enteredAt: 1, _id: 1 })
    .toArray();
  const parties = await politicalPartiesCollection(db).find({ countryId: "TER" }).toArray();
  const nppIds = candidates.flatMap((row) => (row.nppId ? [row.nppId] : []));
  const charIds = candidates.flatMap((row) =>
    !row.isNPP && row.characterId ? [row.characterId] : []
  );
  const [npps, characters] = await Promise.all([
    nppIds.length
      ? nppsCollection(db)
          .find({ _id: { $in: nppIds } }, { projection: { sequentialId: 1 } })
          .toArray()
      : [],
    charIds.length
      ? charactersCollection(db)
          .find({ _id: { $in: charIds } }, { projection: { sequentialId: 1 } })
          .toArray()
      : [],
  ]);
  const seqByNpp = new Map(npps.map((row) => [row._id.toHexString(), row.sequentialId ?? null]));
  const seqByChar = new Map(
    characters.map((row) => [row._id.toHexString(), row.sequentialId ?? null])
  );
  const currentRound =
    state.stage === "runoff"
      ? state.rounds.find((row) => row.round === 2)
      : state.rounds.find((row) => row.round === 1);
  const eligibleCount = election.totalSeats ?? 0;
  const ballotsCast =
    state.stage === "completed" || state.stage === "failed"
      ? (currentRound?.ballotsCast ?? 0)
      : Object.keys(state.ballots).length;
  const winnerCandidate = state.winnerCandidateId
    ? candidates.find((row) => row._id.toHexString() === state.winnerCandidateId)
    : undefined;
  const winnerParty = state.winnerParty ?? winnerCandidate?.party ?? "";
  return {
    id: election._id.toHexString(),
    status: election.status,
    stage: state.stage,
    reason: state.reason,
    termCycle: state.termCycle,
    termEnd: state.termEnd,
    openedTurn: state.openedTurn,
    openedAt: state.openedAt.toISOString(),
    nominationEndsTurn: state.nominationEndsTurn,
    votingStartsTurn: state.votingStartsTurn,
    votingEndsTurn: state.votingEndsTurn,
    runoffEndsTurn: state.runoffEndsTurn ?? null,
    proceduralOfficer: state.proceduralOfficer ?? null,
    partyPositions: state.partyPositions ?? [],
    rounds: state.rounds ?? [],
    candidates: candidates.map((candidate) => {
      const meta = candidate.terenaSpeakerCandidacy;
      const isNPP = meta?.isNPP ?? candidate.isNPP ?? false;
      return {
        id: candidate._id.toHexString(),
        identity:
          meta?.identity ??
          (isNPP
            ? `npp:${candidate.nppId ?? candidate.characterId}`
            : `player:${candidate.characterId}`),
        name: candidate.characterName,
        party: candidate.party,
        partyName: meta?.partyName ?? partyNameFor(parties, candidate.party),
        isNPP,
        nominatedBy: meta?.nominatedBy ?? (isNPP ? "party_caucus" : "self"),
        nominationReason: meta?.nominationReason ?? null,
        status:
          candidate.status === "withdrawn" &&
          (meta?.result === "elected" || meta?.result === "defeated")
            ? "completed"
            : candidate.status,
        result: meta?.result ?? null,
        memberOfficeId: meta?.memberOfficeId ?? null,
        sequentialId: isNPP
          ? (seqByNpp.get((candidate.nppId ?? candidate.characterId).toHexString()) ?? null)
          : (seqByChar.get(candidate.characterId.toHexString()) ?? null),
      };
    }),
    ballotsCast,
    eligibleBallotCount: eligibleCount,
    totalSeats: election.totalSeats ?? eligibleCount,
    quorum: terenaSpeakerQuorum(election.totalSeats ?? eligibleCount),
    winnerName: state.winnerName ?? winnerCandidate?.characterName ?? null,
    winnerPartyName: winnerParty ? partyNameFor(parties, winnerParty) : null,
    terminationReason: state.terminationReason ?? null,
  };
}

export async function readTerenaSpeakerElection(
  db: Db,
  input: { viewerCharacterId?: ObjectId | null; currentTurn?: number } = {}
): Promise<SpeakerElectionReadModel> {
  const [speakerView, parties, activeSpeakerRows] = await Promise.all([
    loadTerenaAssemblySpeaker(db),
    politicalPartiesCollection(db).find({ countryId: "TER" }).toArray(),
    electedOfficialsCollection(db)
      .find({ countryId: "TER", officeType: "speaker" })
      .sort({ electedAt: -1, createdAt: -1 })
      .toArray(),
  ]);
  const partyLabel = (party?: string | null) => {
    if (!party) return null;
    const seq = Number.parseInt(party, 10);
    const match = Number.isFinite(seq)
      ? parties.find((row) => row.sequentialId === seq)
      : undefined;
    return match?.name ?? (party === "independent" ? "Independent" : party);
  };
  const activeRow = activeSpeakerDocs(activeSpeakerRows).sort((a, b) => {
    const aTime = a.electedAt?.getTime() ?? 0;
    const bTime = b.electedAt?.getTime() ?? 0;
    return bTime - aTime;
  })[0];
  const currentSpeaker = speakerView
    ? {
        ...speakerView,
        sequentialId: speakerView.sequentialId ?? null,
        party: speakerView.party ?? partyLabel(activeRow?.party),
        termStart: activeRow?.terenaSpeakerTerm?.startDate ?? null,
        termEnd: activeRow?.terenaSpeakerTerm?.termEnd ?? isoDate(activeRow?.termEnds) ?? null,
        termCycle: activeRow?.terenaSpeakerTerm?.cycle ?? null,
        electionId:
          activeRow?.terenaSpeakerTerm?.electionId ?? activeRow?.electionId?.toHexString() ?? null,
      }
    : null;

  const activeElectionDoc = (await electionsCollection(db).findOne(
    { countryId: "TER", electionType: "terSpeaker", status: "active" },
    { sort: { openedTurn: -1, _id: -1 } }
  )) as SpeakerElectionRecord | null;
  const latestElectionDoc = activeElectionDoc
    ? null
    : ((await electionsCollection(db).findOne(
        { countryId: "TER", electionType: "terSpeaker" },
        { sort: { openedTurn: -1, _id: -1 } }
      )) as SpeakerElectionRecord | null);
  const activeElection = activeElectionDoc?.terenaSpeakerElection
    ? await readElectionModel(db, activeElectionDoc)
    : null;
  const latestCompletedElection = latestElectionDoc?.terenaSpeakerElection
    ? await readElectionModel(db, latestElectionDoc)
    : null;

  const speakerEntries: SpeakerHistoryEntry[] = [];
  for (const row of activeSpeakerRows) {
    const identity = identityOfRow(row);
    const isNPP = row.isNPP ?? !!row.nppId;
    let sequentialId: number | null = null;
    if (identity && isNPP && row.nppId) {
      const npp = await nppsCollection(db).findOne(
        { _id: row.nppId },
        { projection: { sequentialId: 1 } }
      );
      sequentialId = npp?.sequentialId ?? null;
    } else if (identity && !isNPP && row.characterId) {
      const character = await charactersCollection(db).findOne(
        { _id: row.characterId },
        { projection: { sequentialId: 1 } }
      );
      sequentialId = character?.sequentialId ?? null;
    }
    speakerEntries.push({
      officeId: row._id.toHexString(),
      name: row.characterName ?? "Unknown",
      partyName: partyLabel(row.party) ?? "Independent",
      isNPP,
      sequentialId,
      termStart: row.terenaSpeakerTerm?.startDate ?? isoDate(row.electedAt) ?? null,
      termEnd: row.terenaSpeakerTerm?.termEnd ?? isoDate(row.termEnds) ?? null,
      endedAt:
        row.terenaSpeakerTerm?.endedAt?.toISOString() ?? row.vacatedAt?.toISOString() ?? null,
      endedReason: row.terenaSpeakerTerm?.endedReason ?? row.vacancyReason ?? null,
      electionId: row.terenaSpeakerTerm?.electionId ?? row.electionId?.toHexString() ?? null,
      current: !row.vacatedAt && row.terenaSpeakerTerm?.status !== "ended",
    });
  }
  speakerEntries.sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;
    return (b.termStart ?? "").localeCompare(a.termStart ?? "");
  });

  const electionDocs = (await electionsCollection(db)
    .find({ countryId: "TER", electionType: "terSpeaker" })
    .sort({ openedTurn: -1, _id: -1 })
    .limit(12)
    .toArray()) as SpeakerElectionRecord[];
  const electionsHistory = electionDocs
    .filter((row) => row.terenaSpeakerElection)
    .map((row) => ({
      id: row._id.toHexString(),
      reason: row.terenaSpeakerElection.reason,
      termCycle: row.terenaSpeakerElection.termCycle,
      openedTurn: row.terenaSpeakerElection.openedTurn,
      completedTurn: row.terenaSpeakerElection.completedTurn ?? null,
      winnerName: row.terenaSpeakerElection.winnerName ?? null,
      status: row.status,
      rounds: (row.terenaSpeakerElection.rounds ?? []).filter((round) => round.endedTurn != null)
        .length,
    }));

  let viewer: SpeakerElectionReadModel["viewer"] = null;
  if (input.viewerCharacterId) {
    const character = await charactersCollection(db).findOne({
      _id: input.viewerCharacterId,
      countryId: "TER",
    });
    const mandate = await electedOfficialsCollection(db).findOne({
      countryId: "TER",
      officeType: "terAssembly",
      characterId: input.viewerCharacterId,
      isNPP: { $ne: true },
      seatsHeld: { $gt: 0 },
    });
    const isSeatedMember = !!mandate;
    const isSuspended = !!mandate && hasSuspendedTerenaDuties(mandate);
    const identity = `player:${input.viewerCharacterId.toHexString()}`;
    const activeState = activeElectionDoc?.terenaSpeakerElection ?? null;
    const activeCandidates = activeElectionDoc
      ? await electionCandidatesCollection(db)
          .find({ electionId: activeElectionDoc._id, status: "active" })
          .toArray()
      : [];
    const ownCandidacy = activeCandidates.find(
      (row) => row.terenaSpeakerCandidacy?.identity === identity
    );
    const round =
      activeState?.stage === "runoff"
        ? activeState.rounds.find((row) => row.round === 2)
        : activeState?.rounds.find((row) => row.round === 1);
    const ballot = activeState?.ballots[identity];
    const currentTurn = input.currentTurn ?? 0;
    const canVote =
      !!activeElectionDoc &&
      !!mandate &&
      !isSuspended &&
      (activeState?.stage === "voting" || activeState?.stage === "runoff") &&
      currentTurn < currentRoundEnd(activeElectionDoc) &&
      !!round &&
      round.candidateIds.length > 0;
    const canNominate =
      !!activeElectionDoc &&
      isSeatedMember &&
      !isSuspended &&
      activeState?.stage === "nominating" &&
      currentTurn < (activeState?.nominationEndsTurn ?? 0) &&
      !ownCandidacy;
    viewer = {
      characterId: input.viewerCharacterId.toHexString(),
      name: character?.name ?? "Assembly member",
      isSeatedMember,
      isSuspended,
      canNominate,
      canVote,
      hasNominated: !!ownCandidacy,
      candidateId: ownCandidacy?._id.toHexString() ?? null,
      ballotCandidateId: ballot?.candidateId ?? null,
      ballotCandidateName:
        activeElection?.candidates.find((row) => row.id === ballot?.candidateId)?.name ?? null,
      currentTurn,
    };
  }

  return {
    currentSpeaker,
    activeElection,
    latestCompletedElection,
    history: { speakers: speakerEntries, elections: electionsHistory },
    viewer,
  };
}
