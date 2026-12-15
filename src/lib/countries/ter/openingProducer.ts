import type { Corporation, CorporateSector } from "@/lib/db/types/corporation";
import { getEraUnitScale } from "@/lib/constants/sectorSeedEra";
import { newEntrantProducerBooks } from "@/lib/market/producerMarket/openingState";
import {
  prepareProducerPhysicalSector,
  type ProducerPhysicalEnv,
} from "@/lib/turn/corporation/producerPhysicalPreparation";

/** Native opening defaults; policy, technology and regional effects belong to the full turn host. */
export function terenaOpeningProducerEnvironment(turn: number): ProducerPhysicalEnv {
  return {
    currentTurn: turn,
    currentYear: 2028,
    techTreesEnabled: false,
    labour: { wagesEnabled: true, unionsEnabled: false, fullEnabled: false },
    wageIndexByState: new Map(),
    automationIndexByState: new Map(),
    pendingStrikeEvents: [],
    labourDemandByState: new Map(),
    lookups: {
      preset: "2028-default",
      eraUnitScale: getEraUnitScale("2028-default"),
      labourTightnessByState: new Map(),
      stateResourceCapacityByState: new Map(),
      priceRatioByCommodity: new Map(),
      activeDisasterEffectsByState: new Map(),
      rawWorkforceSkillByState: new Map(),
      extractionCapacityUtilBySector: new Map(),
      exchangeRatesByCurrency: new Map([["TRN", 2]]),
    },
  };
}

/** Country initialization and isolated verification consume the same native crew and payroll preparation. */
export function prepareTerenaOpeningProducer(input: {
  corporation: Corporation;
  sector: CorporateSector;
  worldEpoch: string;
  turn: number;
}) {
  if (input.corporation.countryId !== "TER" || input.sector.countryId !== "TER")
    throw new Error("Terena producer preparation requires native domestic companies and sites");
  const sector = {
    ...input.sector,
    ...newEntrantProducerBooks(input.sector, "sector", input.worldEpoch, input.turn - 1),
  };
  return prepareProducerPhysicalSector({
    ...input,
    sector,
    env: terenaOpeningProducerEnvironment(input.turn),
    inputPriceHeadroom: 1.25,
    countryBook: true,
  });
}
