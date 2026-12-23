import { TURNS_PER_YEAR } from "@/lib/constants/calendar";
import { calendarTurn, type CalendarClock } from "@/lib/utils/gameDate";
import {
  terenaAssumptionDate,
  terenaRegularElectionOnOrAfter,
  terenaRemainderCountsAsElectedTerm,
  terenaVacancyCalendar,
} from "./constitution";

export type TerenaPresidentialVacancyCause =
  "resignation" | "death" | "recall" | "impeachment" | "other";

export interface TerenaSpecialPresidentialTerms {
  /** Original vacancy receipt; replacement acting service keeps this anchor. */
  vacancyOriginReceiptId: string;
  cause: TerenaPresidentialVacancyCause;
  vacancyCivilDate: string;
  regularPoll: string;
  termStart: string;
  termEnd: string;
  /** True when the served remainder is longer than half of the vacated term. */
  countsAsElectedTerm: boolean;
}

export interface TerenaPresidentialMandate {
  version: "regular-rcv-1" | "special-remainder-1";
  pollDate: string;
  assumptionDate: string;
  special?: TerenaSpecialPresidentialTerms;
  certification?: {
    winnerCandidateId: string;
    winnerIdentity: string;
    countDigest: string;
    at: Date;
    turn: number;
  };
  assumedAt?: Date;
  actingAppointment?: {
    vacancyReceiptId: string;
    presidentOfficeId: string;
    civilDate: string;
    turn: number;
    at: Date;
  };
  ballotHold?: { turn: number; at: string; reason: string };
}

export interface TerenaPresidentialVacancy {
  receiptId: string;
  officeId: string;
  vacatedHolder: string;
  cause: TerenaPresidentialVacancyCause;
  civilDate: string;
  turn: number;
  origin?: { receiptId: string; civilDate: string; turn: number };
  unavailableHolders?: string[];
}

/** Replacement acting service does not restart the constitutional vacancy deadline. */
export function terenaResignationVacancy(input: {
  receiptId: string;
  officeId: string;
  vacatedHolder: string;
  civilDate: string;
  turn: number;
  prior?: TerenaPresidentialVacancy;
}): TerenaPresidentialVacancy {
  parseCivilDate(input.civilDate);
  if (
    !input.receiptId ||
    !input.officeId ||
    !/^(npp|player):[a-f\d]{24}$/.test(input.vacatedHolder) ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1
  )
    throw new Error("Invalid native presidential resignation custody");
  const prior = input.prior;
  if (prior) {
    parseCivilDate(prior.civilDate);
    if (
      !prior.receiptId ||
      !Number.isSafeInteger(prior.turn) ||
      prior.turn < 1 ||
      !/^(npp|player):[a-f\d]{24}$/.test(prior.vacatedHolder) ||
      prior.unavailableHolders?.some((holder) => !/^(npp|player):[a-f\d]{24}$/.test(holder))
    )
      throw new Error("Invalid prior presidential vacancy custody");
  }
  if (
    prior &&
    (prior.officeId !== input.officeId ||
      prior.civilDate > input.civilDate ||
      prior.turn > input.turn ||
      prior.receiptId === input.receiptId)
  )
    throw new Error("Acting replacement requires the existing constitutional vacancy");
  const origin = prior
    ? (prior.origin ?? { receiptId: prior.receiptId, civilDate: prior.civilDate, turn: prior.turn })
    : undefined;
  if (origin) {
    parseCivilDate(origin.civilDate);
    if (
      !origin.receiptId ||
      !Number.isSafeInteger(origin.turn) ||
      origin.turn < 1 ||
      origin.civilDate > prior!.civilDate ||
      origin.turn > prior!.turn
    )
      throw new Error("Invalid original presidential vacancy custody");
  }
  return {
    receiptId: input.receiptId,
    officeId: input.officeId,
    vacatedHolder: input.vacatedHolder,
    cause: "resignation",
    civilDate: input.civilDate,
    turn: input.turn,
    ...(origin ? { origin } : {}),
    unavailableHolders: [
      ...new Set([
        ...(prior?.unavailableHolders ?? []),
        ...(prior ? [prior.vacatedHolder] : []),
        input.vacatedHolder,
      ]),
    ],
  };
}

