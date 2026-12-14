import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";

const gate = vi.hoisted(() => ({
  pathname: "/country/ter/map",
  access: vi.fn(() => {
    throw new Error("Live country access unavailable");
  }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-pathname": gate.pathname }),
}));
vi.mock("@/lib/countryAccess", () => ({ getCountryAccess: gate.access }));
vi.mock("@/lib/auth", () => ({ getAuthUserWithCharacter: vi.fn() }));
vi.mock("@/lib/gameState", () => ({ getGameState: vi.fn() }));
vi.mock("@/lib/mongodb", () => ({ getDb: vi.fn() }));
vi.mock("@/lib/country/countryIdentity", () => ({ resolveCountryIdentity: vi.fn() }));
vi.mock("@/lib/military/countryAtWar", () => ({ loadCountryWarNotice: vi.fn() }));
vi.mock("@/lib/military/countryPeaceNotice", () => ({ loadCountryPeaceNotice: vi.fn() }));
vi.mock("@/lib/country/countryTier", () => ({ getCountryTier: vi.fn() }));
vi.mock("@/lib/country/background/loadBackgroundCountryView", () => ({
  loadBackgroundCountryView: vi.fn(),
}));
vi.mock("@/components/crises/CountryCrisisNotice", () => ({ CountryCrisisNotice: () => null }));
vi.mock("./BackgroundCountryOverview", () => ({ BackgroundCountryOverview: () => null }));
vi.mock("./WartimeBanner", () => ({ WartimeBanner: () => null }));
vi.mock("./PeaceBanner", () => ({ PeaceBanner: () => null }));
vi.mock("next-intl/server", () => ({ getTranslations: vi.fn() }));

import CountryLayout from "./layout";

beforeEach(() => {
  gate.access.mockClear();
});

describe("reference atlas outside an initialized world", () => {
  it("returns the canonical map without loading live access or state", async () => {
    gate.pathname = "/country/ter/map";
    const child = <main>Canonical reference map</main>;
    expect(await CountryLayout({ params: Promise.resolve({ code: "ter" }), children: child })).toBe(
      child
    );
    expect(gate.access).not.toHaveBeenCalled();
  });

  it("retains live access checks for gameplay, unrelated maps and nested map paths", async () => {
    for (const [code, pathname] of [
      ["ter", "/country/ter/legislature"],
      ["ter", "/country/ter/map/results"],
      ["us", "/country/us/map"],
    ]) {
      gate.pathname = pathname;
      await expect(
        CountryLayout({ params: Promise.resolve({ code }), children: null })
      ).rejects.toThrow("Live country access unavailable");
    }
    expect(gate.access).toHaveBeenCalledTimes(3);
  });
});
