import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sitePageTitle } from "@/lib/siteBrand";
import { TER_ATLAS } from "@/lib/countries/ter/atlas";
import { AtlasExplorer, type AtlasOverlayData } from "@/components/lorsain/AtlasExplorer";

function loadTerenaJson(name: string): unknown {
  return JSON.parse(
    readFileSync(join(process.cwd(), "src/lib/countries/ter/data", name), "utf8")
  );
}

export const metadata: Metadata = {
  title: sitePageTitle("National atlas"),
  description:
    "The canonical Lorsain map of the Republic of Terena: 21 regions, 48 constituencies, party strength, elections, population and regional economic conditions.",
};

type PartySeed = { id: string; name: string; short_name?: string; color?: string; color_hex?: string };

function loadPartySeeds(): PartySeed[] {
  const raw = loadTerenaJson("terena_parties.json");
  if (Array.isArray(raw)) return raw as PartySeed[];
  const object = raw as { parties?: PartySeed[] };
  return object.parties ?? [];
}

export default function AtlasPage() {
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
    provinces: Array<{
      province_id: string;
      conditions_index?: number;
      employment_index?: number;
      housing_index?: number;
      character?: string;
    }>;
  };
  const parties = loadPartySeeds();
  const partyColors: Record<string, string> = {};
  const fallbackColors = ["#c84b4b", "#3d6fa8", "#c9a227", "#4f9d6a", "#8a7445", "#8a5a9e", "#6e8299"];
  parties.forEach((party, index) => {
    partyColors[party.id] = party.color_hex ?? party.color ?? fallbackColors[index % fallbackColors.length];
  });

  const constituencyPartySeats: Record<string, Record<string, number>> = {};
  for (const district of election.constituencies) {
    constituencyPartySeats[district.constituency_id] = district.party_seats as Record<string, number>;
  }

  // Attribute each constituency's seats to its provinces using the canonical
  // province population shares, then allocate seats by largest remainder.
  const provinceRaw: Record<string, Record<string, number>> = {};
  for (const district of election.constituencies) {
    const geo = geography.constituencies.find((row) => row.id === district.constituency_id);
    if (!geo) continue;
    for (const [partyId, seats] of Object.entries(district.party_seats as Record<string, number>)) {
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
    // Target the sum of constituency seats that overlap this province.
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

  const provinceEconomy: AtlasOverlayData["provinceEconomy"] = {};
  for (const row of economy.provinces) {
    provinceEconomy[row.province_id] = {
      conditions: row.conditions_index,
      employment: row.employment_index,
      housing: row.housing_index,
      character: row.character,
    };
  }

  const partyMeta = (partyId: string) => {
    const party = parties.find((item) => item.id === partyId || item.id === partyId.replace("PARTY_", ""));
    return {
      partyId,
      partyName: party?.name ?? partyId.replace("PARTY_", ""),
      partyColor: partyColors[partyId] ?? fallbackColors[0],
      seats: 0,
    };
  };
  const nationalPartyTotals = Object.entries(election.national_party_seats).map(([partyId, seats]) => ({
    ...partyMeta(partyId),
    seats: seats as number,
  }));

  return (
    <AtlasExplorer
      atlas={TER_ATLAS}
      overlay={{
        partyColors,
        constituencyPartySeats,
        provincePartySeats,
        provinceEconomy,
        nationalPartyTotals,
      }}
    />
  );
}