export function assertTerenaPresidentElectContinuity(input: {
  vacancy?: TerenaPresidentialVacancy;
  mandate: TerenaPresidentialMandate;
  officeId: string;
  turn: number;
  civilDate: string;
}): void {
  const { vacancy, mandate, officeId, turn, civilDate } = input;
  assertTerenaPresidentialMandate(mandate);
  parseCivilDate(civilDate);
  if (
    !vacancy ||
    !["resignation", "death", "recall", "impeachment", "other"].includes(vacancy.cause) ||
    !vacancy.receiptId ||
    vacancy.officeId !== officeId ||
    vacancy.turn !== turn ||
    vacancy.civilDate !== civilDate ||
    !mandate.certification ||
    vacancy.turn < mandate.certification.turn ||
    civilDate < mandate.pollDate ||
    civilDate >= mandate.assumptionDate ||
    mandate.actingAppointment ||
    mandate.assumedAt
  )
    throw new Error("Terena acting appointment requires current native vacancy custody");
}

/** The observed civil date of a native period, excluding the founding interval. */
export function terenaCivilDateAtTurn(
  rawTurn: number,
  startingYear: number,
  clock?: CalendarClock
): string {
  if (!Number.isSafeInteger(rawTurn) || rawTurn < 1 || !Number.isSafeInteger(startingYear))
    throw new Error("Invalid native calendar position");
  if (clock?.preIterationActive) throw new Error("Founding interval has no civil vacancy date");
  if (!Number.isSafeInteger(clock?.preIterationTurns ?? 0) || (clock?.preIterationTurns ?? 0) < 0)
    throw new Error("Invalid founding calendar offset");
  const period = calendarTurn(rawTurn, clock) - 1;
  const year = startingYear + Math.floor(period / TURNS_PER_YEAR);
  const month = Math.floor((period % TURNS_PER_YEAR) / 4);
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, 1 + Math.floor(((period % 4) * days) / 4)))
    .toISOString()
    .slice(0, 10);
}

function parseCivilDate(value: string): Date {
  const date = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new Error("Invalid Terena civil date");
  return date;
}

/** Four native periods span each actual month; civil dates remain exact metadata. */
export function terenaCivilDateTurn(
  value: string,
  startingYear: number,
  clock?: CalendarClock
): number {
  const date = parseCivilDate(value);
  if (!Number.isSafeInteger(startingYear)) throw new Error("Invalid calendar starting year");
  if (!Number.isSafeInteger(clock?.preIterationTurns ?? 0) || (clock?.preIterationTurns ?? 0) < 0)
    throw new Error("Invalid founding calendar offset");
  const days = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return (
    1 +
    (date.getUTCFullYear() - startingYear) * TURNS_PER_YEAR +
    date.getUTCMonth() * (TURNS_PER_YEAR / 12) +
    ((date.getUTCDate() - 1) * (TURNS_PER_YEAR / 12)) / days +
    (clock?.preIterationTurns ?? 0)
  );
}

export function terenaCivilDateReached(
  value: string,
  rawTurn: number,
  startingYear: number,
  clock?: CalendarClock
): boolean {
  if (!Number.isSafeInteger(rawTurn) || rawTurn < 0) throw new Error("Invalid native turn");
  if (clock?.preIterationActive) return false;
  return calendarTurn(rawTurn, clock) >= terenaCivilDateTurn(value, startingYear);
}

export function buildTerenaPresidentialMandate(pollDate: string): TerenaPresidentialMandate {
  parseCivilDate(pollDate);
  if (terenaRegularElectionOnOrAfter("president", pollDate) !== pollDate)
    throw new Error("Presidential poll does not follow Terena's regular calendar");
  return {
    version: "regular-rcv-1",
    pollDate,
    assumptionDate: terenaAssumptionDate("president", pollDate),
  };
}

