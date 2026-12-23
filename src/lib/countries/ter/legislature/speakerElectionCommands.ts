/**
 * Terena Speaker election API commands (nominate, withdraw, vote), each in its
 * own atomic transaction. Human members keep exclusive control of their own
 * nominations and ballots.
 */
import { ObjectId, type Db } from "mongodb";
import type { ElectionCandidate } from "@/lib/db/types/election";
import type { PoliticalParty } from "@/lib/db/types/party";
import { withAtomicStatusResult } from "@/lib/api/withAtomicStatusResult";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { hasSuspendedTerenaDuties } from "../actingDuties";
import type { TerenaSpeakerBallot } from "../rules/speakerElection";
import type { SpeakerElectionRecord } from "./speakerElectionHost";

function currentRoundEnd(election: SpeakerElectionRecord): number {
  const state = election.terenaSpeakerElection;
  return state.stage === "runoff"
    ? (state.runoffEndsTurn ?? state.votingEndsTurn)
    : state.votingEndsTurn;
}

function currentRoundNumber(election: SpeakerElectionRecord): 1 | 2 {
  return election.terenaSpeakerElection.stage === "runoff" ? 2 : 1;
}

/* API commands (each runs in its own atomic transaction)              */
/* ------------------------------------------------------------------ */

export interface SpeakerCommandResult {
  status: number;
  body: Record<string, unknown>;
}

async function activeSpeakerElectionForCommand(db: Db): Promise<SpeakerElectionRecord | null> {
  const election = (await electionsCollection(db).findOne(
    { countryId: "TER", electionType: "terSpeaker", status: "active" },
    { sort: { openedTurn: -1, _id: -1 } }
  )) as SpeakerElectionRecord | null;
  return election?.terenaSpeakerElection ? election : null;
}

function partyNameFor(parties: PoliticalParty[], party: string): string {
  const seq = Number.parseInt(party, 10);
  const match = Number.isFinite(seq) ? parties.find((row) => row.sequentialId === seq) : undefined;
  return match?.name ?? (party === "independent" ? "Independent" : party);
}

export async function nominateSelfForTerenaSpeaker(
  db: Db,
  input: { characterId: ObjectId; now: Date; currentTurn: number }
): Promise<SpeakerCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const election = await activeSpeakerElectionForCommand(tx);
    if (!election)
      return { status: 409, body: { error: "No Speaker election is currently underway." } };
    const state = election.terenaSpeakerElection;
    if (state.stage !== "nominating" || input.currentTurn >= state.nominationEndsTurn)
      return { status: 409, body: { error: "The nomination window for Speaker is closed." } };
    const [character, mandate] = await Promise.all([
      charactersCollection(tx).findOne({ _id: input.characterId, countryId: "TER" }),
      electedOfficialsCollection(tx).findOne({
        countryId: "TER",
        officeType: "terAssembly",
        characterId: input.characterId,
        isNPP: { $ne: true },
        seatsHeld: { $gt: 0 },
      }),
    ]);
    if (!character || !mandate || hasSuspendedTerenaDuties(mandate))
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may stand for Speaker." },
      };
    const identity = `player:${input.characterId.toHexString()}`;
    const existing = await electionCandidatesCollection(tx).findOne({
      electionId: election._id,
      status: "active",
      "terenaSpeakerCandidacy.identity": identity,
    });
    if (existing)
      return {
        status: 409,
        body: { error: "You are already standing for Speaker in this election." },
      };
    const parties = await politicalPartiesCollection(tx).find({ countryId: "TER" }).toArray();
    const party = String(mandate.party ?? character.party ?? "independent");
    const fence = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        countryId: "TER",
        electionType: "terSpeaker",
        status: "active",
        "terenaSpeakerElection.stage": "nominating",
      },
      { $inc: { "terenaSpeakerElection.actionRevision": 1 }, $set: { updatedAt: input.now } }
    );
    if (fence.matchedCount !== 1)
      return { status: 409, body: { error: "The Speaker election changed. Please refresh." } };
    const candidateId = new ObjectId();
    const memberOfficeId = mandate._id.toHexString();
    await electionCandidatesCollection(tx).insertOne({
      _id: candidateId,
      electionId: election._id,
      countryId: "TER",
      state: mandate.state ?? undefined,
      constituencyId: mandate.constituencyId ?? undefined,
      characterId: input.characterId,
      characterName: mandate.characterName ?? character.name,
      party,
      status: "active",
      support: 50,
      isNPP: false,
      enteredAt: input.now,
      terenaSpeakerCandidacy: {
        identity,
        memberOfficeId,
        isNPP: false,
        nominatedBy: "self",
        partyName: partyNameFor(parties, party),
        nominationReason: "Self-nomination by a seated Assembly member",
      },
    } as ElectionCandidate);
    return {
      status: 200,
      body: {
        message: "You are standing for Speaker.",
        candidateId: candidateId.toHexString(),
      },
    };
  });
}

