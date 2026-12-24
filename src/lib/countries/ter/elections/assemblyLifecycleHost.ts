/**
 * Terena Assembly lifecycle host.
 *
 * Schedules regular constituency elections on the operative constitutional
 * calendar, freezes native STV counts into certification custody, seats
 * certified successors on June 1, completes special remainder-term elections,
 * and records mid-term vacancies. Incumbents retain authority until a lawful
 * successor assumes; no winner is invented when a count is missing.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import { createHash } from "node:crypto";
import type { Election, ElectionCandidate, ElectionStatus } from "@/lib/db/types/election";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import type { ElectionVoteTally } from "@/lib/db/types/voteTally";
import { withSessionDb, afterCommit, unboundDb } from "@/lib/db/sessionDb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electionVoteTalliesCollection } from "@/lib/db/repositories/electionVoteTallies";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { getSeatIdFromElection } from "@/lib/seats/seatId";
import geography from "../data/terena_geography.json";
import { terenaCivilDateAtTurn, terenaCivilDateReached } from "../rules/presidentialElection";
import { terenaAssemblyTermFor, terenaAssemblyVacancyCalendar } from "../rules/assemblyLifecycle";
import {
  terenaAssemblyCandidateEligibility,
  terenaAssemblyDistrictCount,
  terenaAssemblyElectionKind,
  type TerenaAssemblyCertificationRecord,
  type TerenaAssemblyCertifiedWinner,
} from "../rules/assemblyElection";
import {
  emptyTerenaConstitutionalState,
  terenaConstitutionalOrder,
} from "../rules/constitutionalAmendments";
import { terenaAssemblyTermYears } from "../rules/constitutionalLaw";
import {
  closeTerenaCompletedAssemblyCandidacies,
  fileTerenaAssemblyNpcCandidates,
} from "./assemblyFiling";
import { loadTerenaHumanAssemblyBallotsForCount } from "./humanAssemblyBallot";
import { mergeTerenaAssemblyCountBallots } from "./humanAssemblyBallotRules";
import { atTurn, ensureRegularAssemblyElection } from "./assemblyElectionSchedule";
import {
  candidateIdentity,
  constituencyOf,
  dateFromIso,
  hasHolder,
  holderIdentity,
  isoDate,
} from "./assemblyElectionShared";
import { hasSuspendedTerenaDuties } from "../actingDuties";
import { mergeRankedBallots, type RankedBallot } from "@/lib/elections/rules/prStv";
import { getLiveLowerChamberSeats } from "@/lib/legislature/lowerChamberSeats";
import { processTerenaSpeakerLifecycle } from "../legislature/speakerElectionHost";

const DISTRICTS = geography.constituencies as readonly {
  id: string;
  name: string;
  seats: number;
  province_population_shares: { province_id: string; share: number }[];
  plurality_province_id: string;
}[];

type AssemblyMandateFields = Pick<
  ElectedOfficial,
  | "countryId"
  | "officeType"
  | "state"
  | "constituencyId"
  | "characterId"
  | "characterName"
  | "party"
  | "isNPP"
  | "nppId"
  | "seatsHeld"
  | "electedAt"
  | "termEnds"
  | "electionId"
  | "terenaAssemblyTerm"
  | "updatedAt"
>;

type AssemblyMandate = {
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  cycle: number;
  certification?: TerenaAssemblyCertificationRecord;
  assumedAt?: Date;
  assumedTurn?: number;
  assumedCount?: number;
};

type AssemblyElectionRecord = Omit<Election, "terenaAssemblyMandate"> & {
  terenaAssemblyMandate?: AssemblyMandate;
  terenaAssemblyVacancy?: {
    receiptId: string;
    officeId: string;
    constituencyId: string;
    vacancyDate: string;
    termEnd: string;
    regularPoll: string;
    regularAssumption: string;
    specialPollDeadline: string;
    winnerServes: "remainder_of_term";
    calendarResets: false;
  };
};

export interface TerenaAssemblyLifecycleResult {
  termsInitialized: number;
  termsContinued: number;
  vacanciesRecorded: number;
  specialElectionsScheduled: number;
  vacanciesFilled: number;
  regularElectionsScheduled: number;
  certifications: number;
  assumptions: number;
  candidatesFiled: number;
  speakerVacancies: number;
  speakerElectionsOpened: number;
  speakerElectionsCompleted: number;
  speakerElectionsTerminated: number;
  speakersSeated: number;
}

function zero(): TerenaAssemblyLifecycleResult {
  return {
    termsInitialized: 0,
    termsContinued: 0,
    vacanciesRecorded: 0,
    specialElectionsScheduled: 0,
    vacanciesFilled: 0,
    regularElectionsScheduled: 0,
    certifications: 0,
    assumptions: 0,
    candidatesFiled: 0,
    speakerVacancies: 0,
    speakerElectionsOpened: 0,
    speakerElectionsCompleted: 0,
    speakerElectionsTerminated: 0,
    speakersSeated: 0,
  };
}

function countDigest(input: {
  election: AssemblyElectionRecord;
  candidateIds: readonly string[];
  tally: ElectionVoteTally;
  count: unknown;
}) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        scope: {
          id: input.election._id.toHexString(),
          cycle: input.election.cycle,
          pollDate: input.election.terenaAssemblyMandate?.pollDate,
          assumptionDate: input.election.terenaAssemblyMandate?.assumptionDate,
        },
        candidates: [...input.candidateIds].sort(),
        ballots: input.tally.rankedBallots,
        votes: Object.entries(input.tally.totalVotes).sort(([a], [b]) => a.localeCompare(b)),
        count: input.count,
      })
    )
    .digest("hex");
}

/**
 * Cast native district ballots for a completed uncertified race from actual
 * resident Terenan political identities (player characters and NPPs whose
 * home province overlaps the district). Only active NPP residents are sampled;
 * human-controlled characters are never included. Every sampled voter ranks
 * same-party candidates first, then the remaining field by support. Ballots are
 * merged into the tally and counted by the existing authored PR-STV rule; this
 * function never selects or seats a winner itself.
 */
