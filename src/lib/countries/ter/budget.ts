import snapshot from "./data/terena_provisional_economy_2028.json";
import { buildTerenaBudgetConfig } from "./rules/budget";

export function terenaBudgetConfig(now: Date) {
  return buildTerenaBudgetConfig(snapshot, now);
}
