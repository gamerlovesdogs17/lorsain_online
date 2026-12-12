/** Multiplayer-adapted legislative types (from original sim catalogue). */

export type IdeologyAxis =
  | "economic"
  | "social"
  | "authority"
  | "global"
  | "globalism"
  | "environment"
  | "green"
  | "tradition"
  | "nationalism";

export type IsoDate = string;

export type PolicyItem = {
  issueId: string;
  provisionId?: string;
  optionId?: string;
  direction: number;
  magnitude: number;
  fiscalImpact: number | null;
};

export type ProvisionEnactmentRecord = {
  provisionId: string;
  optionId: string;
  lawId: string;
  enactedDate: IsoDate;
  previousOptionId?: string | null;
};

export type EnactedLawSummary = {
  id: string;
  title: string;
  operative?: boolean;
  enactedDate?: IsoDate;
  policyItems?: readonly PolicyItem[];
};

/** Minimal runtime shape for current-law helpers (multiplayer DB can feed this). */
export type LegislatureRuntimeView = {
  bills: Record<string, { title: string }>;
  enactedLaws: Record<string, EnactedLawSummary>;
  provisionHistory: Record<string, readonly ProvisionEnactmentRecord[]>;
  currentProvisionOptions: Record<string, string>;
};

export type SimState = {
  legislatureRuntime: LegislatureRuntimeView;
};

export type NationalEconomyIndices = Record<string, number>;

/** Stub: detailed economy deltas live in the economy module. */
export function policyIndexDelta(_item: PolicyItem): Partial<NationalEconomyIndices> {
  return {};
}
