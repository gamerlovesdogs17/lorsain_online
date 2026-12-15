import type { Corporation, CorporateSector } from "@/lib/db/types/corporation";
import { prepareTerenaOpeningProducer } from "@/lib/countries/ter/openingProducer";
import type { ProducerOffer, PurchaseOrder } from "@/lib/market/producerMarket/producerQuotes";
import opening from "@/lib/countries/ter/data/terena_producer_opening_2028.json";

/** Native plans for an isolated representative market; full-turn policy/effects remain with AHD's host. */
export function prepareTerenaOpeningMarket(input: {
  worldEpoch: string;
  turn: number;
  sectors: readonly CorporateSector[];
  corporations: readonly Corporation[];
  domesticSupplier: string;
  publicBuyer: string;
}) {
  const native = input.sectors.map((sector) => {
    const corporation = input.corporations.find((row) => row._id.equals(sector.corporationId));
    if (!corporation) throw new Error("Missing native Terena corporation");
    return prepareTerenaOpeningProducer({
      corporation,
      sector,
      worldEpoch: input.worldEpoch,
      turn: input.turn,
    });
  });
  const prepared = native.map((row) => row.prepared);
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
  return {
    prepared,
    native,
    walletScopes: native.flatMap((row) => row.walletScopes),
    externalOffers: [...supplies.values()],
    externalOrders: [...orders.values()],
  };
}
