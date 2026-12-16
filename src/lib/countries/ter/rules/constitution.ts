import constitution from "../data/terena_constitution.json";

export type TerenaNationalOffice = "president" | "terAssembly";

function civilDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Expected a fictional ISO civil date");
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new Error("Invalid fictional civil date");
  return date;
}

/** Canonical civil dates are independent of wall-clock processing intervals. */
export function terenaRegularElectionOnOrAfter(office: TerenaNationalOffice, from: string): string {
  const start = civilDate(from);
  const rule =
    office === "president"
      ? constitution.calendars.CALENDAR_PRESIDENTIAL_REGULAR
      : constitution.calendars.CALENDAR_ASSEMBLY_REGULAR;
  let year =
    rule.anchor_year +
    Math.max(0, Math.ceil((start.getUTCFullYear() - rule.anchor_year) / rule.interval_years)) *
      rule.interval_years;
  const weekday = rule.weekday === "saturday" ? 6 : 0;
  for (;;) {
    const first = new Date(Date.UTC(year, rule.month - 1, 1));
    const day = 1 + ((weekday - first.getUTCDay() + 7) % 7) + 7 * (rule.nth_weekday - 1);
    const result = new Date(Date.UTC(year, rule.month - 1, day));
    if (result >= start) return result.toISOString().slice(0, 10);
    year += rule.interval_years;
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
