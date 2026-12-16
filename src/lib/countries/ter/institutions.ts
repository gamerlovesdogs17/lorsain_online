import type { CountryInstitutions } from "../contract";
import {
  TER_CABINET_POSITIONS,
  TER_CABINET_GROUPS,
  TER_CABINET_MECHANICS,
} from "./cabinet/positions";

import {
  TER_CABINET_SEAT_IDS,
  TER_CONFIG,
  TER_LEGISLATIVE_PROCESS,
  TER_MILITARY_BRANCHES,
  TER_MILITARY_SCALE,
} from "./institutionsFacts";

/**
 * Terena institutions compose the canonical cabinet and national configuration.
 * Constitutional election and legislative resolution remain separately gated.
 */
export const TER_INSTITUTIONS: CountryInstitutions = {
  config: TER_CONFIG,
  legislativeProcess: TER_LEGISLATIVE_PROCESS,
  positions: TER_CABINET_SEAT_IDS,
  military: {
    branches: TER_MILITARY_BRANCHES,
    scale: TER_MILITARY_SCALE,
  },
  cabinet: {
    positions: TER_CABINET_POSITIONS,
    mechanics: TER_CABINET_MECHANICS,
    groups: TER_CABINET_GROUPS,
  },
};
