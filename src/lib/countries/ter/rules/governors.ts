/**
 * Pure Terena provincial governorship rules.
 *
 * The Constitution establishes an elected Governor in each of the 21
 * provinces but leaves the election method, term length, calendar and detailed
 * powers to law. Defaults are isolated in TERENA_GOVERNOR_POLICY so a policy
 * decision changes one module instead of the host or interfaces.
 */
import { terenaAssumptionDate, terenaRegularElectionOnOrAfter } from "./constitution";
import { terenaCivilDateTurn } from "./presidentialElection";

export const TERENA_GOVERNOR_POLICY = {
  electionMethod: "instant_runoff",
  termYears: 4,
  renewable: true,
  regularCalendar: "assembly_regular",
  filingWindowTurns: 30,
  primaryWindowTurns: 8,
  vacancyDaysBeforeRegularPollThreshold: 180,
  specialElectionDeadlineDays: 90,
  requiresProvinceResidence: true,
  actingGovernorAllowed: false,
} as const;

export const TERENA_GOVERNOR_INCOMPATIBLE_OFFICES = [
  "president",
  "assembly_member",
  "constitutional_court_justice",
] as const;

export const TERENA_GOVERNOR_RESPONSIBILITIES = [
  "Provincial administration within provincial competence",
  "Provincial budget preparation within lawful provincial resources",
  "Provincial infrastructure and economic development priorities",
  "Cooperation with the Provincial Assembly",
  "Representation of provincial interests and interprovincial cooperation",
  "Public reporting on provincial administration",
] as const;

function parseCivilDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid Terena civil date");
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new Error("Invalid Terena civil date");
  return date;
}

function termYearsOf(value: number | undefined): number {
  const years = value ?? TERENA_GOVERNOR_POLICY.termYears;
  if (!Number.isSafeInteger(years) || years < 1 || years > 12)
    throw new Error("Governor term length must be a whole number of years");
  return years;
}

export function terenaGovernorProvinceId(value: string): string {
  const id = value.toUpperCase();
  if (!/^(FDV|P(0[1-9]|1[0-9]|20))$/.test(id)) throw new Error("Unknown Terena province");
  return id;
}

export function terenaGovernorOfficeId(provinceId: string): string {
  return `OFFICE_GOVERNOR_${terenaGovernorProvinceId(provinceId)}`;
}

export interface TerenaGovernorTerm {
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  cycle: number;
}

export interface TerenaGovernorTimeline extends TerenaGovernorTerm {
  startTurn: number;
  primaryEndTurn: number;
  endTurn: number;
  assumptionTurn: number;
}

export function terenaNextRegularGovernorPoll(input: {
  startingYear: number;
  afterPollDate?: string;
  termYears?: number;
}): string {
  if (!Number.isSafeInteger(input.startingYear))
    throw new Error("Governor calendar requires a starting year");
  const from = input.afterPollDate
    ? `${Number(input.afterPollDate.slice(0, 4)) + 1}-01-01`
    : `${input.startingYear}-01-01`;
  return terenaRegularElectionOnOrAfter("terAssembly", from, {
    termYears: termYearsOf(input.termYears),
  });
}

export function terenaGovernorTermFor(
  pollDate: string,
  options?: { termYears?: number }
): TerenaGovernorTerm {
  const termYears = termYearsOf(options?.termYears);
  parseCivilDate(pollDate);
  if (terenaRegularElectionOnOrAfter("terAssembly", pollDate, { termYears }) !== pollDate)
    throw new Error("Governor poll does not follow the regular provincial calendar");
  const assumptionDate = terenaAssumptionDate("terAssembly", pollDate);
  const assumption = parseCivilDate(assumptionDate);
  return {
    pollDate,
    assumptionDate,
    termEnd: `${assumption.getUTCFullYear() + termYears}-${assumptionDate.slice(5)}`,
    cycle: assumption.getUTCFullYear(),
  };
}

export function terenaGovernorRegularTimeline(input: {
  startingYear: number;
  pollDate: string;
  termYears?: number;
}): TerenaGovernorTimeline {
  const term = terenaGovernorTermFor(input.pollDate, { termYears: input.termYears });
  const pollTurn = terenaCivilDateTurn(term.pollDate, input.startingYear);
  if (!Number.isFinite(pollTurn) || pollTurn < 6)
    throw new Error("Governor poll has no valid turn position");
  const endTurn = Math.ceil(pollTurn);
  const primaryEndTurn = Math.max(5, endTurn - TERENA_GOVERNOR_POLICY.primaryWindowTurns);
  const startTurn = Math.max(1, primaryEndTurn - TERENA_GOVERNOR_POLICY.filingWindowTurns);
  const assumptionTurn = Math.ceil(terenaCivilDateTurn(term.assumptionDate, input.startingYear));
  return { ...term, startTurn, primaryEndTurn, endTurn, assumptionTurn };
}

