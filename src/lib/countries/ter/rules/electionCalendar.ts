import { terenaAssumptionDate, terenaRegularElectionOnOrAfter } from "./constitution";
import { terenaCivilDateTurn, terenaPresidentialCycle } from "./presidentialElection";

export interface TerenaPresidentialElectionTimeline {
  pollDate: string;
  assumptionDate: string;
  cycle: number;
  startTurn: number;
  primaryEndTurn: number;
  endTurn: number;
  assumptionTurn: number;
}

/** Filing opens for 24 turns, closes five turns before polling, and assumption follows the poll turn. */
export function terenaPresidentialElectionTimeline(input: {
  startingYear: number;
  pollDate: string;
}): TerenaPresidentialElectionTimeline {
  const pollDate = terenaRegularElectionOnOrAfter("president", input.pollDate);
  const pollTurn = terenaCivilDateTurn(pollDate, input.startingYear);
  if (!Number.isFinite(pollTurn) || pollTurn < 6)
    throw new Error("Terena presidential poll has no valid turn position");
  const endTurn = Math.ceil(pollTurn);
  const primaryEndTurn = Math.max(5, endTurn - 5);
  const startTurn = Math.max(1, primaryEndTurn - 24);
  const assumptionDate = terenaAssumptionDate("president", pollDate);
  const assumptionTurn = Math.ceil(terenaCivilDateTurn(assumptionDate, input.startingYear));
  return {
    pollDate,
    assumptionDate,
    cycle: terenaPresidentialCycle(pollDate, input.startingYear),
    startTurn,
    primaryEndTurn,
    endTurn,
    assumptionTurn,
  };
}

export function terenaNextRegularPresidentialPoll(input: {
  startingYear: number;
  afterPollDate?: string;
}): string {
  const from = input.afterPollDate
    ? `${Number(input.afterPollDate.slice(0, 4)) + 1}-01-01`
    : `${input.startingYear}-01-01`;
  return terenaRegularElectionOnOrAfter("president", from);
}
