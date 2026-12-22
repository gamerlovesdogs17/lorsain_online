import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { TER_ATLAS } from "@/lib/countries/ter/atlas";
import { readTerenaAssembly } from "@/lib/countries/ter/assemblyRead";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { fictionalMonthYear } from "@/lib/time/lorsainCalendar";
import { AtlasExplorer, type AtlasOverlayData } from "@/components/lorsain/AtlasExplorer";
import { buildTerenaDistrictEconomy } from "@/lib/countries/ter/districtEconomy";
import {
  backgroundBusinessSectorsCollection,
  backgroundEconomyBooksCollection,
} from "@/lib/db/repositories/backgroundEconomy";

function loadTerenaJson(name: string): unknown {
  return JSON.parse(readFileSync(join(process.cwd(), "src/lib/countries/ter/data", name), "utf8"));
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("National atlas"),
  description:
    "Map of the Republic of Terena: 21 regions, 48 Assembly districts, current Assembly composition, historical reference layers, population and regional conditions.",
};

type PartySeed = {
  id: string;
  name: string;
  short_name?: string;
  color?: string;
  color_hex?: string;
};

function loadPartySeeds(): PartySeed[] {
  const raw = loadTerenaJson("terena_parties.json");
  if (Array.isArray(raw)) return raw as PartySeed[];
  const object = raw as { parties?: PartySeed[] };
  return object.parties ?? [];
}