export interface TerenaGovernorVacancyCalendar {
  vacancyDate: string;
  termEnd: string;
  regularPoll: string;
  regularAssumption: string;
  daysToRegularPoll: number;
  specialRequired: boolean;
  specialPollDeadline: string;
  winnerServes: "remainder_of_term";
  calendarResets: false;
  actingGovernorIdentity: null;
}

export function terenaGovernorVacancyCalendar(input: {
  vacancyDate: string;
  termEnd: string;
  termYears?: number;
  regularPoll?: string;
  daysBeforeRegularPollThreshold?: number;
  specialElectionDeadlineDays?: number;
}): TerenaGovernorVacancyCalendar {
  const vacancy = parseCivilDate(input.vacancyDate);
  const termEnd = parseCivilDate(input.termEnd);
  if (vacancy >= termEnd) throw new Error("Governor vacancy falls outside the sitting term");
  const daysBefore =
    input.daysBeforeRegularPollThreshold ??
    TERENA_GOVERNOR_POLICY.vacancyDaysBeforeRegularPollThreshold;
  const deadlineDays =
    input.specialElectionDeadlineDays ?? TERENA_GOVERNOR_POLICY.specialElectionDeadlineDays;
  if (!Number.isFinite(daysBefore) || daysBefore < 0) throw new Error("Invalid vacancy threshold");
  if (!Number.isFinite(deadlineDays) || deadlineDays < 1)
    throw new Error("Invalid special election deadline");
  const regularPoll = input.regularPoll
    ? terenaGovernorTermFor(input.regularPoll, { termYears: input.termYears }).pollDate
    : terenaRegularElectionOnOrAfter("terAssembly", input.vacancyDate, {
        termYears: termYearsOf(input.termYears),
      });
  const regular = parseCivilDate(regularPoll);
  const daysToRegularPoll = Math.round((regular.getTime() - vacancy.getTime()) / 86_400_000);
  const deadline = new Date(vacancy.getTime() + deadlineDays * 86_400_000);
  return {
    vacancyDate: input.vacancyDate,
    termEnd: input.termEnd,
    regularPoll,
    regularAssumption: terenaAssumptionDate("terAssembly", regularPoll),
    daysToRegularPoll,
    specialRequired: daysToRegularPoll > daysBefore,
    specialPollDeadline: deadline.toISOString().slice(0, 10),
    winnerServes: "remainder_of_term",
    calendarResets: false,
    actingGovernorIdentity: null,
  };
}

export interface TerenaGovernorEligibilityInput {
  provinceId: string;
  residentProvinceId: string | null | undefined;
  activeDuties: readonly string[];
  incumbentGovernorOf?: string | null;
  retired?: boolean;
  suspended?: boolean;
  alreadyCandidateInAnotherProvince?: boolean;
}

export function terenaGovernorCandidateEligibility(input: TerenaGovernorEligibilityInput): {
  eligible: boolean;
  gaps: string[];
} {
  const provinceId = terenaGovernorProvinceId(input.provinceId);
  const gaps: string[] = [];
  if (input.retired) gaps.push("A retired political identity cannot serve as Governor");
  if (input.suspended) gaps.push("Suspended public duties must end before serving as Governor");
  if (TERENA_GOVERNOR_POLICY.requiresProvinceResidence && input.residentProvinceId !== provinceId)
    gaps.push("A Governor candidate must reside in the province");
  if (
    input.activeDuties.some((duty) =>
      (TERENA_GOVERNOR_INCOMPATIBLE_OFFICES as readonly string[]).includes(duty)
    )
  )
    gaps.push("An incompatible national or judicial office must end before serving as Governor");
  if (
    input.activeDuties.includes("governor") &&
    input.incumbentGovernorOf &&
    input.incumbentGovernorOf !== provinceId
  )
    gaps.push("A sitting Governor cannot seek another province's governorship while in office");
  if (input.alreadyCandidateInAnotherProvince)
    gaps.push("Withdraw from the other provincial contest before filing in a second province");
  return { eligible: gaps.length === 0, gaps };
}

export interface TerenaGovernorBallot {
  voterIdentity: string;
  rankings: readonly string[];
}

export interface TerenaGovernorCountRound {
  round: number;
  activeCandidateIds: string[];
  votes: Record<string, number>;
  totalVotes: number;
  eliminated: string[];
  winner: string | null;
  tieCandidateIds: string[];
}

