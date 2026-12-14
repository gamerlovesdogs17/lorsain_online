import geography from "./data/terena_geography.json";
import {
  buildNominalRegionEconomy,
  type NominalEconomyInput,
} from "./rules/economicInitialization";

/** Prepare native seed rows only when a caller supplies an explicit nominal scenario. */
export function prepareTerenaNominalEconomy(input: NominalEconomyInput) {
  return buildNominalRegionEconomy(geography.provinces, input);
}