export default async function AtlasPage({
  searchParams,
}: {
  searchParams?: Promise<{ layer?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const initialLayer = params.layer === "constituencies" ? "constituencies" : "provinces";

  const geography = loadTerenaJson("terena_geography.json") as {
    constituencies: Array<{
      id: string;
      seats: number;
      province_population_shares: Array<{ province_id: string; share: number }>;
    }>;
  };
  const election = loadTerenaJson("terena_election_assembly_2026.json") as {
    constituencies: Array<{
      constituency_id: string;
      party_seats: Record<string, number>;
    }>;
    national_party_seats: Record<string, number>;
  };
  const economy = loadTerenaJson("terena_economy_2028.json") as {
    as_of?: string;
    provinces: Array<{
      province_id: string;
      conditions_index?: number;
      employment_index?: number;
      housing_index?: number;
      character?: string;
    }>;
  };
  const parties = loadPartySeeds();
  const seedColors: Record<string, string> = {};
  const partyNames: Record<string, string> = {};
  parties.forEach((party, index) => {
    seedColors[party.id] = party.color_hex ?? party.color ?? "#777777";
    seedColors[party.id.replace("PARTY_", "")] = seedColors[party.id];
    partyNames[party.id] = party.name;
    partyNames[party.id.replace("PARTY_", "")] = party.name;
    void index;
  });

  const constituencyPartySeats: Record<string, Record<string, number>> = {};
  for (const district of election.constituencies) {
    constituencyPartySeats[district.constituency_id] = district.party_seats;
  }

  // Attribute each 2026 district result to its provinces using canonical
  // population shares, then allocate seats by largest remainder.
  const provinceRaw: Record<string, Record<string, number>> = {};
  for (const district of election.constituencies) {
    const geo = geography.constituencies.find((row) => row.id === district.constituency_id);
    if (!geo) continue;
    for (const [partyId, seats] of Object.entries(district.party_seats)) {
      if (seats <= 0) continue;
      for (const share of geo.province_population_shares) {
        const bucket = (provinceRaw[share.province_id] ??= {});
        bucket[partyId] = (bucket[partyId] ?? 0) + seats * share.share;
      }
    }
  }
  const provincePartySeats: Record<string, Record<string, number>> = {};
  for (const [provinceId, raw] of Object.entries(provinceRaw)) {
    const floors: Record<string, number> = {};
    let assigned = 0;
    const remainders: Array<[string, number]> = [];
    for (const [partyId, value] of Object.entries(raw)) {
      floors[partyId] = Math.floor(value);
      assigned += floors[partyId];
      remainders.push([partyId, value - floors[partyId]]);
    }
    const overlapping = geography.constituencies.filter((row) =>
      row.province_population_shares.some((share) => share.province_id === provinceId)
    );
    const target = overlapping.reduce((sum, row) => sum + row.seats, 0);
    remainders.sort((a, b) => b[1] - a[1]);
    let index = 0;
    while (assigned < target && remainders.length > 0) {
      const [partyId] = remainders[index % remainders.length];
      floors[partyId] += 1;
      assigned += 1;
      index += 1;
    }
    provincePartySeats[provinceId] = floors;
  }

  const db = await getDb();
  const [assembly, game, backgroundBook, backgroundSectors] = await Promise.all([
    readTerenaAssembly(db).catch(() => null),
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, startingYear: 1, preIterationTurns: 1, preIteration: 1 } }
      )
      .catch(() => null),
    backgroundEconomyBooksCollection(db)
      .findOne({ _id: "TER", countryId: "TER" })
      .catch(() => null),
    backgroundBusinessSectorsCollection(db)
      .find({ countryId: "TER" })
      .toArray()
      .catch(() => []),
  ]);
  const calendar = game ? fictionalMonthYear(game) : null;

  // Live regional background output and conditions, when the provisional book exists.
  let liveEconomy: {
    regionalOutput: Record<string, number>;
    regionalConditions: Record<string, number>;
  } | null = null;
  if (backgroundBook && backgroundSectors.length > 0) {
    const regionalOutput: Record<string, number> = {};
    for (const sector of backgroundSectors) {
      for (const cell of sector.regions ?? []) {
        const id = String(cell.regionId).toUpperCase();
        const value = cell.annualValueAddedLocal;
        if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
          regionalOutput[id] = (regionalOutput[id] ?? 0) + value;
        }
      }
    }
    const regionalConditions: Record<string, number> = {};
    for (const row of backgroundBook.households?.byRegion ?? []) {
      const conditions = (row as { conditionsIndex?: number }).conditionsIndex;
      if (typeof conditions === "number" && Number.isFinite(conditions)) {
        regionalConditions[String(row.regionId).toUpperCase()] = conditions;
      }
    }
    if (Object.keys(regionalOutput).length > 0) {
      liveEconomy = { regionalOutput, regionalConditions };
    }
  }
  const districtEconomy = buildTerenaDistrictEconomy(liveEconomy);

  const provinceEconomy: AtlasOverlayData["provinceEconomy"] = {};
  for (const row of economy.provinces) {
    const liveCondition = liveEconomy?.regionalConditions[row.province_id.toUpperCase()];
    provinceEconomy[row.province_id] = {
      conditions:
        districtEconomy.live && typeof liveCondition === "number" && Number.isFinite(liveCondition)
          ? liveCondition
          : row.conditions_index,
      employment: row.employment_index,
      housing: row.housing_index,
      character: row.character,
      outputTrn: districtEconomy.provinceOutputTrn[row.province_id],
    };
  }

  const partyColors: Record<string, string> = { ...seedColors };
  if (assembly) {
    for (const row of assembly.composition) {
      partyColors[row.partyId] = row.partyColor;
      partyNames[row.partyId] = row.partyName;
    }
  }
  const nationalPartyTotals = assembly
    ? assembly.composition.map((row) => ({
        partyId: row.partyId,
        partyName: row.partyName,
        partyColor: row.partyColor,
        seats: row.seats,
      }))
    : [];

  return (
    <AtlasExplorer
      atlas={TER_ATLAS}
      initialLayer={initialLayer}
      overlay={{
        partyColors,
        partyNames,
        constituencyPartySeats,
        provincePartySeats,
        provinceEconomy,
        districtEconomy: Object.fromEntries(
          Object.entries(districtEconomy.districts).map(([id, row]) => [
            id,
            {
              status: row.status,
              outputTrn: row.outputTrn,
              conditionsIndex: row.conditionsIndex,
              employmentIndex: row.employmentIndex,
              housingIndex: row.housingIndex,
              ...(row.unavailableReason ? { unavailableReason: row.unavailableReason } : {}),
            },
          ])
        ),
        economyReference: {
          nationalOutputTrn: districtEconomy.nationalOutputTrn,
          outputReferenceDate: districtEconomy.live
            ? "the live background economy"
            : districtEconomy.outputReferenceDate,
          live: districtEconomy.live,
          liveTurn: districtEconomy.live ? (backgroundBook?.lastProcessedTurn ?? null) : null,
        },
        nationalPartyTotals,
        provenance: {
          worldLabel: calendar?.label ?? null,
          turn: game?.currentTurn ?? null,
          assemblyLive: Boolean(assembly),
          assemblySeats: assembly?.totalSeats ?? 420,
          electionDate: "10 May 2026",
          economyAsOf: economy.as_of ?? "2028-01-01",
          economyLive: districtEconomy.live,
          economyLiveTurn: districtEconomy.live
            ? (backgroundBook?.lastProcessedTurn ?? null)
            : null,
          geographyReferenceDate: TER_ATLAS.referenceDate,
        },
      }}
    />
  );
}
