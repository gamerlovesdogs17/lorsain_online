import type { AgeSexVector } from "@/lib/demographics/cohortVector";
import { terenaCohorts2028 } from "@/lib/countries/ter/population";

/** Explicit whole-person stocks take precedence over synthetic census reconstruction. */
export const AUTHORED_REGION_COHORTS: Readonly<
  Record<string, Readonly<Record<string, AgeSexVector>>>
> = {
  "2028-default": terenaCohorts2028,
};
