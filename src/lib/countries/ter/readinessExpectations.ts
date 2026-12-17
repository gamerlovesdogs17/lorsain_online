import type { CountryReadinessExpectations } from "@/lib/constants/countryReadinessExpectations";

export const TER_READINESS_EXPECTATIONS: CountryReadinessExpectations = {
  regionCount: 21,
  partyMin: 6,
  partyRoster: "LAB, NU, CR, GRN, RL, PM",
  statePartyOrgMin: 126,
  seatMin: 421,
  seatNote: "420 Assembly mandates across 48 constituencies plus the presidency",
  nppMin: 530,
  nppNote: "530 canonical political people; business leaders are counted separately",
  officialMin: 421,
  demographicsCount: 21,
  stateMetricsFilter: {
    countryId: "TER",
    _id: {
      $in: ["FDV", ...Array.from({ length: 20 }, (_, i) => `P${String(i + 1).padStart(2, "0")}`)],
    },
  },
  stateMetricsCount: 21,
  legislationTypesMin: 0,
};
