import { describe, expect, it } from "vitest";
import geography from "./data/terena_geography.json";
import { prepareProvisionalTerenaEconomy } from "./provisionalEconomy";
import { prepareTerenaNominalEconomy } from "./economicInitialization";
import type { NominalEconomyInput } from "./rules/economicInitialization";

function synthetic(): NominalEconomyInput {
  const provinces = geography.provinces.map((row, i) => ({
    id: row.id,
    gdp: (i + 1) * 1_000_000_000,
  }));
  return {
    unit: "TRN/year",
    nationalGdp: provinces.reduce((sum, row) => sum + row.gdp, 0),
    provinces,
    provenance: {
      source: "Synthetic test fixture, not a Terena calibration",
      status: "provisional",
    },
  };
}

describe("explicit nominal Terena seed preparation", () => {
  it("prepares the concrete calibrated draft without registering a shipping world", () => {
    const draft = prepareProvisionalTerenaEconomy();
    expect(draft.activation).toBe("draft-only");
    expect(draft.repEcon).toEqual({ gdp: 3_240_000_000_000, population: 72_000_000 });
    expect(draft.stateRows).toHaveLength(21);
    expect(draft.stateRows.reduce((sum, row) => sum + row.workingAgePopulation, 0)).toBe(
      46_459_241
    );
    expect(
      draft.annualFiscalInputs.annualRevenueTrn - draft.annualFiscalInputs.annualExpenditureTrn
    ).toBe(-97_200_000_000);
    expect(draft.exchangeQuote.trnPerUsd * draft.exchangeQuote.usdPerTrn).toBe(1);
    expect(draft.corporateCandidates).toHaveLength(9);
  });
  it("preserves all 21 province populations and reconciles native millions to annual currency", () => {
    const input = synthetic();
    const original = JSON.stringify(input);
    const plan = prepareTerenaNominalEconomy(input);
    expect(plan.rows).toHaveLength(21);
    expect(plan.repEcon.population).toBe(72_000_000);
    expect(plan.rows.reduce((sum, row) => sum + row.gdp, 0) * 1_000_000).toBe(plan.repEcon.gdp);
    expect(plan.rows.map((row) => row._id)).toEqual(geography.provinces.map((row) => row.id));
    expect(plan.rows.every((row) => row.countryId === "TER")).toBe(true);
    expect(plan.reconciliation.provinceTotal).toBe(plan.reconciliation.nationalTotal);
    expect(plan.reconciliation.regionUnit).toBe("million TRN/year");
    expect(plan.provenance.status).toBe("provisional");
    expect(JSON.stringify(input)).toBe(original);
  });
  it("rejects missing, unknown and duplicated geographic allocations", () => {
    const input = synthetic();
    for (const provinces of [
      input.provinces.slice(1),
      [...input.provinces.slice(1), input.provinces[1]],
      [...input.provinces.slice(1), { id: "unknown", gdp: input.provinces[0].gdp }],
    ])
      expect(() => prepareTerenaNominalEconomy({ ...input, provinces })).toThrow(
        /every canonical province/
      );
  });
  it("refuses unlabelled assumptions, mismatched totals and invalid monetary values", () => {
    const input = synthetic();
    expect(() =>
      prepareTerenaNominalEconomy({ ...input, nationalGdp: input.nationalGdp + 1 })
    ).toThrow(/reconcile/);
    expect(() =>
      prepareTerenaNominalEconomy({ ...input, provenance: { ...input.provenance, source: " " } })
    ).toThrow(/provenance/);
    for (const gdp of [0, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
      expect(() =>
        prepareTerenaNominalEconomy({
          ...input,
          provinces: [{ ...input.provinces[0], gdp }, ...input.provinces.slice(1)],
        })
      ).toThrow(/safe integers/);
  });
});
