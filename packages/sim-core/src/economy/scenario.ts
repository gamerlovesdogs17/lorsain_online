import type {
  CanonicalEconomyScenario,
  EconomySectorId,
  ProvinceEconomicProfile,
} from "./types.js";
import { ECONOMY_SECTORS } from "./types.js";

type RawEconomyJson = {
  as_of?: string;
  reference_note?: string;
  national?: Record<string, number>;
  national_annual_trend?: Record<string, number>;
  sectors?: Record<string, Record<string, number>>;
  provinces?: Array<Record<string, unknown>>;
  provenance?: string[];
};

function sectorExposure(raw: Record<string, unknown> | undefined): Record<EconomySectorId, number> {
  const out = {} as Record<EconomySectorId, number>;
  for (const id of ECONOMY_SECTORS) {
    out[id] = typeof raw?.[id] === "number" ? (raw[id] as number) : 0;
  }
  return out;
}

/** Load CanonicalEconomyScenario from terena_economy_2028.json shape. */
export function loadCanonicalEconomyScenario(raw: unknown): CanonicalEconomyScenario {
  const doc = (raw && typeof raw === "object" ? raw : {}) as RawEconomyJson;
  const n = doc.national ?? {};
  const trend = doc.national_annual_trend ?? {};
  const sectorsRaw = doc.sectors ?? {};
  const sectors = {} as CanonicalEconomyScenario["sectors"];
  for (const id of ECONOMY_SECTORS) {
    const s = sectorsRaw[id] ?? {};
    sectors[id] = {
      conditionsIndex: Number(s.conditions_index ?? 100),
      cyclicalSensitivity: Number(s.cyclical_sensitivity ?? 1),
      annualStructuralTrend: Number(s.annual_structural_trend ?? 0),
    };
  }

  const provinces: Record<string, ProvinceEconomicProfile> = {};
  for (const p of doc.provinces ?? []) {
    const id = String(p.province_id ?? "");
    if (!id) continue;
    const sensitivity = (p.sensitivity ?? {}) as Record<string, number>;
    const annual = (p.annual_structural_trend ?? {}) as Record<string, number>;
    provinces[id] = {
      provinceId: id,
      starting: {
        conditionsIndex: Number(p.conditions_index ?? 100),
        employmentIndex: Number(p.employment_index ?? 100),
        housingIndex: Number(p.housing_index ?? 100),
      },
      sectorExposure: sectorExposure(p.sector_exposure as Record<string, unknown> | undefined),
      sensitivity: {
        growth: Number(sensitivity.growth ?? 1),
        inflation: Number(sensitivity.inflation ?? 1),
        housing: Number(sensitivity.housing ?? 1),
        trade: Number(sensitivity.trade ?? 1),
      },
      annualStructuralTrend: {
        conditions: Number(annual.conditions ?? 0),
        employment: Number(annual.employment ?? 0),
        housing: Number(annual.housing ?? 0),
      },
      character: typeof p.character === "string" ? p.character : "",
    };
  }

  return {
    asOf: typeof doc.as_of === "string" ? doc.as_of : "2028-01-01",
    referenceNote: typeof doc.reference_note === "string" ? doc.reference_note : "",
    national: {
      outputIndex: Number(n.output_index ?? 100),
      employmentIndex: Number(n.employment_index ?? 100),
      priceIndex: Number(n.price_index ?? 100),
      realWageIndex: Number(n.real_wage_index ?? 100),
      housingIndex: Number(n.housing_index ?? 100),
      confidenceIndex: Number(n.confidence_index ?? 100),
      fiscalPressure: Number(n.fiscal_pressure ?? 0.35),
    },
    nationalAnnualTrend: {
      output: Number(trend.output ?? 0),
      employment: Number(trend.employment ?? 0),
      prices: Number(trend.prices ?? 0),
      realWages: Number(trend.real_wages ?? 0),
      housing: Number(trend.housing ?? 0),
    },
    sectors,
    provinces,
    provenance: Array.isArray(doc.provenance) ? doc.provenance.map(String) : [],
  };
}
