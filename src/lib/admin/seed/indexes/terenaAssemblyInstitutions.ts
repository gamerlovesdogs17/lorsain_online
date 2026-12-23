import type { IndexSpecTuple } from "./writeGuardSpecs";

/** Indexes for Terena Assembly institutions, censure motions and human ballots. */
export const TERENA_ASSEMBLY_INSTITUTION_INDEXES: IndexSpecTuple[] = [
  [
    "terenaAssemblyBallots",
    { electionId: 1, characterId: 1 },
    { name: "unique_terena_assembly_ballot_per_voter", unique: true },
  ],
  [
    "terenaAssemblyLeadershipElections",
    { countryId: 1, party: 1, office: 1, status: 1 },
    { name: "terenaAssemblyLeadershipElections_party_office_status" },
  ],
  [
    "terenaAssemblyLeadershipElections",
    { countryId: 1, status: 1, openedTurn: -1 },
    { name: "terenaAssemblyLeadershipElections_country_status_opened" },
  ],
  [
    "terenaAssemblyLeadershipTerms",
    { countryId: 1, party: 1, office: 1, endedTurn: 1 },
    { name: "terenaAssemblyLeadershipTerms_party_office_ended" },
  ],
  [
    "terenaAssemblyLeadershipTerms",
    { countryId: 1, endedTurn: 1 },
    { name: "terenaAssemblyLeadershipTerms_country_ended" },
  ],
  [
    "terenaWhipRecommendations",
    { countryId: 1, party: 1, billId: 1, active: 1 },
    { name: "terenaWhipRecommendations_active_lookup" },
  ],
  [
    "terenaFloorLeaderPriorities",
    { countryId: 1, party: 1, billId: 1, active: 1 },
    { name: "terenaFloorLeaderPriorities_active_lookup" },
  ],
  [
    "terenaCensureMotions",
    { countryId: 1, status: 1, openedTurn: -1 },
    { name: "terenaCensureMotions_status_opened" },
  ],
  [
    "terenaCensureMotions",
    { countryId: 1, "target.positionId": 1, status: 1 },
    { name: "terenaCensureMotions_target_status" },
  ],
];
