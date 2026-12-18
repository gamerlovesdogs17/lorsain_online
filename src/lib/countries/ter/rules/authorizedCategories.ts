import {
  TERENA_PRIMARY_APPROPRIATIONS,
  terenaAnnualPurposeLimit,
  terenaCashLawProblem,
  type TerenaCashLaw,
  type TerenaSpendingPurpose,
} from "./fiscalAuthority";

/** Forecast expenditure remains separate from the currently enacted operating ceiling. */
export function terenaAuthorizedCategories(
  byCategory: Readonly<Record<string, number>>,
  law: TerenaCashLaw,
  turn: number
) {
  const problem = terenaCashLawProblem(law, turn);
  if (problem) throw new Error(problem);
  const categories = { ...byCategory };
  const rows = Object.keys(TERENA_PRIMARY_APPROPRIATIONS).map((key) => {
    const purpose = key as TerenaSpendingPurpose;
    const plannedAnnual = byCategory[purpose] ?? 0;
    if (!Number.isFinite(plannedAnnual) || plannedAnnual < 0)
      throw new Error("Invalid native annual expenditure forecast");
    const authorizedAnnual = Math.min(plannedAnnual, terenaAnnualPurposeLimit(law, purpose));
    categories[purpose] = authorizedAnnual;
    return {
      purpose,
      plannedAnnual,
      authorizedAnnual,
      unavailableAnnual: plannedAnnual - authorizedAnnual,
    };
  });
  return {
    categories,
    rows,
    reductionAnnual: rows.reduce((sum, row) => sum + row.unavailableAnnual, 0),
  };
}
