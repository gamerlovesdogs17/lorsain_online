import type { CountryElections } from "../contract";
import { processTerenaPresidentialPhase } from "./elections/presidentialTransition";
import { processTerenaPoliticalActivity } from "./politics/activity";
import { processTerenaAssemblyLifecyclePhase } from "./elections/assemblyLifecycleHost";
import { getDb } from "@/lib/mongodb";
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
    {
      name: "terenaPoliticalActivity",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena political activity needs a turn");
        const db = await getDb();
        return processTerenaPoliticalActivity(db, now, currentTurn);
      },
    },
    {
      name: "terenaAssemblyLifecycle",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena Assembly lifecycle needs a turn");
        return processTerenaAssemblyLifecyclePhase(now, currentTurn);
      },
    },
  ],
};
