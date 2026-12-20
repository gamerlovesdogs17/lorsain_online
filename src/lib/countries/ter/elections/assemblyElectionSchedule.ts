import { ObjectId, type Db } from "mongodb";
import type { ElectionStatus } from "@/lib/db/types/election";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { MS_PER_TURN } from "@/lib/constants/turnTime";
import { buildSeatId } from "@/lib/seats/seatId";
import geography from "../data/terena_geography.json";
import {
  terenaAssemblyRegularTimeline,
  terenaNextRegularAssemblyPoll,
} from "../rules/assemblyLifecycle";

const DISTRICTS = geography.constituencies as readonly {
  id: string;
  seats: number;
}[];

export interface AssemblyScheduleElection {
  _id: ObjectId;
  electionType: string;
  status: ElectionStatus;
  startTurn?: number;
  terenaAssemblyMandate?: {
    pollDate: string;
    assumptionDate: string;
    termEnd: string;
    cycle: number;
    certification?: unknown;
    assumedAt?: Date;
  };
}

export function atTurn(now: Date, baseTurn: number, turn: number) {
  return new Date(now.getTime() + (turn - baseTurn) * MS_PER_TURN);
}

/** Schedule the next regular Assembly cohort under the operative term length. */
export async function ensureRegularAssemblyElection(input: {
  tx: Db;
  state: {
    startingYear: number;
    currentTurn: number;
    preset?: string;
    preIteration?: { active?: boolean };
    preIterationTurns?: number;
  };
  turn: number;
  now: Date;
  civilDate: string;
  termYears: number;
  clock: { preIterationActive?: boolean; preIterationTurns?: number };
  elections: AssemblyScheduleElection[];
  result: { regularElectionsScheduled: number };
}) {
  const { tx, state, turn, now, termYears, elections, result } = input;
  const regular = elections.filter((row) => row.electionType === "terAssembly");
  const pending = regular.filter(
    (row) =>
      row.status === "upcoming" ||
      row.status === "active" ||
      (row.terenaAssemblyMandate?.certification && !row.terenaAssemblyMandate.assumedAt)
  );
  if (pending.length > 0) return;
  const latestPoll = regular
    .map((row) => row.terenaAssemblyMandate?.pollDate)
    .filter((value): value is string => typeof value === "string")
    .sort()
    .at(-1);
  let pollDate = terenaNextRegularAssemblyPoll({
    startingYear: state.startingYear,
    afterPollDate: latestPoll ?? "2026-05-10",
    termYears,
  });
  let timeline = terenaAssemblyRegularTimeline({
    startingYear: state.startingYear,
    pollDate,
    termYears,
  });
  let cycles = 0;
  while (turn > timeline.endTurn && cycles < 12) {
    pollDate = terenaNextRegularAssemblyPoll({
      startingYear: state.startingYear,
      afterPollDate: pollDate,
      termYears,
    });
    timeline = terenaAssemblyRegularTimeline({
      startingYear: state.startingYear,
      pollDate,
      termYears,
    });
    cycles += 1;
  }
  if (turn > timeline.endTurn) return;
  const status: ElectionStatus = turn >= timeline.startTurn ? "active" : "upcoming";
  const docs = DISTRICTS.map((district) => ({
    _id: new ObjectId(),
    countryId: "TER",
    electionType: "terAssembly",
    state: district.id,
    seatId: buildSeatId("TER", "terAssembly", district.id),
    cycle: timeline.cycle,
    electionYear: Number(timeline.pollDate.slice(0, 4)),
    totalSeats: district.seats,
    status,
    startTurn: timeline.startTurn,
    primaryEndTurn: timeline.primaryEndTurn,
    endTurn: timeline.endTurn,
    startTime: atTurn(now, turn, timeline.startTurn),
    primaryEndTime: atTurn(now, turn, timeline.primaryEndTurn),
    endTime: atTurn(now, turn, timeline.endTurn),
    durationHours: Math.max(1, timeline.endTurn - timeline.startTurn) * 24,
    primaryDurationHours: Math.max(1, timeline.primaryEndTurn - timeline.startTurn) * 24,
    terenaAssemblyMandate: {
      pollDate: timeline.pollDate,
      assumptionDate: timeline.assumptionDate,
      termEnd: timeline.termEnd,
      cycle: timeline.cycle,
    },
    createdAt: now,
    updatedAt: now,
  })) as unknown as AssemblyScheduleElection[];
  await electionsCollection(tx).insertMany(docs as never[], { ordered: false });
  elections.push(...docs);
  result.regularElectionsScheduled += docs.length;
}
