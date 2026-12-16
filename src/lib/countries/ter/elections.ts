import type { CountryElections } from "../contract";
import { processTerenaPresidentialPhase } from "./elections/presidentialTransition";

/** Result and assumption processing never opens the unqualified nomination pipeline. */
export const TER_ELECTIONS: CountryElections = {
  electionPhases: [{ name: "terPresidentialTransition", fn: processTerenaPresidentialPhase }],
};
