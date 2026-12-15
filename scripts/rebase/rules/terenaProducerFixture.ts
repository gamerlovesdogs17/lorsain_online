import type { CorporateSector } from "@/lib/db/types/corporation";
import { COMMODITY_BASE_PRICES, type CommodityType } from "@/lib/constants/commodities";
import { TURNS_PER_YEAR } from "@/lib/constants/turnTime";
import { getEraUnitScale } from "@/lib/constants/sectorSeedEra";
import { getEffectiveStrategyRates } from "@/lib/corporations/rules/sectorStrategies";
import { commodityBookScope } from "@/lib/market/rules/commodityMarketScope";
import { prepareProducerSector } from "@/lib/turn/corporation/producerSectorPlan";
import type { ProducerOffer, PurchaseOrder } from "@/lib/market/producerMarket/producerQuotes";
import { STORE_THROUGHPUT_BASIS } from "@/lib/stores/rules/storeRules";
import opening from "@/lib/countries/ter/data/terena_producer_opening_2028.json";
import economy from "@/lib/countries/ter/data/terena_provisional_economy_2028.json";

/** Native plans for an isolated representative market; full-turn policy/effects remain with AHD's host. */
export function prepareTerenaOpeningMarket(input: {
  worldEpoch: string;
  turn: number;
  sectors: readonly (Parameters<typeof prepareProducerSector>[0]["sector"] &
    Pick<CorporateSector, "countryId" | "workers">)[];
  households: string;
  operating: string;
  domesticSupplier: string;
  publicBuyer: string;
}) {
  const prepared = input.sectors.map((sector) => {
    if (sector.countryId !== "TER" || sector.workers < 0)
      throw new Error("Opening market requires native Terena sites and valid employment");
    const recipe = getEffectiveStrategyRates(
      sector.sectorType,
      sector.strategyId ?? "standard",
      null,
      null,
      input.turn,
      "2028-default"
    );
    const markets = new Map(
      (Object.entries(COMMODITY_BASE_PRICES) as [CommodityType, number][]).map(
        ([commodity, price]) => [
          commodity,
          {
            book: commodityBookScope(commodity) === "world" ? "world" : "TER",
            referenceUnitPrice: price,
            maximumInputUnitPrice: price * opening.backgroundSupply.priceMultiple,
          },
        ]
      )
    );
    const wagesAnchor =
      (sector.workers * economy.national.annualMeanGrossWageTrn) / TURNS_PER_YEAR / 2;
    return prepareProducerSector({
      worldEpoch: input.worldEpoch,
      turn: input.turn,
      sector,
      recipe: {
        ...recipe,
        ...(sector.sectorType === "retail" ? { supply: STORE_THROUGHPUT_BASIS } : {}),
        eraUnitScale: getEraUnitScale("2028-default"),
      },
      markets,
      outputMultiplier: 1,
      operatingRecipeRatio: 1,
      recessionCapacityFactor: 1,
      labourCost: wagesAnchor,
      otherOperatingCost: wagesAnchor * opening.costs.otherOperatingCostShareOfWages,
      labourRecipientAccountId: input.households,
      operatingRecipientAccountId: input.operating,
    });
  });
  const supplies = new Map<string, ProducerOffer>();
  const orders = new Map<string, PurchaseOrder>();
  for (const { plan } of prepared) {
    for (const row of plan.inputs) {
      const key = `${row.book}:${row.commodity}`;
      const previous = supplies.get(key);
      supplies.set(key, {
        id: `terena-background:${input.turn}:${key}`,
        accountId: input.domesticSupplier,
        commodity: row.commodity,
        book: row.book,
        countryId: "TER",
        units:
          (previous?.units ?? 0) +
          plan.capacityUnits *
            row.unitsPerOutput *
            opening.backgroundSupply.coverOfRepresentativeInputDemand,
        unitPrice: row.maximumUnitPrice,
      });
    }
    for (const row of plan.outputs) {
      const key = `${row.book}:${row.commodity}`;
      const previous = orders.get(key);
      orders.set(key, {
        id: `terena-procurement:${input.turn}:${key}`,
        accountId: input.publicBuyer,
        countryId: "TER",
        commodity: row.commodity,
        book: row.book,
        units: (previous?.units ?? 0) + plan.capacityUnits * row.unitsPerOutput,
        maximumUnitPrice: row.referenceUnitPrice * opening.backgroundSupply.priceMultiple,
      });
    }
  }
  return { prepared, externalOffers: [...supplies.values()], externalOrders: [...orders.values()] };
}
