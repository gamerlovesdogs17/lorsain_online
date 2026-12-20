/**
 * Pure Terena Assembly term and vacancy rules.
 *
 * Regular terms follow the constitutional calendar: second Sunday in May, with
 * members taking their seats on June 1. A ratified term-length amendment can
 * set the interval for the next regular poll without changing a sitting
 * member's mandate. A mid-term vacancy triggers a special election only when
 * more than 180 days remain before the next regular poll. A special winner
 * serves the remainder of the sitting term without resetting the regular
 * calendar.
 */
import { terenaAssumptionDate, terenaRegularElectionOnOrAfter } from "./constitution";
import { terenaCivilDateTurn } from "./presidentialElection";

export interface TerenaAssemblyTerm {
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  cycle: number;
}

export interface TerenaAssemblyTimeline extends TerenaAssemblyTerm {
  startTurn: number;
  primaryEndTurn: number;
  endTurn: number;
  assumptionTurn: number;
}

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid Terena civil date");
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new Error("Invalid Terena civil date");
  return date;
}

export function addCivilYears(value: string, years: number): string {
  const date = parseDate(value);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
}

export function terenaAssemblyTermFor(
  pollDate: string,
  options?: { termYears?: number }
): TerenaAssemblyTerm {
  const termYears =
    Number.isSafeInteger(options?.termYears) && options!.termYears! > 0 && options!.termYears! <= 12
      ? options!.termYears!
      : 4;
  const poll = terenaRegularElectionOnOrAfter("terAssembly", pollDate, { termYears });
  if (poll !== pollDate) throw new Error("Assembly poll does not follow the regular calendar");
  const assumptionDate = terenaAssumptionDate("terAssembly", pollDate);
  const assumption = parseDate(assumptionDate);
  return {
    pollDate,
    assumptionDate,
    termEnd: `${assumption.getUTCFullYear() + termYears}-${assumptionDate.slice(5)}`,
    cycle: assumption.getUTCFullYear(),
  };
}

export function terenaAssemblyRegularTimeline(input: {
  startingYear: number;
  pollDate: string;
  termYears?: number;
}): TerenaAssemblyTimeline {
  const term = terenaAssemblyTermFor(input.pollDate, { termYears: input.termYears });
  const pollTurn = terenaCivilDateTurn(term.pollDate, input.startingYear);
  if (!Number.isFinite(pollTurn) || pollTurn < 6)
    throw new Error("Terena Assembly poll has no valid turn position");
  const endTurn = Math.ceil(pollTurn);
  const primaryEndTurn = Math.max(5, endTurn - 8);
  const startTurn = Math.max(1, primaryEndTurn - 30);
  const assumptionTurn = Math.ceil(terenaCivilDateTurn(term.assumptionDate, input.startingYear));
  return { ...term, startTurn, primaryEndTurn, endTurn, assumptionTurn };
}

export function terenaNextRegularAssemblyPoll(input: {
  startingYear: number;
  afterPollDate?: string;
  termYears?: number;
}): string {
  const from = input.afterPollDate
    ? `${Number(input.afterPollDate.slice(0, 4)) + 1}-01-01`
    : `${input.startingYear}-01-01`;
  return terenaRegularElectionOnOrAfter("terAssembly", from, { termYears: input.termYears });
}

export interface TerenaAssemblyVacancyCalendar {
  vacancyDate: string;
  termEnd: string;
  regularPoll: string;
  regularAssumption: string;
  daysToRegularPoll: number;
  specialRequired: boolean;
  specialPollDeadline: string;
  winnerServes: "remainder_of_term";
  calendarResets: false;
}

export function terenaAssemblyVacancyCalendar(input: {
  vacancyDate: string;
  termEnd: string;
  termYears?: number;
  daysBeforeRegularPollThreshold?: number;
  specialElectionDeadlineDays?: number;
}): TerenaAssemblyVacancyCalendar {
  const vacancy = parseDate(input.vacancyDate);
  const termEnd = parseDate(input.termEnd);
  if (vacancy >= termEnd) throw new Error("Assembly vacancy falls outside the sitting term");
  const regularPoll = terenaRegularElectionOnOrAfter(
    "terAssembly",
    vacancy.toISOString().slice(0, 10),
    { termYears: input.termYears }
  );
  const regularPollDate = parseDate(regularPoll);
  const daysToRegularPoll = Math.round(
    (regularPollDate.getTime() - vacancy.getTime()) / 86_400_000
  );
  const threshold = input.daysBeforeRegularPollThreshold ?? 180;
  const deadlineDays = input.specialElectionDeadlineDays ?? 90;
  const deadline = new Date(vacancy.getTime() + deadlineDays * 86_400_000);
  return {
    vacancyDate: input.vacancyDate,
    termEnd: input.termEnd,
    regularPoll,
    regularAssumption: terenaAssumptionDate("terAssembly", regularPoll),
    daysToRegularPoll,
    specialRequired: daysToRegularPoll > threshold,
    specialPollDeadline: deadline.toISOString().slice(0, 10),
    winnerServes: "remainder_of_term",
    calendarResets: false,
  };
}
