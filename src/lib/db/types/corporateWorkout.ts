/** Native corporate distress, restructuring and recovery state. */

export type CorporateDistressStage =
  "performing" | "delinquent" | "impaired" | "restructuring" | "recovering" | "liquidating";

export interface CorporateWorkoutClaim {
  kind: "supplier" | "bank";
  claimId: string;
  creditorId: string;
  creditorName?: string;
  currency?: string;
  amountAnchor: number;
  amountLocal?: number;
  remainingAnchor: number;
  remainingLocal?: number;
  forgivenAnchor: number;
  alreadyWrittenOff: boolean;
  accountingWriteOffAnchor: number;
}

export interface CorporateWorkoutPlan {
  planId: string;
  startedTurn: number;
  recoveryTurnsRequired: number;
  cleanTurns: number;
  haircutPercent: number;
  legalForgivenessAnchor: number;
  bankAccountingWriteOffAnchor: number;
  supplierClaimReductionAnchor: number;
  bankRebookedAnchor: number;
  totalRecoveredAnchor: number;
  claims: CorporateWorkoutClaim[];
  lastRecoveryTurn?: number;
}

export interface CorporateWorkoutEvent {
  turn: number;
  event:
    | "delinquent"
    | "impaired"
    | "restructuring"
    | "restructured"
    | "recovering"
    | "recovered"
    | "liquidating"
    | "liquidated"
    | "recovery_payment";
  note: string;
  legalForgivenessAnchor?: number;
  accountingWriteOffAnchor?: number;
  recoveredAnchor?: number;
}

export interface CorporateWorkoutState {
  stage: CorporateDistressStage;
  sinceTurn: number;
  lastReviewedTurn: number;
  distressTurns: number;
  restructuringCount: number;
  lastRestructureTurn?: number;
  recoveryStartedTurn?: number;
  cleanTurns: number;
  cumulativeLegalForgivenessAnchor: number;
  cumulativeAccountingWriteOffAnchor: number;
  cumulativeRecoveredAnchor: number;
  plan?: CorporateWorkoutPlan;
  history: CorporateWorkoutEvent[];
}
