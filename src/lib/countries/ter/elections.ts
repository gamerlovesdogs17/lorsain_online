import type { CountryElections } from "../contract";
import { processTerenaPresidentialPhase } from "./elections/presidentialTransition";
import {
  ensureTerenaPresidentialElection,
  processTerenaNpcNominationPhase,
} from "./elections/presidentialElectionHost";
import { TER_MAJOR_DEFAULT_PARTIES } from "./data/terParties";
import { TER_CANDIDATE_FILING } from "./elections/presidentialFiling";

/** Ordinary country phases schedule, contest and assume the regular Terena presidency. */
export const TER_ELECTIONS: CountryElections = {
  candidateFiling: TER_CANDIDATE_FILING,
  majorDefaultParties: TER_MAJOR_DEFAULT_PARTIES,
  electionPhases: [
    {
      name: "terPresidentialLifecycle",
      fn: async (now, currentTurn) => {
        await ensureTerenaPresidentialElection(now, currentTurn);
        await processTerenaNpcNominationPhase(now, currentTurn);
        return processTerenaPresidentialPhase(now, currentTurn);
      },
    },
  ],
};
