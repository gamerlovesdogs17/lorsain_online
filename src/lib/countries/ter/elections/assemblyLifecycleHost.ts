/**
 * Terena Assembly lifecycle host.
 *
 * Initializes term metadata on sitting Assembly mandates, preserves the
 * incumbent Assembly when a regular term reaches June 1 without a certified
 * successor, and opens special remainder-term elections for qualifying
 * mid-term vacancies. It never invents a winner or changes the regular
 * constitutional calendar.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { Election } from "@/lib/db/types/election";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { getDb } from "@/lib/mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { MS_PER_TURN } from "@/lib/constants/turnTime";
import { getSeatIdFromElection } from "@/lib/seats/seatId";
import { terenaCivilDateAtTurn } from "../rules/presidentialElection";
import {
  addCivilYears,
  terenaAssemblyTermFor,
  terenaAssemblyVacancyCalendar,
} from "../rules/assemblyLifecycle";

export interface TerenaAssemblyLifecycleResult {
  termsInitialized: number;
  termsContinued: number;
  vacanciesRecorded: number;
  specialElectionsScheduled: number;
  vacanciesFilled: number;
}

function zero(): TerenaAssemblyLifecycleResult {
  return {
    termsInitialized: 0,
    termsContinued: 0,
    vacanciesRecorded: 0,
    specialElectionsScheduled: 0,
    vacanciesFilled: 0,
  };
}

function isoDate(value: Date | undefined): string | null {
  if (!value || !Number.isFinite(value.getTime())) return null;
  return value.toISOString().slice(0, 10);
}

function hasHolder(official: {
  characterId?: ObjectId | null;
  nppId?: ObjectId | null;
  seatsHeld?: number;
}): boolean {
  return (official.characterId != null || official.nppId != null) && (official.seatsHeld ?? 1) > 0;
}

function constituencyOf(official: {
  constituencyId?: string;
  constituency?: string;
  state?: string;
}): string {
  return official.constituencyId ?? official.constituency ?? official.state ?? "UNKNOWN";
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
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    {
      projection: {
        startingYear: 1,
        preIterationTurns: 1,
        preIteration: 1,
      },
    }
  );
  if (!state || typeof state.startingYear !== "number" || !Number.isInteger(state.startingYear))
    return result;
  if (state.preIteration?.active) return result;
  const civilDate = terenaCivilDateAtTurn(currentTurn, state.startingYear, {
    preIterationActive: false,
    preIterationTurns: state.preIterationTurns ?? 0,
  });

  const officials = await electedOfficialsCollection(db)
    .find({ countryId: "TER", officeType: "terAssembly" })
    .toArray();
  if (officials.length === 0) return result;
  const elections = await electionsCollection(db);

  const constituencyIds = [...new Set(officials.map((official) => constituencyOf(official)))];
  const existingSpecialElections = await elections
    .find(
      {
        countryId: "TER",
        electionType: "special_terAssembly",
        state: { $in: constituencyIds },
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
      // The writ closes only when a lawful holder occupies the seat again.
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

    const legacyTermEnd = isoDate(official.termEnds);
    let term = official.terenaAssemblyTerm;
    if (!term) {
      const elected = isoDate(official.electedAt) ?? civilDate;
      const derived = terenaAssemblyTermFor(elected >= "2026-05-10" ? elected : "2026-05-10");
      const computedTermEnd = legacyTermEnd ?? derived.termEnd;
      const pollYear = Number(computedTermEnd.slice(0, 4)) - 4;
      const pollDate = `${pollYear}-05-12`;
      const safeTerm = (() => {
        try {
          return terenaAssemblyTermFor(pollDate);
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
      // No certified successor exists in native custody. The sitting Assembly
      // remains in place until one is lawfully seated; the term calendar itself
      // is not silently extended.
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
      // A seat returned to a holder before the writ was issued closes the custody.
      officialOps.push({
        updateOne: {
          filter: { _id: official._id, "terenaAssemblyVacancy.status": "pending" },
          update: { $set: { "terenaAssemblyVacancy.status": "filled", updatedAt: now } },
        },
      });
      result.vacanciesFilled++;
    }
  }

  // Mid-term vacancies are rows whose holder is absent but the seat remains
  // inside a sitting term. The initial seated cohort has no holder gaps.
  for (const official of officials) {
    if (hasHolder(official)) continue;
    if (official.terenaAssemblyVacancy) continue;
    if (!official.terenaAssemblyTerm) continue;
    const termEnd = official.terenaAssemblyTerm.termEnd;
    if (civilDate >= termEnd) continue;
    if (civilDate < official.terenaAssemblyTerm.assumptionDate) continue;
    const constituencyId = constituencyOf(official);
    const calendar = terenaAssemblyVacancyCalendar({ vacancyDate: civilDate, termEnd });
    const receiptId = new ObjectId().toHexString();
    let electionId: string | undefined;
    if (calendar.specialRequired) {
      const cached = specialElectionCache.get(constituencyId);
      if (cached) {
        electionId = cached;
      } else {
        const atTurn = (turn: number) =>
          new Date(now.getTime() + (turn - currentTurn) * MS_PER_TURN);
        const primaryEndTurn = currentTurn + 4;
        const endTurn = currentTurn + 12;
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
          electionYear: Number(calendar.regularPoll.slice(0, 4)),
          totalSeats: 1,
          status: "active",
          startTurn: currentTurn,
          primaryEndTurn,
          endTurn,
          startTime: now,
          primaryEndTime: atTurn(primaryEndTurn),
          endTime: atTurn(endTurn),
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
            pollDate: calendar.regularPoll,
            assumptionDate: calendar.regularAssumption,
            termEnd: addCivilYears(calendar.regularAssumption, 4),
            cycle: Number(calendar.regularPoll.slice(0, 4)),
          },
          createdAt: now,
          updatedAt: now,
        });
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
      status: calendar.specialRequired ? ("scheduled" as const) : ("no_special_election" as const),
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
    await elections.insertMany(specialElectionInserts, { ordered: false });
  }
  if (officialOps.length > 0) {
    await electedOfficialsCollection(db).bulkWrite(officialOps);
  }

  return result;
}

export async function processTerenaAssemblyLifecyclePhase(now: Date, currentTurn?: number) {
  const db = await getDb();
  return processTerenaAssemblyLifecycle(db, now, currentTurn ?? 0);
}
