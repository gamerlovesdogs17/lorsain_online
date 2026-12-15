import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { prepareTerenaOpeningMarket } from "./terenaProducerFixture";
import economy from "@/lib/countries/ter/data/terena_provisional_economy_2028.json";

const site = () => ({
  _id: new ObjectId(),
  corporationId: new ObjectId(),
  countryId: "TER" as const,
  stateId: "P11",
  sectorType: "financial" as const,
  workers: 700,
  capitalStock: 24,
  capacityBookAnchor: 0,
  buildQueue: [],
  producerCapacity: { worldEpoch: "terena", turn: 0 },
  producerInventory: { worldEpoch: "terena", turn: 0, inputStock: [], outputStock: [] },
});
const input = () => ({
  worldEpoch: "terena",
  turn: 1,
  sectors: [site()],
  households: "households",
  operating: "operating",
  domesticSupplier: "wholesale",
  publicBuyer: "treasury-buyer",
});

describe("native representative Terena production", () => {
  it("values physical recipe requirements separately from annual wages and free stocks", () => {
    const result = prepareTerenaOpeningMarket(input());
    const { plan } = result.prepared[0];
    expect(plan.inputStock).toEqual([]);
    expect(plan.outputStock).toEqual([]);
    expect(plan.labourCost).toBeCloseTo((700 * economy.national.annualMeanGrossWageTrn) / 48 / 2);
    expect(plan.inputs.length).toBeGreaterThan(0);
    for (const row of plan.inputs) {
      const offer = result.externalOffers.find((o) => o.commodity === row.commodity)!;
      expect(offer.units).toBeCloseTo(plan.capacityUnits * row.unitsPerOutput * 1.1);
      expect(offer.unitPrice).toBe(row.maximumUnitPrice);
      expect(offer.accountId).toBe("wholesale");
      expect(offer.countryId).toBe("TER");
      expect(offer.book).toBe(row.commodity === "real_estate_services" ? "TER" : "world");
    }
    expect(result.externalOrders[0].commodity).toBe("financial_services");
    expect(result.externalOrders[0].accountId).toBe("treasury-buyer");
  });
  it("keeps retail as a native reseller rather than manufacturing a new service", () => {
    const args = input();
    const result = prepareTerenaOpeningMarket({
      ...args,
      sectors: [{ ...site(), sectorType: "retail" }],
    });
    expect(result.prepared[0].plan.outputs).toEqual([]);
    expect(result.prepared[0].plan.store!.resaleValuePerRunUnit).toBeGreaterThan(0);
    expect(result.externalOrders).toEqual([]);
  });
  it("rejects an unrelated country's site", () => {
    expect(() =>
      prepareTerenaOpeningMarket({
        ...input(),
        sectors: [{ ...site(), countryId: "US" }],
      })
    ).toThrow("native Terena");
  });
});
