import constitution from "../data/terena_constitution.json";

export type TerenaNationalOffice = "president" | "terAssembly";
/** Offices incompatible with a sitting National Assembly mandate. Speaker and Cabinet service are compatible. */
export const TERENA_ASSEMBLY_INCOMPATIBLE_OFFICES = [
  "president",
  "governor",
  "constitutional_court_justice",
] as const;

function civilDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Expected a fictional ISO civil date");
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new Error("Invalid fictional civil date");
  return date;
}

/**
 * Canonical civil dates are independent of wall-clock processing intervals.
 * An operative term-length amendment can override the regular Assembly interval
 * without changing the anchored month, weekday or assumption rule.
 */
export function terenaRegularElectionOnOrAfter(
  office: TerenaNationalOffice,
  from: string,
  options?: { termYears?: number }
): string {
  const start = civilDate(from);
  const rule =
    office === "president"
      ? constitution.calendars.CALENDAR_PRESIDENTIAL_REGULAR
      : constitution.calendars.CALENDAR_ASSEMBLY_REGULAR;
  const intervalYears =
    office === "terAssembly" &&
    Number.isSafeInteger(options?.termYears) &&
    options!.termYears! > 0 &&
    options!.termYears! <= 12
      ? options!.termYears!
      : rule.interval_years;
  let year =
    rule.anchor_year +
    Math.max(0, Math.ceil((start.getUTCFullYear() - rule.anchor_year) / intervalYears)) *
      intervalYears;
  const weekday = rule.weekday === "saturday" ? 6 : 0;
  for (;;) {
    const first = new Date(Date.UTC(year, rule.month - 1, 1));
    const day = 1 + ((weekday - first.getUTCDay() + 7) % 7) + 7 * (rule.nth_weekday - 1);
    const result = new Date(Date.UTC(year, rule.month - 1, day));
    if (result >= start) return result.toISOString().slice(0, 10);
    year += intervalYears;
  }
}

export function terenaAssumptionDate(office: TerenaNationalOffice, electionDate: string): string {
  const date = civilDate(electionDate);
  const rule = (
    office === "president"
      ? constitution.calendars.CALENDAR_PRESIDENTIAL_REGULAR
      : constitution.calendars.CALENDAR_ASSEMBLY_REGULAR
  ).assumption_of_office;
  return new Date(
    Date.UTC(date.getUTCFullYear() + rule.year_offset_from_election, rule.month - 1, rule.day)
  )
    .toISOString()
    .slice(0, 10);
}

/** Acting service preserves identities and never creates an elected term. */
export function terenaActingSuccessor(
  holders: Readonly<Record<string, string | null>>,
  unavailable: ReadonlySet<string> = new Set()
): string | null {
  for (const office of constitution.presidential_vacancy.acting_succession_office_ids) {
    const id = holders[office];
    if (id && !unavailable.has(id)) return id;
  }
  return null;
}

export function terenaVacancyCalendar(vacancyDate: string) {
  const vacancy = civilDate(vacancyDate);
  const regularPoll = terenaRegularElectionOnOrAfter("president", vacancyDate);
  const daysToRegularPoll = (civilDate(regularPoll).getTime() - vacancy.getTime()) / 86_400_000;
  const special = constitution.presidential_vacancy.special_election;
  const deadline = new Date(
    vacancy.getTime() + special.must_occur_within_days_of_vacancy * 86_400_000
  );
  return {
    regularPoll,
    regularAssumption: terenaAssumptionDate("president", regularPoll),
    daysToRegularPoll,
    specialRequired: daysToRegularPoll > special.required_if_more_than_days_before_regular_election,
    specialPollDeadline: deadline.toISOString().slice(0, 10),
  };
}

/** Strictly more than half of the actual civil term counts; acting service never does. */
export function terenaRemainderCountsAsElectedTerm(input: {
  assumptionDate: string;
  termStart: string;
  termEnd: string;
  acting: boolean;
}) {
  const start = civilDate(input.termStart).getTime();
  const end = civilDate(input.termEnd).getTime();
  const assumption = civilDate(input.assumptionDate).getTime();
  const expectedEnd = civilDate(input.termStart);
  expectedEnd.setUTCFullYear(
    expectedEnd.getUTCFullYear() +
      constitution.presidential_vacancy.term_limit_treatment.normal_elected_term_years
  );
  if (end !== expectedEnd.getTime() || assumption < start || assumption >= end)
    throw new Error("Invalid constitutional remainder term");
  return !input.acting && (end - assumption) * 2 > end - start;
}
