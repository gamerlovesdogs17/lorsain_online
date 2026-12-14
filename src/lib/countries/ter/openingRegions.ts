import { terRegions } from "./data/terRegions";
import { prepareProvisionalTerenaEconomy } from "./provisionalEconomy";

/** Canonical region metadata with calibrated native GDP and working-age stocks. */
export function terenaOpeningRegions() {
  const rows = new Map(prepareProvisionalTerenaEconomy().stateRows.map((row) => [row._id, row]));
  return terRegions.map((region) => ({ ...region, ...rows.get(region._id)! }));
}
