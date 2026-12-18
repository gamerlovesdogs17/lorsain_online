export function usesTerenaAnnualBudget(scope: { countryId: string; stateId?: string }) {
  return !scope.stateId && scope.countryId.toUpperCase() === "TER";
}