export function buildTerenaSpecialPresidentialMandate(input: {
  pollDate: string;
  terms: TerenaSpecialPresidentialTerms;
}): TerenaPresidentialMandate {
  const { pollDate, terms } = input;
  parseCivilDate(pollDate);
  parseCivilDate(terms.vacancyCivilDate);
  const calendar = terenaVacancyCalendar(terms.vacancyCivilDate);
  if (!calendar.specialRequired) throw new Error("No special presidential election is required");
  if (terms.regularPoll !== calendar.regularPoll)
    throw new Error("Special presidential poll must preserve the regular calendar");
  if (terms.termEnd !== calendar.regularAssumption)
    throw new Error("Special presidential term must end with the regular assumption");
  if (pollDate <= terms.vacancyCivilDate || pollDate > calendar.specialPollDeadline)
    throw new Error("Special presidential poll is outside the constitutional 90-day window");
  if (pollDate >= terms.regularPoll)
    throw new Error("Special presidential poll must precede the regular election");
  if (!terms.vacancyOriginReceiptId) throw new Error("Special poll requires its vacancy origin");
  const countsAsElectedTerm = terenaRemainderCountsAsElectedTerm({
    assumptionDate: pollDate,
    termStart: terms.termStart,
    termEnd: terms.termEnd,
    acting: false,
  });
  return {
    version: "special-remainder-1",
    pollDate,
    assumptionDate: pollDate,
    special: { ...terms, countsAsElectedTerm },
  };
}

export function assertTerenaPresidentialMandate(
  value: TerenaPresidentialMandate | undefined
): asserts value is TerenaPresidentialMandate {
  if (!value) throw new Error("Missing or inconsistent Terena presidential mandate");
  if (value.version === "regular-rcv-1") {
    if (value.assumptionDate !== buildTerenaPresidentialMandate(value.pollDate).assumptionDate)
      throw new Error("Missing or inconsistent Terena presidential mandate");
    return;
  }
  if (value.version !== "special-remainder-1" || !value.special)
    throw new Error("Missing or inconsistent Terena presidential mandate");
  const expected = buildTerenaSpecialPresidentialMandate({
    pollDate: value.pollDate,
    terms: value.special,
  });
  if (
    value.assumptionDate !== expected.assumptionDate ||
    value.special.countsAsElectedTerm !== expected.special!.countsAsElectedTerm
  )
    throw new Error("Missing or inconsistent Terena presidential mandate");
}

export function isTerenaPresidentialElection(
  election?: { countryId?: string; electionType: string } | null
): boolean {
  return election?.countryId === "TER" && election.electionType === "president";
}

export function mustUseTerenaPresidentialLifecycle(election: {
  countryId?: string;
  electionType: string;
}): boolean {
  return (
    election.countryId === "TER" &&
    ["president", "special_president"].includes(election.electionType)
  );
}

export function isTerenaRankedPresidentialElection(
  election?: {
    countryId?: string;
    electionType: string;
    state: string;
    totalSeats?: number;
    cycle: number;
    terenaPresidentialMandate?: TerenaPresidentialMandate;
  } | null
): boolean {
  if (
    !election ||
    !mustUseTerenaPresidentialLifecycle(election) ||
    election.state !== "TER" ||
    election.totalSeats !== 1 ||
    !Number.isSafeInteger(election.cycle) ||
    election.cycle < 1
  )
    return false;
  try {
    assertTerenaPresidentialMandate(election.terenaPresidentialMandate);
    return true;
  } catch {
    return false;
  }
}

export function terenaPresidentialTermEnd(mandate: TerenaPresidentialMandate): string {
  assertTerenaPresidentialMandate(mandate);
  if (mandate.special) return mandate.special.termEnd;
  const next = new Date(`${mandate.assumptionDate}T00:00:00Z`);
  next.setUTCFullYear(next.getUTCFullYear() + 5);
  return next.toISOString().slice(0, 10);
}

export function terenaSpecialPresidentialCycle(regularPoll: string, startingYear: number): number {
  return terenaPresidentialCycle(regularPoll, startingYear);
}

export function terenaPresidentialCycle(pollDate: string, startingYear: number): number {
  buildTerenaPresidentialMandate(pollDate);
  const first = terenaRegularElectionOnOrAfter("president", `${startingYear}-01-01`);
  const cycle = (Number(pollDate.slice(0, 4)) - Number(first.slice(0, 4))) / 5 + 1;
  if (!Number.isSafeInteger(cycle) || cycle < 1)
    throw new Error("Presidential poll predates this native world");
  return cycle;
}
