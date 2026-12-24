import type { PoliticalLaw } from "@/lib/politicalLegislation/types";
import { TER_TAX_LAWS } from "./terLawsTax";
import {
  TER_PRIMARY_EDUCATION_LAWS,
  TER_PRIMARY_HEALTH_LAWS,
  TER_PRIMARY_SOCIAL_LAWS,
} from "./terLawsPrimariesSocial";
import {
  TER_PRIMARY_ENVIRONMENT_LAWS,
  TER_PRIMARY_INFRASTRUCTURE_LAWS,
  TER_PRIMARY_ORDER_LAWS,
} from "./terLawsPrimariesPublic";
import {
  TER_PRIMARY_DEFENCE_LAWS,
  TER_PRIMARY_GOVERNANCE_LAWS,
  TER_PRIMARY_SOCIETY_LAWS,
} from "./terLawsPrimariesState";
import { TER_SECONDARY_SOCIAL_LAWS } from "./terLawsSecondariesSocial";
import { TER_SECONDARY_STATE_LAWS } from "./terLawsSecondariesState";

/** Terena's substantive legislation catalogue: primary law book, secondary pool and tax sliders. */
export const TER_LAWS: PoliticalLaw[] = [
  ...TER_TAX_LAWS,
  ...TER_PRIMARY_SOCIAL_LAWS,
  ...TER_PRIMARY_EDUCATION_LAWS,
  ...TER_PRIMARY_HEALTH_LAWS,
  ...TER_PRIMARY_INFRASTRUCTURE_LAWS,
  ...TER_PRIMARY_ORDER_LAWS,
  ...TER_PRIMARY_ENVIRONMENT_LAWS,
  ...TER_PRIMARY_SOCIETY_LAWS,
  ...TER_PRIMARY_GOVERNANCE_LAWS,
  ...TER_PRIMARY_DEFENCE_LAWS,
  ...TER_SECONDARY_SOCIAL_LAWS,
  ...TER_SECONDARY_STATE_LAWS,
];
