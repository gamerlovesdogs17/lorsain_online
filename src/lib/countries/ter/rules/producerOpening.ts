import type { ProductionPlan } from "@/lib/market/producerMarket/production";
import type { WideEconomyBaseline } from "@/lib/market/producerMarket/wideEconomyRules";
import snapshot from "../data/terena_provisional_economy_2028.json";
import opening from "../data/terena_producer_opening_2028.json";

/** Provisional representative wholesale capacity, not a geological or national input-output census. */
export function terenaOpeningWholesaleBaseline(
  plans: readonly ProductionPlan[]
): WideEconomyBaseline {
  // Native regional GDP is recorded in millions of local currency.
  const realGdp = Object.fromEntries(
    snapshot.provinces.map((r) => [r.id, r.gdpTrnPerYear / 1_000_000])
  );
  const total = snapshot.provinces.reduce((sum, r) => sum + r.gdpTrnPerYear, 0);
  const weight = Object.fromEntries(snapshot.provinces.map((r) => [r.id, r.gdpTrnPerYear / total]));
  const requirements = new Map<string, Map<string, number>>();
  for (const plan of plans) {
    if (!plan.stateId || !(weight[plan.stateId]! > 0))
      throw new Error("Unknown opening producer region");
    for (const input of plan.inputs) {
      const quantity = plan.capacityUnits * input.unitsPerOutput;
      if (!Number.isFinite(quantity) || quantity < 0)
        throw new Error("Invalid physical input quantity");
      const byRegion = requirements.get(input.commodity) ?? new Map<string, number>();
      byRegion.set(plan.stateId, (byRegion.get(plan.stateId) ?? 0) + quantity);
      requirements.set(input.commodity, byRegion);
    }
  }
  // Native wider-economy lines allocate a fixed baseline by regional GDP shares.
  // Size the representative floor so each plant region can procure its recipes;
  // GDP weights allocate physical units, they do not convert value added to goods.
  const units = Object.fromEntries(
    [...requirements]
      .sort()
      .map(([commodity, regions]) => [
        commodity,
        Math.max(...[...regions].map(([id, quantity]) => quantity / weight[id]!)) *
          opening.backgroundSupply.coverOfRepresentativeInputDemand,
      ])
  );
  return {
    units,
    realGdp,
    weight,
    countryOfState: Object.fromEntries(snapshot.provinces.map((r) => [r.id, "TER"])),
  };
}