export interface TerenaGovernorCountResult {
  resolved: boolean;
  winnerIdentity: string | null;
  rounds: TerenaGovernorCountRound[];
  tieCandidateIds: string[];
  reason?: "no_candidates" | "no_ballots" | "tie";
}

export function countTerenaGovernorBallots(input: {
  candidateIds: readonly string[];
  ballots: readonly TerenaGovernorBallot[];
}): TerenaGovernorCountResult {
  const candidateIds = [...input.candidateIds];
  if (new Set(candidateIds).size !== candidateIds.length)
    throw new Error("Governor candidates must be distinct");
  if (candidateIds.length === 0)
    return {
      resolved: false,
      winnerIdentity: null,
      rounds: [],
      tieCandidateIds: [],
      reason: "no_candidates",
    };
  const candidateSet = new Set(candidateIds);
  const ballots = input.ballots.map((ballot) => {
    if (ballot.rankings.length !== new Set(ballot.rankings).size)
      throw new Error("A Governor ballot cannot rank a candidate twice");
    for (const id of ballot.rankings) {
      if (!candidateSet.has(id)) throw new Error("A Governor ballot ranks an unknown candidate");
    }
    return ballot.rankings;
  });
  if (candidateIds.length === 1) {
    const only = candidateIds[0]!;
    const totalVotes = ballots.filter((rankings) => rankings.length > 0).length;
    if (totalVotes === 0)
      return {
        resolved: false,
        winnerIdentity: null,
        rounds: [],
        tieCandidateIds: [],
        reason: "no_ballots",
      };
    const votes = { [only]: totalVotes };
    return {
      resolved: true,
      winnerIdentity: only,
      rounds: [
        {
          round: 1,
          activeCandidateIds: [only],
          votes,
          totalVotes,
          eliminated: [],
          winner: only,
          tieCandidateIds: [],
        },
      ],
      tieCandidateIds: [],
    };
  }
  let active = candidateIds;
  const rounds: TerenaGovernorCountRound[] = [];
  for (let round = 1; round <= candidateIds.length; round += 1) {
    const votes: Record<string, number> = Object.fromEntries(active.map((id) => [id, 0]));
    let totalVotes = 0;
    for (const rankings of ballots) {
      const choice = rankings.find((id) => active.includes(id));
      if (!choice) continue;
      votes[choice] = (votes[choice] ?? 0) + 1;
      totalVotes += 1;
    }
    if (totalVotes === 0)
      return {
        resolved: false,
        winnerIdentity: null,
        rounds,
        tieCandidateIds: [],
        reason: "no_ballots",
      };
    const majority = active.find((id) => votes[id]! * 2 > totalVotes) ?? null;
    if (majority) {
      rounds.push({
        round,
        activeCandidateIds: active,
        votes,
        totalVotes,
        eliminated: [],
        winner: majority,
        tieCandidateIds: [],
      });
      return { resolved: true, winnerIdentity: majority, rounds, tieCandidateIds: [] };
    }
    if (active.length === 1) {
      const only = active[0]!;
      rounds.push({
        round,
        activeCandidateIds: active,
        votes,
        totalVotes,
        eliminated: [],
        winner: only,
        tieCandidateIds: [],
      });
      return { resolved: true, winnerIdentity: only, rounds, tieCandidateIds: [] };
    }
    const lowest = Math.min(...active.map((id) => votes[id]!));
    const tied = active.filter((id) => votes[id] === lowest);
    if (tied.length > 1) {
      rounds.push({
        round,
        activeCandidateIds: active,
        votes,
        totalVotes,
        eliminated: [],
        winner: null,
        tieCandidateIds: tied,
      });
      return {
        resolved: false,
        winnerIdentity: null,
        rounds,
        tieCandidateIds: tied,
        reason: "tie",
      };
    }
    const eliminated = tied[0]!;
    rounds.push({
      round,
      activeCandidateIds: active,
      votes,
      totalVotes,
      eliminated: [eliminated],
      winner: null,
      tieCandidateIds: [],
    });
    active = active.filter((id) => id !== eliminated);
  }
  return { resolved: false, winnerIdentity: null, rounds, tieCandidateIds: [], reason: "tie" };
}

export function terenaGovernorNpcBallotPreferences(input: {
  voterParty: string;
  candidates: readonly { id: string; party: string; support?: number }[];
}): string[] {
  const sameParty = (party: string) =>
    input.voterParty !== "independent" && party === input.voterParty ? 0 : 1;
  return [...input.candidates]
    .sort(
      (a, b) =>
        sameParty(a.party) - sameParty(b.party) ||
        (b.support ?? 0) - (a.support ?? 0) ||
        a.id.localeCompare(b.id)
    )
    .map((row) => row.id);
}
