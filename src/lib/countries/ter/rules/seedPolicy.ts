export const TERENA_LABOR_AGES = { workingAgeEligible: 18, retirementAgeEligible: 65 } as const;

export function assertOpeningTerenaDraft(
  world: {
    preset?: string;
    currentTurn?: number;
    isActive?: boolean;
    isProcessing?: boolean;
  } | null,
  playerCount: number
): void {
  const turn = world?.currentTurn;
  if (
    world?.preset !== "2028-default" ||
    world.isActive !== false ||
    world.isProcessing === true ||
    typeof turn !== "number" ||
    !Number.isSafeInteger(turn) ||
    turn < 0 ||
    turn > 1 ||
    playerCount !== 0
  )
    throw new Error("Terena economic initialization requires an empty opening 2028 draft");
}

export function assertTerenaFiscalReconciliation(
  budget: {
    revenue: { total: number };
    spending: { total: number; debtInterest: number };
    surplus: number;
  },
  fiscal: {
    annualRevenueTrn: number;
    annualExpenditureTrn: number;
    annualDebtInterestTrn: number;
    annualFiscalBalanceTrn: number;
  }
): void {
  if (
    budget.revenue.total !== fiscal.annualRevenueTrn ||
    budget.spending.total !== fiscal.annualExpenditureTrn ||
    budget.spending.debtInterest !== fiscal.annualDebtInterestTrn ||
    budget.surplus !== fiscal.annualFiscalBalanceTrn
  )
    throw new Error("Native Terena budget does not reconcile to calibrated fiscal totals");
}
