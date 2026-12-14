import snapshot from "./data/terena_provisional_economy_2028.json";
import { prepareTerenaNominalEconomy } from "./economicInitialization";

/** Draft native seed inputs; importing this plan neither registers nor initializes a world. */
export function prepareProvisionalTerenaEconomy() {
  const plan = prepareTerenaNominalEconomy({
    unit: "TRN/year",
    nationalGdp: snapshot.nominalInput.nationalGdp,
    provinces: snapshot.nominalInput.provinces,
    provenance: { source: snapshot.nominalInput.provenance.source, status: "provisional" },
  });
  const labor = new Map(snapshot.provinces.map((row) => [row.id, row]));
  return {
    ...plan,
    version: snapshot.version,
    activation: "draft-only" as const,
    stateRows: plan.rows.map((row) => ({
      ...row,
      workingAgePopulation: labor.get(row._id)!.workingAgePopulation,
    })),
    monetaryBaseline: {
      targetInflation: snapshot.currency.targetInflationPercent,
      neutralPrimeRate: snapshot.currency.neutralRatePercent,
    },
    openingPolicyRate: snapshot.currency.policyRatePercent,
    frozenCampaignRates: { TRN: snapshot.currency.frozenTrnPerAnchor },
    exchangeQuote: {
      trnPerUsd: snapshot.currency.trnPerUsd,
      usdPerTrn: snapshot.currency.usdPerTrn,
    },
    annualFiscalInputs: snapshot.government,
    sectorReferences: snapshot.sectors,
    corporateCandidates: snapshot.corporateCandidates,
  };
}
