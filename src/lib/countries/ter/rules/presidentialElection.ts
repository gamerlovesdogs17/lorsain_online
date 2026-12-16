import { TURNS_PER_YEAR } from "@/lib/constants/calendar";
import { calendarTurn, type CalendarClock } from "@/lib/utils/gameDate";
import { terenaAssumptionDate, terenaRegularElectionOnOrAfter } from "./constitution";

export interface TerenaPresidentialMandate {
  version: "regular-rcv-1";
  pollDate: string;
  assumptionDate: string;
  certification?: {
    winnerCandidateId: string;
    winnerIdentity: string;
    countDigest: string;
    at: Date;
    turn: number;
  };
  assumedAt?: Date;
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

export function assertTerenaPresidentialMandate(
  value: TerenaPresidentialMandate | undefined
): asserts value is TerenaPresidentialMandate {
  if (
    !value ||
    value.version !== "regular-rcv-1" ||
    value.assumptionDate !== buildTerenaPresidentialMandate(value.pollDate).assumptionDate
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
    !isTerenaPresidentialElection(election) ||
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
  const next = new Date(`${mandate.assumptionDate}T00:00:00Z`);
  next.setUTCFullYear(next.getUTCFullYear() + 5);
  return next.toISOString().slice(0, 10);
}

export function terenaPresidentialCycle(pollDate: string, startingYear: number): number {
  buildTerenaPresidentialMandate(pollDate);
  const first = terenaRegularElectionOnOrAfter("president", `${startingYear}-01-01`);
  const cycle = (Number(pollDate.slice(0, 4)) - Number(first.slice(0, 4))) / 5 + 1;
  if (!Number.isSafeInteger(cycle) || cycle < 1)
    throw new Error("Presidential poll predates this native world");
  return cycle;
}
