const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type ClockFields = {
  currentTurn?: number | null;
  startingYear?: number | null;
  preIterationTurns?: number | null;
  preIteration?: { active?: boolean } | null;
};

/**
 * Fictional calendar month and year for the current world turn. Mirrors the
 * display trail used by the status bar so editorial dates never read the wall
 * clock. Returns null when the world has no turn yet.
 */
export function fictionalMonthYear(
  clock: ClockFields
): { month: number; year: number; label: string } | null {
  const rawTurn = clock.currentTurn;
  if (typeof rawTurn !== "number" || rawTurn < 1) return null;
  const turnsPerYear = 32;
  const turnsPerMonth = turnsPerYear / 12;
  const calendar = clock.preIteration?.active
    ? 1
    : Math.max(1, rawTurn - (clock.preIterationTurns ?? 0));
  const yearOffset = Math.floor((calendar - 1) / turnsPerYear);
  const weekInYear = (calendar - 1) % turnsPerYear;
  const month = Math.min(11, Math.floor(weekInYear / turnsPerMonth));
  const year = (clock.startingYear ?? 2028) + yearOffset;
  return { month, year, label: `${MONTHS[month]} ${year}` };
}

export function fictionalDayLabel(day: number, month: number, year: number): string {
  const safeDay = Math.max(1, Math.min(28, day));
  return `${safeDay} ${MONTHS[Math.max(0, Math.min(11, month))]} ${year}`;
}
