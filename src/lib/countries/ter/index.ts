import type { CountryFolder } from "../contract";
import { TER_IDENTITY } from "./identity";
import { TER_INSTITUTIONS } from "./institutions";
import { TER_ELECTIONS } from "./elections";
import { TER_ECONOMY } from "./economy";
import { TER_GEOGRAPHY } from "./geography";
import { TER_ERAS } from "./eras";

/**
 * Republic of Terena country folder (coming-soon).
 *
 * SERVER-SIDE CONSUMERS ONLY. Client surfaces take `./identity` or
 * `./geographyFacts`, never this file.
 */
export const TER: CountryFolder<"TER"> = {
  id: "TER",
  identity: TER_IDENTITY,
  institutions: TER_INSTITUTIONS,
  elections: TER_ELECTIONS,
  economy: TER_ECONOMY,
  geography: TER_GEOGRAPHY,
  eras: TER_ERAS,
};

export { TER_IDENTITY } from "./identity";
export { TER_INSTITUTIONS } from "./institutions";
export { TER_ELECTIONS } from "./elections";
export { TER_ECONOMY } from "./economy";
export { TER_GEOGRAPHY } from "./geography";
export { TER_ERAS } from "./eras";
