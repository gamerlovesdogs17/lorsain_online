import scenarioJson from "../terena/scenario_terena_2028.json" with { type: "json" };

export type CanonScenario = {
  id: string;
  date: string;
  canonical_seed: string;
  president_id: string;
  speaker_id: string;
  assembly: {
    elected: number;
    election_date: string;
    term_start: string;
    term_end: string;
    next_election: string;
    party_seats: Record<string, number>;
  };
  presidential_election: {
    date: string;
    regular_term_begins: string;
    incumbent_eligible: boolean;
    status: string;
  };
  starting_pressures: Array<{ id: string; name: string; salience: number }>;
  content_version: string;
  country_id: string;
  world_country_id: string;
};

export const CANON_SCENARIO = scenarioJson as CanonScenario;
export const SCENARIO_START_DATE = CANON_SCENARIO.date;
export const NEXT_ASSEMBLY_ELECTION = CANON_SCENARIO.assembly.next_election;
export const NEXT_PRESIDENTIAL_ELECTION = CANON_SCENARIO.presidential_election.date;
