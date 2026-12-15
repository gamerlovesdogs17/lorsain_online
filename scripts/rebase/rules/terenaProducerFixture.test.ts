import { terenaOpeningWholesaleBaseline } from "@/lib/countries/ter/rules/producerOpening";
import { wideEconomyOffers } from "@/lib/market/producerMarket/wideEconomyRules";
import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { prepareTerenaOpeningMarket } from "./terenaProducerFixture";
import { makeCorporation } from "@/lib/test-utils/factories";
import type { CorporateSector } from "@/lib/db/types/corporation";

const company = makeCorporation({ countryId: "TER", liquidCurrencyCode: "TRN" });
const site = (): CorporateSector => ({
  _id: new ObjectId(),
  corporationId: company._id,
  countryId: "TER" as const,
  stateId: "P11",
  sectorType: "financial" as const,
  workers: 700,
  capitalStock: 24,
  targetGrowthRate: 0,
  currentGrowthRate: 0,
  currentGrowthCost: 0,
  revenue: 0,
  profitMargin: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  capacityBookAnchor: 0,
  buildQueue: [],
  producerCapacity: { worldEpoch: "terena", turn: 0 },
  producerInventory: { worldEpoch: "terena", turn: 0, inputStock: [], outputStock: [] },
});
const input = () => ({
  worldEpoch: "terena",
  turn: 1,
  sectors: [site()],
  corporations: [company],
  domesticSupplier: "wholesale",
  publicBuyer: "treasury-buyer",
});

describe("native representative Terena production", () => {
  it("values physical recipe requirements separately from annual wages and free stocks", () => {
    const result = prepareTerenaOpeningMarket(input());
    const { plan } = result.prepared[0];
    expect(plan.inputStock).toEqual([]);
    expect(plan.outputStock).toEqual([]);
    expect(plan.labourCost).toBeGreaterThan(0);
    expect(result.native[0].headcount.workers).toBeLessThan(700);
    const changed = input();
    changed.sectors[0].workers = 7000;
    const unchangedCapacity = prepareTerenaOpeningMarket(changed);
    expect(unchangedCapacity.prepared[0].plan.labourCost).toBe(plan.labourCost);
    expect(unchangedCapacity.native[0].headcount.workers).toBe(result.native[0].headcount.workers);
    expect(plan.inputs.length).toBeGreaterThan(0);
    for (const row of plan.inputs) {
      const offer = result.externalOffers.find((o) => o.commodity === row.commodity)!;
      expect(offer.units).toBeCloseTo(plan.capacityUnits * row.unitsPerOutput * 1.1);
      expect(offer.unitPrice).toBe(row.maximumUnitPrice);
      expect(offer.accountId).toBe("wholesale");
      expect(offer.countryId).toBe("TER");
      expect(offer.book).toBe(row.book);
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
    ).toThrow("native domestic");
  });
  it("keeps a fixed GDP-weighted native wholesale floor without inventing inventory", () => {
    const result = prepareTerenaOpeningMarket(input());
    const baseline = terenaOpeningWholesaleBaseline(result.prepared.map((p) => p.plan));
    expect(Object.keys(baseline.realGdp)).toHaveLength(21);
    expect(Object.values(baseline.realGdp).reduce((a, b) => a + b, 0)).toBe(3_240_000_000_000);
    const args = {
      baseline,
      realGdpNow: new Map(Object.entries(baseline.realGdp)),
      referencePrice: () => 10,
      isStateScoped: () => true,
      mapBook: (book: string) => book,
      accountId: () => "funded-wholesaler",
    };
    const offers = wideEconomyOffers(args);
    for (const row of result.prepared[0].plan.inputs) {
      const local = offers.find((o) => o.commodity === row.commodity && o.book === "state:P11")!;
      expect(local.units).toBeGreaterThanOrEqual(
        result.prepared[0].plan.capacityUnits * row.unitsPerOutput
      );
    }
    expect(wideEconomyOffers(args)).toEqual(offers);
    expect(result.prepared[0].plan.inputStock).toEqual([]);
    expect(() =>
      terenaOpeningWholesaleBaseline([{ ...result.prepared[0].plan, stateId: "unknown" }])
    ).toThrow();
  });
});