export async function withdrawTerenaSpeakerCandidacy(
  db: Db,
  input: { characterId: ObjectId; now: Date; currentTurn: number }
): Promise<SpeakerCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const election = await activeSpeakerElectionForCommand(tx);
    if (!election)
      return { status: 409, body: { error: "No Speaker election is currently underway." } };
    const state = election.terenaSpeakerElection;
    if (state.stage !== "nominating" || input.currentTurn >= state.nominationEndsTurn)
      return {
        status: 409,
        body: { error: "Candidacies can only be withdrawn during the nomination window." },
      };
    const identity = `player:${input.characterId.toHexString()}`;
    const candidate = await electionCandidatesCollection(tx).findOne({
      electionId: election._id,
      status: "active",
      "terenaSpeakerCandidacy.identity": identity,
    });
    if (!candidate)
      return { status: 409, body: { error: "You have no active Speaker candidacy to withdraw." } };
    const fence = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        countryId: "TER",
        electionType: "terSpeaker",
        status: "active",
        "terenaSpeakerElection.stage": "nominating",
      },
      { $inc: { "terenaSpeakerElection.actionRevision": 1 }, $set: { updatedAt: input.now } }
    );
    if (fence.matchedCount !== 1)
      return { status: 409, body: { error: "The Speaker election changed. Please refresh." } };
    await electionCandidatesCollection(tx).updateOne(
      { _id: candidate._id, electionId: election._id, status: "active" },
      {
        $set: {
          status: "withdrawn",
          withdrawnAt: input.now,
          withdrawnBy: "candidate",
          "terenaSpeakerCandidacy.result": "withdrawn",
        },
      }
    );
    return { status: 200, body: { message: "Your Speaker candidacy was withdrawn." } };
  });
}

export async function castTerenaSpeakerBallot(
  db: Db,
  input: { characterId: ObjectId; candidateId: ObjectId; now: Date; currentTurn: number }
): Promise<SpeakerCommandResult> {
  return withAtomicStatusResult(db, async (tx) => {
    const election = await activeSpeakerElectionForCommand(tx);
    if (!election)
      return { status: 409, body: { error: "No Speaker election is currently underway." } };
    const state = election.terenaSpeakerElection;
    if (state.stage !== "voting" && state.stage !== "runoff")
      return { status: 409, body: { error: "Balloting is not open for Speaker." } };
    const roundEnd = currentRoundEnd(election);
    if (input.currentTurn >= roundEnd)
      return { status: 409, body: { error: "The Speaker ballot has closed." } };
    const roundNumber = currentRoundNumber(election);
    const round = state.rounds.find((row) => row.round === roundNumber);
    const candidateIdString = input.candidateId.toHexString();
    if (!round || !round.candidateIds.includes(candidateIdString))
      return {
        status: 409,
        body: { error: "That candidate is not on the current Speaker ballot." },
      };
    const mandate = await electedOfficialsCollection(tx).findOne({
      countryId: "TER",
      officeType: "terAssembly",
      characterId: input.characterId,
      isNPP: { $ne: true },
      seatsHeld: { $gt: 0 },
    });
    if (!mandate || hasSuspendedTerenaDuties(mandate))
      return {
        status: 403,
        body: { error: "Only a seated Assembly member with active duties may vote for Speaker." },
      };
    const candidate = await electionCandidatesCollection(tx).findOne({
      _id: input.candidateId,
      electionId: election._id,
      status: "active",
    });
    const candidateIdentity = candidate?.terenaSpeakerCandidacy?.identity;
    if (!candidate || !candidateIdentity)
      return { status: 409, body: { error: "That candidate is no longer standing." } };
    const candidateMandate = await electedOfficialsCollection(tx).findOne({
      countryId: "TER",
      officeType: "terAssembly",
      seatsHeld: { $gt: 0 },
      ...(candidate.isNPP
        ? { nppId: candidate.nppId, isNPP: true }
        : { characterId: candidate.characterId, isNPP: { $ne: true } }),
    });
    if (!candidateMandate || hasSuspendedTerenaDuties(candidateMandate))
      return {
        status: 409,
        body: { error: "That candidate no longer holds an active Assembly mandate." },
      };
    const voterIdentity = `player:${input.characterId.toHexString()}`;
    const ballot: TerenaSpeakerBallot = {
      candidateId: candidateIdString,
      castBy: "human",
      castTurn: input.currentTurn,
      castAt: input.now,
    };
    const fence = await electionsCollection(tx).updateOne(
      {
        _id: election._id,
        countryId: "TER",
        electionType: "terSpeaker",
        status: "active",
        "terenaSpeakerElection.stage": state.stage,
      },
      {
        $inc: { "terenaSpeakerElection.actionRevision": 1 },
        $set: {
          [`terenaSpeakerElection.ballots.${voterIdentity}`]: ballot,
          updatedAt: input.now,
        },
      }
    );
    if (fence.matchedCount !== 1)
      return { status: 409, body: { error: "The Speaker election changed. Please refresh." } };
    return {
      status: 200,
      body: {
        message: state.stage === "runoff" ? "Runoff ballot recorded." : "Speaker ballot recorded.",
        candidateId: candidateIdString,
      },
    };
  });
}
