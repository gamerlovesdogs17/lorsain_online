import type { CountryElections } from "../contract";
import { processTerenaPresidentialPhase } from "./elections/presidentialTransition";
import { TER_MAJOR_DEFAULT_PARTIES } from "./data/terParties";
import { TER_CANDIDATE_FILING } from "./elections/presidentialFiling";

/** Result and assumption processing never opens the unqualified nomination pipeline. */
export const TER_ELECTIONS: CountryElections = {
  candidateFiling: TER_CANDIDATE_FILING,
  majorDefaultParties: TER_MAJOR_DEFAULT_PARTIES,
  electionPhases: [{ name: "terPresidentialTransition", fn: processTerenaPresidentialPhase }],
};
