import { ObjectId, type Db } from "mongodb";
import { boundSession } from "@/lib/db/sessionDb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { MS_PER_TURN } from "@/lib/constants/turnTime";
import { getSeatIdFromElection } from "@/lib/seats/seatId";
import { assertTerenaConstitutionalTarget } from "../constitutionalTarget";
import { terenaVacancyCalendar } from "../rules/constitution";
import {
  buildTerenaSpecialPresidentialMandate,
  terenaCivilDateTurn,
  terenaSpecialPresidentialCycle,
  type TerenaPresidentialVacancyCause,
} from "../rules/presidentialElection";

/**
 * Creates the constitutional special presidential contest for a permanent
 * vacancy when more than 180 days remain before the regular election. The
 * contest fills only the remainder and never moves the regular calendar.
 * Runs inside the vacancy transaction; repeated acting changes reuse the
 * original vacancy's contest.
 */
export async function scheduleTerenaSpecialPresidentialElection(
  db: Db,
  input: {
    office: ElectedOfficial;
    cause: TerenaPresidentialVacancyCause;
    civilDate: string;
    turn: number;
    originReceiptId: string;
    now: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!boundSession(db))
    throw new Error("Special presidential scheduling requires the native vacancy transaction");
  if (input.office.countryId !== "TER" || input.office.officeType !== "president") return null;
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { preset: 1, startingYear: 1 } }
  );
  if (state?.preset !== "2028-default") return null;
  if (state.startingYear !== 2028)
    throw new Error("Special presidential scheduling has no native calendar anchor");
  const calendar = terenaVacancyCalendar(input.civilDate);
  if (!calendar.specialRequired) return null;
  const termEnd = input.office.termEnds?.toISOString().slice(0, 10);
  if (termEnd !== calendar.regularAssumption)
    throw new Error("Special presidential poll cannot change the constitutional term calendar");
  const termStartDate = new Date(`${calendar.regularAssumption}T00:00:00Z`);
  termStartDate.setUTCFullYear(termStartDate.getUTCFullYear() - 5);
  const termStart = termStartDate.toISOString().slice(0, 10);
  const pollDate =
    calendar.specialPollDeadline < calendar.regularPoll
      ? calendar.specialPollDeadline
      : new Date(new Date(`${calendar.regularPoll}T00:00:00Z`).getTime() - 86_400_000)
          .toISOString()
          .slice(0, 10);
  const mandate = buildTerenaSpecialPresidentialMandate({
    pollDate,
    terms: {
      vacancyOriginReceiptId: input.originReceiptId,
      cause: input.cause,
      vacancyCivilDate: input.civilDate,
      regularPoll: calendar.regularPoll,
      termStart,
      termEnd: calendar.regularAssumption,
      countsAsElectedTerm: false,
    },
  });
  const existing = await electionsCollection(db).findOne({
    countryId: "TER",
    electionType: "special_president",
    "terenaPresidentialMandate.special.vacancyOriginReceiptId": input.originReceiptId,
  });
  if (existing) return existing;
  const alreadyRunning = await electionsCollection(db).findOne({
    countryId: "TER",
    electionType: "special_president",
    status: { $in: ["upcoming", "active"] },
  });
  if (alreadyRunning) return alreadyRunning;
  const endTurn = Math.ceil(terenaCivilDateTurn(pollDate, state.startingYear));
  const startTurn = input.turn;
  if (endTurn <= startTurn)
    throw new Error("Special presidential poll deadline has already passed");
  const primaryEndTurn = Math.min(
    endTurn - 1,
    startTurn + Math.max(1, Math.floor((endTurn - startTurn) / 2))
  );
  const cycle = terenaSpecialPresidentialCycle(calendar.regularPoll, state.startingYear);
  const atTurn = (value: number) =>
    new Date(input.now.getTime() + (value - startTurn) * MS_PER_TURN);
  const status = input.turn >= startTurn ? "active" : "upcoming";
  const _id = new ObjectId();
  await electionsCollection(db).insertOne({
    _id,
    countryId: "TER",
    electionType: "special_president",
    state: "TER",
    seatId: getSeatIdFromElection({
      countryId: "TER",
      electionType: "special_president",
      state: "TER",
    }),
    cycle,
    electionYear: Number(pollDate.slice(0, 4)),
    totalSeats: 1,
    status,
    startTurn,
    primaryEndTurn,
    endTurn,
    startTime: atTurn(startTurn),
    primaryEndTime: atTurn(primaryEndTurn),
    endTime: atTurn(endTurn),
    durationHours: Math.max(1, endTurn - startTurn) * 24,
    primaryDurationHours: Math.max(1, primaryEndTurn - startTurn) * 24,
    terenaPresidentialMandate: mandate,
    terenaPresidentialVacancyCause: input.cause,
    createdAt: input.now,
    updatedAt: input.now,
  } as never);
  return { _id, pollDate, endTurn };
}

export async function loadActiveTerenaPresidentialVacancyOffice(db: Db) {
  return electedOfficialsCollection(db).findOne({
    countryId: "TER",
    officeType: "president",
  });
}
