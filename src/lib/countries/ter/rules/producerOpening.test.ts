import { describe, expect, it } from "vitest";
import { terenaOpeningWholesaleBaseline } from "./producerOpening";
import { terenaOpeningRegions } from "../openingRegions";
import {
  wideEconomyOffers,
  wideEconomyFallbackOffers,
  withWideEconomyFallback,
} from "@/lib/market/producerMarket/wideEconomyRules";
import { publicOrders } from "@/lib/market/producerMarket/shadowRules";
import { settleProducerMarket } from "@/lib/market/producerMarket/rules";
import { laneKeyOf } from "@/lib/market/producerMarket/laneKey";

describe("Terena recurring wholesale GDP units", () => {
  it("settles tagged native public fallback purchases from finite stock and cash", () => {
    const offers = wideEconomyFallbackOffers([
      {
        id: "domestic-stock",
        accountId: "supplier",
        countryId: "TER",
        commodity: "food",
        book: "world",
        units: 3,
        unitPrice: 2,
      },
    ]);
    const orders = publicOrders(
      [
        {
          accountId: "public",
          countryId: "TER",
          lines: [{ commodity: "food", book: "world", amountLocal: 8 }],
        },
      ],
      () => 2,
      1.25
    );
    const result = settleProducerMarket({
      turn: 1,
      accounts: [
        { id: "public", cash: 8 },
        { id: "supplier", cash: 0 },
      ],
      offers,
      orders: withWideEconomyFallback(orders, offers, laneKeyOf),
    });
    expect(result.accounts).toEqual([
      { id: "public", cash: 2 },
      { id: "supplier", cash: 6 },
    ]);
    expect(result.offers[0]).toMatchObject({ soldUnits: 3, revenue: 6 });
    expect(result.accounts.reduce((sum, account) => sum + account.cash, 0)).toBe(8);
    const untagged = orders.map(({ countryId: _country, ...order }) => order);
    const refused = settleProducerMarket({
      turn: 1,
      accounts: [
        { id: "public", cash: 8 },
        { id: "supplier", cash: 0 },
      ],
      offers,
      orders: withWideEconomyFallback(untagged, offers, laneKeyOf),
    });
    expect(refused.accounts).toEqual([
      { id: "public", cash: 8 },
      { id: "supplier", cash: 0 },
    ]);
  });
  it("preserves physical capacity when native regional GDP is unchanged", () => {
    const baseline = { ...terenaOpeningWholesaleBaseline([]), units: { software: 100 } };
    const regions = terenaOpeningRegions();
    const offers = wideEconomyOffers({
      baseline,
      realGdpNow: new Map(regions.map((region) => [region._id, region.gdp])),
      referencePrice: () => 10,
      isStateScoped: () => false,
      mapBook: (book) => book,
      accountId: () => "finite-background-supplier",
    });
    expect(offers).toHaveLength(1);
    expect(offers[0]!.units).toBeCloseTo(100, 7);
    expect(regions.reduce((sum, region) => sum + region.gdp, 0)).toBeCloseTo(
      Object.values(baseline.realGdp).reduce((sum, gdp) => sum + gdp, 0),
      5
    );
  });
});
