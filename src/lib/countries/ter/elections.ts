import type { CountryElections } from "../contract";
import { processTerenaPresidentialPhase } from "./elections/presidentialTransition";
import { TER_MAJOR_DEFAULT_PARTIES } from "./data/terParties";

/** Result and assumption processing never opens the unqualified nomination pipeline. */
export const TER_ELECTIONS: CountryElections = {
  majorDefaultParties: TER_MAJOR_DEFAULT_PARTIES,
  electionPhases: [{ name: "terPresidentialTransition", fn: processTerenaPresidentialPhase }],
};
