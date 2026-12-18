import type { Db } from "mongodb";
import { federalBudgetCollection } from "@/lib/db/repositories/federalBudget";
import { activeSupplyGrant } from "@/lib/appropriations/rules";
import { terenaAuthorizedCategories } from "./rules/authorizedCategories";

export async function loadTerenaAuthorizedCategories(
  db: Db,
  preset: string | undefined,
  turn: number,
  budgets: readonly { countryId: string; spending?: { byCategory?: Record<string, number> } }[]
) {
  const result = new Map<string, Record<string, number>>();
  if (preset !== "2028-default") return result;
  const source = budgets.find((row) => row.countryId === "TER");
  if (!source) return result;
  const budget = await federalBudgetCollection(db).findOne(
    { _id: "TER", countryId: "TER" },
    { projection: { legislativeSupply: 1 } }
  );
  const supply = budget?.legislativeSupply;
  const grant = activeSupplyGrant(supply, turn);
  const law = supply?.terenaCashLaws?.find((row) => row.billId === grant?.billId);
  if (law)
    result.set(
      "TER",
      terenaAuthorizedCategories(source.spending?.byCategory ?? {}, law, turn).categories
    );
  else if (supply?.terenaCashLaws?.some((row) => row.effectiveTurn <= turn))
    throw new Error("Previously enacted expenditure requires current legal authority");
  return result;
}
