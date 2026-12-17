/**
 * Terena opening infrastructure uses native public fleets and operational transport.
 * terenaInitialInfrastructure assigns extraction ceilings to canonical provinces.
 */
import { buildCountryFleet } from "@/lib/admin/seed/seedEnergyPlants";
import { buildCountryPipeline } from "@/lib/admin/seed/seedInfraProjects";
import { terenaOpeningRegions } from "./openingRegions";
import opening from "./data/terena_infrastructure_opening_2028.json";
import type { ExtractableResource } from "@/lib/constants/commodities";

export function terenaInitialInfrastructure() {
  const regions = terenaOpeningRegions().map((row) => row._id);
  const resources = opening.resources as Record<
    string,
    Partial<Record<ExtractableResource, number>>
  >;
  if (Object.keys(resources).some((id) => !regions.includes(id)))
    throw new Error("Unknown Terena resource region");
  return {
    version: opening.version,
    resources: regions.map((stateId) => ({
      countryId: "TER" as const,
      stateId,
      resources: resources[stateId] ?? {},
    })),
    energy: buildCountryFleet("TER", opening.energyOwner, regions, 0, "2028"),
    transport: buildCountryPipeline("TER", opening.transportOwner, regions, 0, "2028").filter(
      (row) => row.status === "operational"
    ),
  };
}
