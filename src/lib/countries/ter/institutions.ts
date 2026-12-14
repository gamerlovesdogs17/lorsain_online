import type { CountryInstitutions } from "../contract";

import {
  TER_CABINET_SEAT_IDS,
  TER_CONFIG,
  TER_MILITARY_BRANCHES,
  TER_MILITARY_SCALE,
} from "./institutionsFacts";

/**
 * Terena institutions. Facts live in `./institutionsFacts`; cabinet seats are
 * minimal stubs until a full Terena cabinet roster is authored (R3).
 */
export const TER_INSTITUTIONS: CountryInstitutions = {
  config: TER_CONFIG,
  positions: TER_CABINET_SEAT_IDS,
  military: {
    branches: TER_MILITARY_BRANCHES,
    scale: TER_MILITARY_SCALE,
  },
  cabinet: {},
};