async function castTerenaAssemblyBallots(
  tx: Db,
  input: { now: Date; elections: AssemblyElectionRecord[] }
): Promise<number> {
  const pending = input.elections.filter(
    (row) =>
      row.status === "completed" &&
      row.terenaAssemblyMandate &&
      !row.terenaAssemblyMandate.certification
  );
  if (pending.length === 0) return 0;
  const ids = pending.map((row) => row._id);
  const [existingTallies, candidates, npps, humanBallotsByElection] = await Promise.all([
    electionVoteTalliesCollection(tx)
      .find(
        { electionId: { $in: ids } },
        { projection: { electionId: 1, countingMethod: 1, finalized: 1 } }
      )
      .toArray(),
    electionCandidatesCollection(tx)
      .find({ electionId: { $in: ids }, status: "active" })
      .toArray(),
    nppsCollection(tx)
      .find({ countryId: "TER", retiredAt: null }, { projection: { party: 1, homeState: 1 } })
      .toArray(),
    loadTerenaHumanAssemblyBallotsForCount(tx, ids),
  ]);
  const tallyByElection = new Map(
    existingTallies.map((row) => [row.electionId.toHexString(), row])
  );
  // Only autonomous NPP voters are synthesized here. Human-controlled
  // characters are never sampled or represented by an NPC ballot; they vote
  // only through an explicit human ballot command when one is available.
  const voters = npps
    .map((row) => ({ party: row.party ?? "independent", homeState: row.homeState }))
    .filter(
      (row): row is { party: string; homeState: string } => typeof row.homeState === "string"
    );
  const tallyOps: AnyBulkWriteOperation<ElectionVoteTally>[] = [];
  for (const election of pending) {
    const existing = tallyByElection.get(election._id.toHexString());
    // A primary snapshot can create a placeholder tally before the poll.
    // Replace that placeholder with the native ranked count; never overwrite a
    // finalized or already ranked tally.
    if (existing && (existing.finalized || existing.countingMethod === "pr_stv")) continue;
    const district = DISTRICTS.find((row) => row.id === election.state);
    if (!district) continue;
    const field = candidates.filter((row) => row.electionId.equals(election._id));
    if (field.length === 0) continue;
    const provinces = new Set(district.province_population_shares.map((row) => row.province_id));
    const districtVoters = voters.filter((row) => provinces.has(row.homeState));
    const humanBallots = humanBallotsByElection.get(election._id.toHexString()) ?? [];
    if (districtVoters.length === 0 && humanBallots.length === 0) continue;
    const supportOf = (row: ElectionCandidate) =>
      typeof row.support === "number" && Number.isFinite(row.support) ? row.support : 0;
    const ordered = [...field].sort(
      (a, b) =>
        supportOf(b) - supportOf(a) || a._id.toHexString().localeCompare(b._id.toHexString())
    );
    const ballots: RankedBallot[] = districtVoters.map((voter) => {
      const sameParty =
        voter.party !== "independent" ? ordered.filter((row) => row.party === voter.party) : [];
      const rest = ordered.filter((row) => !sameParty.includes(row));
      return {
        preferences: [...sameParty, ...rest].map((row) => row._id.toHexString()),
        weight: 1,
      };
    });
    const mergedBallots = humanBallots.length
      ? mergeTerenaAssemblyCountBallots(
          ballots,
          humanBallots,
          ordered.map((row) => row._id.toHexString())
        ).ballots
      : mergeRankedBallots([], ballots);
    if (mergedBallots.length === 0) continue;
    const totalVotes: Record<string, number> = Object.fromEntries(
      field.map((row) => [row._id.toHexString(), 0])
    );
    for (const ballot of mergedBallots) {
      const first = ballot.preferences[0];
      if (first && first in totalVotes) totalVotes[first] += ballot.weight;
    }
    if (Object.values(totalVotes).every((votes) => votes === 0)) continue;
    const tally: ElectionVoteTally = {
      _id: new ObjectId(),
      electionId: election._id,
      state: district.id,
      countingMethod: "pr_stv",
      rankedBallots: mergedBallots,
      totalVotes,
      candidateNames: Object.fromEntries(
        field.map((row) => [row._id.toHexString(), row.characterName])
      ),
      candidateParties: Object.fromEntries(field.map((row) => [row._id.toHexString(), row.party])),
      turnSnapshots: [],
      finalized: false,
      createdAt: input.now,
      updatedAt: input.now,
    };
    tallyOps.push(
      existing
        ? {
            updateOne: {
              filter: { _id: existing._id, finalized: false },
              update: {
                $set: {
                  state: district.id,
                  countingMethod: "pr_stv",
                  rankedBallots: mergedBallots,
                  totalVotes,
                  candidateNames: Object.fromEntries(
                    field.map((row) => [row._id.toHexString(), row.characterName])
                  ),
                  candidateParties: Object.fromEntries(
                    field.map((row) => [row._id.toHexString(), row.party])
                  ),
                  turnSnapshots: [],
                  finalized: false,
                  updatedAt: input.now,
                },
              },
            },
          }
        : {
            updateOne: {
              filter: { electionId: election._id },
              update: { $setOnInsert: tally },
              upsert: true,
            },
          }
    );
  }
  if (tallyOps.length === 0) return 0;
  const written = await electionVoteTalliesCollection(tx).bulkWrite(tallyOps);
  return written.upsertedCount + written.modifiedCount;
}

export async function processTerenaAssemblyLifecycle(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<TerenaAssemblyLifecycleResult> {
  const result = zero();
  if (
    currentTurn == null ||
    !Number.isFinite(now.getTime()) ||
    !Number.isSafeInteger(currentTurn) ||
    currentTurn < 1
  )
    throw new Error("Invalid Assembly lifecycle turn");
  const run = db.client
    ? withSessionDb
    : async <T>(_db: Db, work: (tx: Db) => Promise<T>) => work(db);
  return run(db, async (tx) => {
    const state = await gameStateCollection(tx).findOne(
      { _id: "current" },
      {
        projection: {
          preset: 1,
          startingYear: 1,
          currentTurn: 1,
          preIterationTurns: 1,
          preIteration: 1,
        },
      }
    );
    if (!state || typeof state.startingYear !== "number" || !Number.isInteger(state.startingYear))
      return result;
    const startingYear = state.startingYear;
    if (state.preIteration?.active) return result;
    const clock = {
      preIterationActive: false,
      preIterationTurns: state.preIterationTurns ?? 0,
    };
    const civilDate = terenaCivilDateAtTurn(currentTurn, startingYear, clock);
    const countryState = await countryGameStatesCollection(tx).findOne(
      { _id: "TER" },
      { projection: { terenaConstitutional: 1 } }
    );
    const order = terenaConstitutionalOrder(
      countryState?.terenaConstitutional ?? emptyTerenaConstitutionalState()
    );
    const termYears = terenaAssemblyTermYears(order);

    const elections = (await electionsCollection(tx)
      .find({
        countryId: "TER",
        electionType: { $in: ["terAssembly", "special_terAssembly"] },
      })
      .toArray()) as AssemblyElectionRecord[];

    await ensureRegularAssemblyElection({
      tx,
      state: {
        ...state,
        startingYear,
        currentTurn: state.currentTurn ?? currentTurn,
      },
      turn: currentTurn,
      now,
      civilDate,
      termYears,
      clock,
      elections,
      result,
    });

    // Move scheduled races through their native turns. Certification happens
    // only once a completed race holds a frozen native tally.
    const statusOps: Array<{
      election: AssemblyElectionRecord;
      status: ElectionStatus;
    }> = [];
    for (const election of elections) {
      if (election.status === "upcoming") {
        const startTurn = election.startTurn;
        if (
          (typeof startTurn === "number" && currentTurn >= startTurn) ||
          (election.terenaAssemblyMandate &&
            terenaCivilDateReached(
              election.terenaAssemblyMandate.pollDate,
              currentTurn,
              startingYear,
              clock
            ))
        )
          statusOps.push({ election, status: "active" });
      }
      if (
        (election.status === "active" || election.status === "upcoming") &&
        election.terenaAssemblyMandate &&
        terenaCivilDateReached(
          election.terenaAssemblyMandate.pollDate,
          currentTurn,
          startingYear,
          clock
        )
      )
        statusOps.push({ election, status: "completed" });
    }
    if (statusOps.length) {
      const unique = [
        ...new Map(statusOps.map((row) => [row.election._id.toHexString(), row])).values(),
      ];
      await electionsCollection(tx).bulkWrite(
        unique.map(({ election, status }) => ({
          updateOne: {
            filter: { _id: election._id, countryId: "TER", status: election.status },
            update: { $set: { status, updatedAt: now } },
          },
        }))
      );
      for (const row of unique) row.election.status = row.status;
    }

    // Actual NPCs file against open Assembly contests; this mirrors ordinary
    // native candidate entry and never creates votes or results.
    result.candidatesFiled += await fileTerenaAssemblyNpcCandidates(tx, {
      now,
      currentTurn,
      elections,
    });

    // Cast district ballots into completed uncertified races before the count.
    await castTerenaAssemblyBallots(tx, { now, elections });

    // Load native tallies and candidates for completed uncertified races once.
    const uncertified = elections.filter(
      (row) =>
        row.status === "completed" &&
        row.terenaAssemblyMandate &&
        !row.terenaAssemblyMandate.certification
    );
    if (uncertified.length > 0) {
      const ids = uncertified.map((row) => row._id);
      const [tallies, candidates, allOfficials] = await Promise.all([
        electionVoteTalliesCollection(tx)
          .find({ electionId: { $in: ids } })
          .toArray(),
        electionCandidatesCollection(tx)
          .find({ electionId: { $in: ids }, status: "active" })
          .toArray(),
        electedOfficialsCollection(tx).find({ countryId: "TER" }).toArray(),
      ]);
      const tallyByElection = new Map(tallies.map((row) => [row.electionId.toHexString(), row]));
      const candidatesByElection = new Map<string, ElectionCandidate[]>();
      for (const row of candidates) {
        const key = row.electionId.toHexString();
        const list = candidatesByElection.get(key) ?? [];
        list.push(row);
        candidatesByElection.set(key, list);
      }
      const officesByHolder = new Map<string, typeof allOfficials>();
      for (const row of allOfficials) {
        const key = holderIdentity(row);
        if (!key) continue;
        const list = officesByHolder.get(key) ?? [];
        list.push(row);
        officesByHolder.set(key, list);
      }
      const nppIds = candidates.filter((row) => row.isNPP && row.nppId).map((row) => row.nppId!);
      const npps =
        nppIds.length > 0
          ? await nppsCollection(tx)
              .find({ _id: { $in: nppIds } }, { projection: { _id: 1, retiredAt: 1 } })
              .toArray()
          : [];
      const retiredNppIds = new Set(
        npps.filter((row) => row.retiredAt != null).map((row) => row._id.toHexString())
      );
      const certificationOps: AnyBulkWriteOperation<Election>[] = [];
      const tallyOps: AnyBulkWriteOperation<ElectionVoteTally>[] = [];
      for (const election of uncertified) {
        const district = DISTRICTS.find((row) => row.id === election.state);
        if (!district) throw new Error("Assembly election has no canonical district");
        const kind = terenaAssemblyElectionKind(election.electionType);
        const mandate = election.terenaAssemblyMandate!;
        if (
          !kind ||
          (kind === "regular" && election.totalSeats !== district.seats) ||
          (kind === "special" && election.totalSeats !== 1)
        )
          throw new Error("Assembly election has inconsistent native scope");
        if (
          !mandate.pollDate ||
          !mandate.assumptionDate ||
          !mandate.termEnd ||
          !Number.isSafeInteger(mandate.cycle)
        )
          throw new Error("Assembly election is missing its constitutional mandate");
        const tally = tallyByElection.get(election._id.toHexString());
        if (!tally || tally.countingMethod !== "pr_stv") continue;
        if (tally.finalized)
          throw new Error("Assembly tally finalized without native certification custody");
        const field = candidatesByElection.get(election._id.toHexString()) ?? [];
        if (field.length === 0) continue;
        const identities = field.map((row) => candidateIdentity(row));
        if (new Set(identities).size !== identities.length)
          throw new Error("Assembly candidates must have distinct native identities");
        const candidateIds = field.map((row) => row._id.toHexString());
        const candidateSet = new Set(candidateIds);
        for (const key of Object.keys(tally.totalVotes)) {
          if (!candidateSet.has(key))
            throw new Error("Assembly ballot contains a candidate outside the active field");
        }
        const firstPreferences = Object.fromEntries(
          candidateIds.map((id) => [id, tally.totalVotes[id] ?? 0])
        );
        if (Object.values(firstPreferences).every((votes) => votes === 0)) continue;
        const counted = terenaAssemblyDistrictCount({
          candidateIds,
          seatCount: election.totalSeats ?? district.seats,
          rankedBallots: tally.rankedBallots,
          firstPreferences,
        });
        if (!counted.count || counted.winners.length === 0)
          throw new Error("Assembly count has no elected members");
        const candidateById = new Map(field.map((row) => [row._id.toHexString(), row]));
        const winners: TerenaAssemblyCertifiedWinner[] = [];
        const winnerIdentities = new Set<string>();
        for (const winnerId of counted.winners) {
          const candidate = candidateById.get(winnerId)!;
          const identity = candidateIdentity(candidate);
          if (winnerIdentities.has(identity))
            throw new Error("Assembly count elected the same person twice");
          winnerIdentities.add(identity);
          const key = identity;
          const offices = officesByHolder.get(key) ?? [];
          const activeDuties = offices
            .filter((row) => (row.seatsHeld ?? 1) > 0)
            .map((row) => row.officeType);
          const currentMandate = offices.find(
            (row) => row.officeType === "terAssembly" && (row.seatsHeld ?? 1) > 0
          );
          const suspended = offices.some((row) => hasSuspendedTerenaDuties(row));
          const retired =
            candidate.isNPP && candidate.nppId
              ? retiredNppIds.has(candidate.nppId.toHexString())
              : false;
          const eligibility = terenaAssemblyCandidateEligibility({
            activeDuties,
            suspended,
            retired,
            heldConstituencyId: currentMandate?.constituencyId ?? null,
            targetConstituencyId: district.id,
            electionKind: kind,
          });
          if (!eligibility.eligible) continue;
          winners.push({
            candidateId: winnerId,
            identity,
            party: candidate.party,
            isNPP: candidate.isNPP === true,
            ...(candidate.nppId ? { nppId: candidate.nppId.toHexString() } : {}),
            ...(candidate.characterId ? { characterId: candidate.characterId.toHexString() } : {}),
            constituencyId: district.id,
          });
        }
        const certification: TerenaAssemblyCertificationRecord = {
          countDigest: countDigest({
            election,
            candidateIds,
            tally,
            count: counted.count,
          }),
          at: now,
          turn: currentTurn,
          seatsFilled: winners.length,
          vacancies: Math.max(0, (election.totalSeats ?? district.seats) - winners.length),
          winners,
        };
        certificationOps.push({
          updateOne: {
            filter: {
              _id: election._id,
              countryId: "TER",
              "terenaAssemblyMandate.certification": { $exists: false },
            },
            update: {
              $set: {
                status: "completed",
                "terenaAssemblyMandate.certification": certification,
                updatedAt: now,
              },
            },
          },
        });
        tallyOps.push({
          updateOne: {
            filter: {
              _id: tally._id,
              finalized: false,
              updatedAt: tally.updatedAt,
            },
            update: {
              $set: {
                finalized: true,
                prStvResult: counted.count,
                seatsEstimate: counted.count.seats,
                resolutionPath: "pr_stv",
                resolvedAtTurn: currentTurn,
                resolvedSeatHolders: winners.map((row) => ({
                  identity: row.identity,
                  party: row.party,
                  seats: 1,
                  seatSource: "direct" as const,
                })),
                resolvedTotalSeats: election.totalSeats ?? district.seats,
                updatedAt: now,
              },
            },
          },
        });
        election.terenaAssemblyMandate!.certification = certification;
        result.certifications += 1;
      }
      if (certificationOps.length !== tallyOps.length)
        throw new Error("Assembly certification custody is inconsistent");
      if (certificationOps.length > 0) {
        const electedWrite = await electionsCollection(tx).bulkWrite(certificationOps);
        if (electedWrite.matchedCount !== certificationOps.length)
          throw new Error("Assembly certification custody changed concurrently");
        const tallyWrite = await electionVoteTalliesCollection(tx).bulkWrite(tallyOps);
        if (tallyWrite.matchedCount !== tallyOps.length)
          throw new Error("Assembly tally changed during certification");
      }
      // Certified contests consume their ballot field; active candidacies on
      // completed or cancelled races must not hold later nominations.
      await closeTerenaCompletedAssemblyCandidacies(tx, now);
    }

    // Assumption. Regular successors wait for June 1; a special winner assumes
    // the remainder of the sitting term as soon as the count is certified.
    const certified = (await electionsCollection(tx)
      .find({
        countryId: "TER",
        electionType: { $in: ["terAssembly", "special_terAssembly"] },
        "terenaAssemblyMandate.certification": { $exists: true },
        "terenaAssemblyMandate.assumedAt": { $exists: false },
      })
      .toArray()) as AssemblyElectionRecord[];
    const ready = certified.filter((election) => {
      const mandate = election.terenaAssemblyMandate!;
      if (!mandate.certification) return false;
      if (election.electionType === "special_terAssembly") return true;
      return (
        mandate.assumptionDate <= civilDate ||
        terenaCivilDateReached(mandate.assumptionDate, currentTurn, startingYear, clock)
      );
    });
    if (ready.length > 0) {
      const winnerCandidateIds = ready.flatMap(
        (row) =>
          row.terenaAssemblyMandate?.certification?.winners.map((winner) => winner.candidateId) ??
          []
      );
      const [winnerCandidates, allOfficials] = await Promise.all([
        winnerCandidateIds.length
          ? electionCandidatesCollection(tx)
              .find({ _id: { $in: winnerCandidateIds.map((id) => new ObjectId(id)) } })
              .toArray()
          : Promise.resolve([]),
        electedOfficialsCollection(tx).find({ countryId: "TER" }).toArray(),
      ]);
      const candidateById = new Map(winnerCandidates.map((row) => [row._id.toHexString(), row]));
      const officeRowsByHolder = new Map<string, ElectedOfficial[]>();
      for (const row of allOfficials) {
        const key = holderIdentity(row);
        if (!key) continue;
        const list = officeRowsByHolder.get(key) ?? [];
        list.push(row);
        officeRowsByHolder.set(key, list);
      }
      const nppIds = winnerCandidates
        .filter((row) => row.isNPP && row.nppId)
        .map((row) => row.nppId!);
      const npps =
        nppIds.length > 0
          ? await nppsCollection(tx)
              .find({ _id: { $in: nppIds } }, { projection: { _id: 1, retiredAt: 1 } })
              .toArray()
          : [];
      const retiredNppIds = new Set(
        npps.filter((row) => row.retiredAt != null).map((row) => row._id.toHexString())
      );

      const officialOps: AnyBulkWriteOperation<ElectedOfficial>[] = [];
      const electionOps: AnyBulkWriteOperation<Election>[] = [];
      const nppOps: Array<{
        updateOne: {
          filter: Record<string, unknown>;
          update: Record<string, unknown>;
        };
      }> = [];
      const characterOps: typeof nppOps = [];
      const winningHolderKeys = new Set<string>();
      for (const election of ready) {
        for (const winner of election.terenaAssemblyMandate!.certification!.winners) {
          winningHolderKeys.add(
            winner.isNPP
              ? `npp:${winner.nppId ?? winner.characterId}`
              : `player:${winner.characterId}`
          );
        }
      }

      for (const election of ready) {
        const mandate = election.terenaAssemblyMandate!;
        const certification = mandate.certification!;
        const district = DISTRICTS.find((row) => row.id === election.state);
        const kind = terenaAssemblyElectionKind(election.electionType);
        if (!district || !kind) continue;
        const accepted: Array<{
          winner: TerenaAssemblyCertifiedWinner;
          candidate: ElectionCandidate;
        }> = [];
        for (const winner of certification.winners) {
          const candidate = candidateById.get(winner.candidateId);
          if (!candidate) continue;
          const offices = officeRowsByHolder.get(winner.identity) ?? [];
          const activeDuties = offices
            .filter((row) => (row.seatsHeld ?? 1) > 0)
            .map((row) => row.officeType);
          const currentMandate = offices.find(
            (row) => row.officeType === "terAssembly" && (row.seatsHeld ?? 1) > 0
          );
          const suspended = offices.some((row) => hasSuspendedTerenaDuties(row));
          const retired = winner.isNPP && winner.nppId ? retiredNppIds.has(winner.nppId) : false;
          const eligibility = terenaAssemblyCandidateEligibility({
            activeDuties,
            suspended,
            retired,
            heldConstituencyId: currentMandate?.constituencyId ?? null,
            targetConstituencyId: district.id,
            electionKind: kind,
          });
          if (eligibility.eligible) accepted.push({ winner, candidate });
        }

        if (kind === "special") {
          const winner = accepted[0];
          if (!winner) continue;
          const vacancy = election.terenaAssemblyVacancy;
          const districtId = vacancy?.constituencyId ?? election.state;
          const previous =
            allOfficials.find(
              (row) =>
                row.officeType === "terAssembly" &&
                row._id.toHexString() === (vacancy?.officeId ?? "") &&
                districtId === district.id
            ) ??
            allOfficials.find(
              (row) =>
                row.officeType === "terAssembly" &&
                !hasHolder(row) &&
                constituencyOf(row) === district.id
            );
          const term = {
            pollDate: mandate.pollDate,
            assumptionDate: civilDate,
            termEnd: vacancy?.termEnd ?? mandate.termEnd,
            cycle: previous?.terenaAssemblyTerm?.cycle ?? mandate.cycle,
            status: "sitting" as const,
          };
          const setFields: AssemblyMandateFields = {
            countryId: "TER",
            officeType: "terAssembly",
            state: district.plurality_province_id,
            constituencyId: district.id,
            characterId: winner.candidate.isNPP ? null : winner.candidate.characterId,
            characterName: winner.candidate.characterName,
            party: winner.winner.party,
            isNPP: winner.winner.isNPP,
            nppId: winner.winner.isNPP
              ? new ObjectId(winner.winner.nppId ?? winner.winner.characterId)
              : null,
            seatsHeld: 1,
            electedAt: now,
            termEnds: dateFromIso(term.termEnd),
            electionId: election._id,
            terenaAssemblyTerm: term,
            updatedAt: now,
          };
          if (previous) {
            if (previous.terenaAssemblyVacancy) {
              officialOps.push({
                updateOne: {
                  filter: {
                    _id: previous._id,
                    countryId: "TER",
                    officeType: "terAssembly",
                  },
                  update: {
                    $set: {
                      ...setFields,
                      "terenaAssemblyVacancy.status": "filled",
                    },
                  },
                },
              });
            } else {
              officialOps.push({
                updateOne: {
                  filter: {
                    _id: previous._id,
                    countryId: "TER",
                    officeType: "terAssembly",
                  },
                  update: { $set: setFields },
                },
              });
            }
          } else {
            const document: ElectedOfficial = {
              ...setFields,
              _id: new ObjectId(),
              createdAt: now,
            };
            officialOps.push({ insertOne: { document } });
          }
          (winner.winner.isNPP ? nppOps : characterOps).push({
            updateOne: {
              filter: {
                _id: winner.candidate.isNPP ? winner.candidate.nppId : winner.candidate.characterId,
                countryId: "TER",
              },
              update: {
                $set: {
                  currentOffice: {
                    type: "terAssembly",
                    state: district.plurality_province_id,
                    constituencyId: district.id,
                    seatsHeld: 1,
                    termEnds: dateFromIso(term.termEnd),
                  },
                  updatedAt: now,
                },
              },
            },
          });
          electionOps.push({
            updateOne: {
              filter: {
                _id: election._id,
                "terenaAssemblyMandate.assumedAt": { $exists: false },
              },
              update: {
                $set: {
                  "terenaAssemblyMandate.assumedAt": now,
                  "terenaAssemblyMandate.assumedTurn": currentTurn,
                  "terenaAssemblyMandate.assumedCount": 1,
                  updatedAt: now,
                },
              },
            },
          });
          result.assumptions += 1;
          continue;
        }

        // Regular cohort: replace the district's sitting mandates with the
        // certified cohort, retaining only seats that have a lawful holder.
        const districtRows = allOfficials.filter(
          (row) => row.officeType === "terAssembly" && constituencyOf(row) === district.id
        );
        const outgoingHolderKeys = new Set(
          districtRows.map((row) => holderIdentity(row)).filter((key): key is string => !!key)
        );
        for (const holderKey of outgoingHolderKeys) {
          if (winningHolderKeys.has(holderKey)) continue;
          const rows = officeRowsByHolder.get(holderKey) ?? [];
          const holder = rows[0];
          if (!holder) continue;
          const holderFilter = holder.nppId
            ? { _id: holder.nppId, countryId: "TER" }
            : { _id: holder.characterId, countryId: "TER" };
          (holder.nppId ? nppOps : characterOps).push({
            updateOne: {
              filter: { ...holderFilter, "currentOffice.type": "terAssembly" },
              update: { $set: { currentOffice: null, updatedAt: now } },
            },
          });
        }
        const legacyIds = districtRows
          .filter((row) => !row.constituencyId)
          .map((row) => ({ _id: row._id }));
        officialOps.push({
          deleteMany: {
            filter: {
              countryId: "TER",
              officeType: "terAssembly",
              $or: [{ constituencyId: district.id }, ...legacyIds],
            },
          },
        });
        const newTerm = {
          pollDate: mandate.pollDate,
          assumptionDate: mandate.assumptionDate,
          termEnd: mandate.termEnd,
          cycle: mandate.cycle,
          status: "sitting" as const,
        };
        for (const { winner, candidate } of accepted) {
          const holder = winner.isNPP
            ? {
                nppId: new ObjectId(winner.nppId ?? winner.characterId),
                characterId: null,
              }
            : {
                characterId: candidate.characterId,
                nppId: null,
              };
          const document: ElectedOfficial = {
            _id: new ObjectId(),
            countryId: "TER",
            officeType: "terAssembly",
            state: district.plurality_province_id,
            constituencyId: district.id,
            ...holder,
            characterName: candidate.characterName,
            party: winner.party,
            isNPP: winner.isNPP,
            seatsHeld: 1,
            electedAt: now,
            termEnds: dateFromIso(mandate.termEnd),
            electionId: election._id,
            terenaAssemblyTerm: newTerm,
            createdAt: now,
            updatedAt: now,
          };
          officialOps.push({ insertOne: { document } });
          (winner.isNPP ? nppOps : characterOps).push({
            updateOne: {
              filter: {
                _id: winner.isNPP
                  ? new ObjectId(winner.nppId ?? winner.characterId)
                  : candidate.characterId,
                countryId: "TER",
              },
              update: {
                $set: {
                  currentOffice: {
                    type: "terAssembly",
                    state: district.plurality_province_id,
                    constituencyId: district.id,
                    seatsHeld: 1,
                    termEnds: dateFromIso(mandate.termEnd),
                  },
                  updatedAt: now,
                },
              },
            },
          });
        }
        const unfilled = Math.max(0, district.seats - accepted.length);
        for (let i = 0; i < unfilled; i += 1) {
          const vacant: ElectedOfficial = {
            _id: new ObjectId(),
            countryId: "TER",
            officeType: "terAssembly",
            state: district.plurality_province_id,
            constituencyId: district.id,
            characterId: null,
            nppId: null,
            characterName: "Vacant",
            seatsHeld: 1,
            createdAt: now,
            updatedAt: now,
            terenaAssemblyTerm: newTerm,
          };
          officialOps.push({ insertOne: { document: vacant } });
        }
        electionOps.push({
          updateOne: {
            filter: {
              _id: election._id,
              "terenaAssemblyMandate.assumedAt": { $exists: false },
            },
            update: {
              $set: {
                "terenaAssemblyMandate.assumedAt": now,
                "terenaAssemblyMandate.assumedTurn": currentTurn,
                "terenaAssemblyMandate.assumedCount": accepted.length,
                updatedAt: now,
              },
            },
          },
        });
        result.assumptions += accepted.length;
      }
      if (officialOps.length > 0) {
        const written = await electedOfficialsCollection(tx).bulkWrite(officialOps, {
          ordered: true,
        });
        if (
          written.matchedCount === 0 &&
          written.upsertedCount === 0 &&
          written.modifiedCount === 0 &&
          written.insertedCount === 0
        )
          throw new Error("Assembly assumption wrote no native mandate");
      }
      if (electionOps.length > 0) {
        const written = await electionsCollection(tx).bulkWrite(electionOps);
        if (written.matchedCount !== electionOps.length)
          throw new Error("Assembly assumption custody changed concurrently");
      }
      if (nppOps.length > 0) await nppsCollection(tx).bulkWrite(nppOps as never[]);
      if (characterOps.length > 0)
        await charactersCollection(tx).bulkWrite(characterOps as never[]);
    }

    // Fresh native mandate snapshot for term/vacancy maintenance.
    const officials = await electedOfficialsCollection(tx)
      .find({ countryId: "TER", officeType: "terAssembly" })
      .toArray();
    if (officials.length === 0) return result;

    // Derive a term template for placeholder mandates created after resignation.
    const latestMandate = (await electionsCollection(tx)
      .find(
        {
          countryId: "TER",
          electionType: "terAssembly",
          "terenaAssemblyMandate.assumedAt": { $exists: true },
        },
        { projection: { terenaAssemblyMandate: 1 } }
      )
      .sort({ "terenaAssemblyMandate.assumptionDate": -1 })
      .limit(1)
      .toArray()
      .then((rows) => rows[0]?.terenaAssemblyMandate)) as AssemblyMandate | undefined;

    const placeholderOps: AnyBulkWriteOperation<ElectedOfficial>[] = [];
    const existingPlaceholders = new Map<string, number>();
    for (const official of officials) {
      if (hasHolder(official)) continue;
      const districtId = constituencyOf(official);
      existingPlaceholders.set(districtId, (existingPlaceholders.get(districtId) ?? 0) + 1);
    }
    for (const district of DISTRICTS) {
      const holders = officials
        .filter((row) => hasHolder(row) && constituencyOf(row) === district.id)
        .reduce((sum, row) => sum + (row.seatsHeld ?? 1), 0);
      const placeholders = existingPlaceholders.get(district.id) ?? 0;
      const missing = Math.max(0, district.seats - holders - placeholders);
      if (missing === 0) continue;
      const template =
        officials.find((row) => row.terenaAssemblyTerm && constituencyOf(row) === district.id)
          ?.terenaAssemblyTerm ??
        (latestMandate
          ? {
              pollDate: latestMandate.pollDate,
              assumptionDate: latestMandate.assumptionDate,
              termEnd: latestMandate.termEnd,
              cycle: latestMandate.cycle,
              status: "sitting" as const,
            }
          : {
              ...terenaAssemblyTermFor("2026-05-10", { termYears }),
              status: "sitting" as const,
            });
      for (let i = 0; i < missing; i += 1) {
        const doc: ElectedOfficial = {
          _id: new ObjectId(),
          countryId: "TER",
          officeType: "terAssembly",
          state: district.plurality_province_id,
          constituencyId: district.id,
          characterId: null,
          nppId: null,
          characterName: "Vacant",
          seatsHeld: 1,
          terenaAssemblyTerm: template,
          createdAt: now,
          updatedAt: now,
        };
        placeholderOps.push({ insertOne: { document: doc } });
        officials.push(doc);
      }
    }
    if (placeholderOps.length > 0) {
      await electedOfficialsCollection(tx).bulkWrite(placeholderOps);
    }

    const legacyTermEnd = (official: ElectedOfficial) => isoDate(official.termEnds);

    const existingSpecialElections = await electionsCollection(tx)
      .find(
        {
          countryId: "TER",
          electionType: "special_terAssembly",
          state: { $in: officials.map((official) => constituencyOf(official)) },
          status: { $in: ["upcoming", "active"] },
        },
        { projection: { _id: 1, state: 1 } }
      )
      .toArray();
    const specialElectionCache = new Map<string, string>();
    for (const election of existingSpecialElections) {
      const district = typeof election.state === "string" ? election.state : "";
      if (district) specialElectionCache.set(district, election._id.toHexString());
    }
    const officialOps: AnyBulkWriteOperation<ElectedOfficial>[] = [];
    const specialElectionInserts: Election[] = [];

    for (const official of officials) {
      if (!hasHolder(official)) continue;
      if (official.terenaAssemblyVacancy?.status === "scheduled") {
        officialOps.push({
          updateOne: {
            filter: {
              _id: official._id,
              "terenaAssemblyVacancy.receiptId": official.terenaAssemblyVacancy.receiptId,
            },
            update: { $set: { "terenaAssemblyVacancy.status": "filled", updatedAt: now } },
          },
        });
        result.vacanciesFilled++;
      }

      let term = official.terenaAssemblyTerm;
      if (!term) {
        const elected = isoDate(official.electedAt) ?? civilDate;
        const derived = terenaAssemblyTermFor(elected >= "2026-05-10" ? elected : "2026-05-10", {
          termYears,
        });
        const computedTermEnd = legacyTermEnd(official) ?? derived.termEnd;
        const pollYear = Number(computedTermEnd.slice(0, 4)) - termYears;
        const pollDate = `${pollYear}-05-12`;
        const safeTerm = (() => {
          try {
            return terenaAssemblyTermFor(pollDate, { termYears });
          } catch {
            return { ...derived, termEnd: computedTermEnd };
          }
        })();
        term = {
          pollDate: safeTerm.pollDate,
          assumptionDate: safeTerm.assumptionDate,
          termEnd: computedTermEnd,
          cycle: safeTerm.cycle,
          status: "sitting",
        };
        officialOps.push({
          updateOne: {
            filter: { _id: official._id, terenaAssemblyTerm: { $exists: false } },
            update: { $set: { terenaAssemblyTerm: term, updatedAt: now } },
          },
        });
        result.termsInitialized++;
      }

      if (civilDate >= term.termEnd && term.status !== "continued") {
        const continued = { ...term, status: "continued" as const, continuedAt: civilDate };
        officialOps.push({
          updateOne: {
            filter: { _id: official._id, "terenaAssemblyTerm.status": "sitting" },
            update: { $set: { terenaAssemblyTerm: continued, updatedAt: now } },
          },
        });
        term = continued;
        result.termsContinued++;
      }

      if (official.terenaAssemblyVacancy?.status === "pending") {
        officialOps.push({
          updateOne: {
            filter: { _id: official._id, "terenaAssemblyVacancy.status": "pending" },
            update: { $set: { "terenaAssemblyVacancy.status": "filled", updatedAt: now } },
          },
        });
        result.vacanciesFilled++;
      }
    }

    // Mid-term vacancies are rows whose holder is absent while the seat sits
    // inside a valid term. Resignation deletes the holder row, so missing seats
    // are represented by the placeholder mandate rows created above.
    for (const official of officials) {
      if (hasHolder(official)) continue;
      if (official.terenaAssemblyVacancy) continue;
      if (!official.terenaAssemblyTerm) continue;
      const termEnd = official.terenaAssemblyTerm.termEnd;
      if (civilDate >= termEnd) continue;
      if (civilDate < official.terenaAssemblyTerm.assumptionDate) continue;
      const constituencyId = constituencyOf(official);
      if (!DISTRICTS.some((row) => row.id === constituencyId)) continue;
      const calendar = terenaAssemblyVacancyCalendar({
        vacancyDate: civilDate,
        termEnd,
        termYears,
      });
      const receiptId = new ObjectId().toHexString();
      let electionId: string | undefined;
      if (calendar.specialRequired) {
        const cached = specialElectionCache.get(constituencyId);
        if (cached) {
          electionId = cached;
        } else {
          const primaryEndTurn = currentTurn + 4;
          const endTurn = currentTurn + 12;
          const specialPollDate = terenaCivilDateAtTurn(endTurn, startingYear, clock);
          const newElectionId = new ObjectId();
          specialElectionInserts.push({
            _id: newElectionId,
            countryId: "TER",
            electionType: "special_terAssembly",
            state: constituencyId,
            seatId: getSeatIdFromElection({
              countryId: "TER",
              electionType: "terAssembly",
              state: constituencyId,
            }),
            cycle: currentTurn,
            electionYear: Number(specialPollDate.slice(0, 4)),
            totalSeats: 1,
            status: "active",
            startTurn: currentTurn,
            primaryEndTurn,
            endTurn,
            startTime: now,
            primaryEndTime: atTurn(now, currentTurn, primaryEndTurn),
            endTime: atTurn(now, currentTurn, endTurn),
            durationHours: 12 * 24,
            primaryDurationHours: 4 * 24,
            terenaAssemblyVacancy: {
              receiptId,
              officeId: official._id.toHexString(),
              constituencyId,
              vacancyDate: civilDate,
              termEnd,
              regularPoll: calendar.regularPoll,
              regularAssumption: calendar.regularAssumption,
              specialPollDeadline: calendar.specialPollDeadline,
              winnerServes: "remainder_of_term",
              calendarResets: false,
            },
            terenaAssemblyMandate: {
              pollDate: specialPollDate,
              assumptionDate: specialPollDate,
              termEnd,
              cycle: Number(termEnd.slice(0, 4)),
            },
            createdAt: now,
            updatedAt: now,
          } satisfies Election);
          electionId = newElectionId.toHexString();
          specialElectionCache.set(constituencyId, electionId);
          result.specialElectionsScheduled++;
        }
      }
      const vacancy = {
        receiptId,
        vacancyDate: civilDate,
        turn: currentTurn,
        termEnd,
        regularPoll: calendar.regularPoll,
        regularAssumption: calendar.regularAssumption,
        specialRequired: calendar.specialRequired,
        specialPollDeadline: calendar.specialPollDeadline,
        status: calendar.specialRequired
          ? ("scheduled" as const)
          : ("no_special_election" as const),
        ...(electionId ? { electionId } : {}),
      };
      officialOps.push({
        updateOne: {
          filter: { _id: official._id, terenaAssemblyVacancy: { $exists: false } },
          update: { $set: { terenaAssemblyVacancy: vacancy, updatedAt: now } },
        },
      });
      result.vacanciesRecorded++;
    }

    if (specialElectionInserts.length > 0) {
      await electionsCollection(tx).insertMany(specialElectionInserts, { ordered: false });
      result.candidatesFiled += await fileTerenaAssemblyNpcCandidates(tx, {
        now,
        currentTurn,
        elections: specialElectionInserts,
      });
    }
    if (officialOps.length > 0) {
      await electedOfficialsCollection(tx).bulkWrite(officialOps);
    }

    const totalSeats = await getLiveLowerChamberSeats(tx, "TER");
    const speakerLifecycle = await processTerenaSpeakerLifecycle(tx, {
      now,
      currentTurn,
      civilDate,
      totalSeats,
    });
    result.speakerVacancies += speakerLifecycle.vacancies;
    result.speakerElectionsOpened += speakerLifecycle.opened;
    result.speakerElectionsCompleted += speakerLifecycle.completed;
    result.speakerElectionsTerminated += speakerLifecycle.terminated;
    result.speakersSeated += speakerLifecycle.completed;
    const speakerEvents = speakerLifecycle.events;

    if (
      result.certifications > 0 ||
      result.assumptions > 0 ||
      speakerLifecycle.opened > 0 ||
      speakerLifecycle.completed > 0 ||
      speakerLifecycle.terminated > 0
    ) {
      const message = [
        result.certifications > 0
          ? `${result.certifications} Assembly district counts certified.`
          : null,
        result.assumptions > 0
          ? `${result.assumptions} Assembly mandates taken up under the constitutional transition.`
          : null,
        ...speakerEvents,
      ]
        .filter(Boolean)
        .join(" ");
      await afterCommit(tx, async () => {
        try {
          const { createSystemNewsPost } = await import("@/lib/news");
          await createSystemNewsPost(message, "election", {
            db: unboundDb(tx),
            title: "National Assembly results certified",
          });
        } catch {
          /* A Chronicle outage must not undo a completed native transition. */
        }
      });
    }

    return result;
  });
}

export async function processTerenaAssemblyLifecyclePhase(
  now: Date,
  currentTurn?: number,
  dbOverride?: Db
) {
  const db: Db = dbOverride ?? (await (await import("@/lib/mongodb")).getDb());
  return processTerenaAssemblyLifecycle(db, now, currentTurn ?? 0);
}
