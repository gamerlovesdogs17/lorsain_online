import type { Db } from "mongodb";
import { getLiveLowerChamberSeats } from "@/lib/legislature/lowerChamberSeats";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { statesCollection } from "@/lib/db/repositories/states";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { terenaPartySpectrumOrder } from "./politics/rules";
import { resolveTerenaConstituencyName } from "./constituencyNames";
import geography from "./data/terena_geography.json";

const CANONICAL_CONSTITUENCIES = new Map(
  geography.constituencies.map((district) => [district.id.toUpperCase(), district] as const)
);
function normalizeConstituencyName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, "-");
}

const CANONICAL_CONSTITUENCIES_BY_NAME = new Map(
  geography.constituencies.map(
    (district) =>
      [normalizeConstituencyName(resolveTerenaConstituencyName(district.id)), district] as const
  )
);

/** Resolve current and legacy mandate constituency references to a canonical seat id. */
export function resolveTerenaConstituencyId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;
  const direct = CANONICAL_CONSTITUENCIES.has(value.toUpperCase());
  if (direct) return value.toUpperCase();
  const coMatch = /^CO-?0*(\d{1,2})$/i.exec(value);
  if (coMatch) {
    const id = `C${coMatch[1].padStart(3, "0")}`;
    if (CANONICAL_CONSTITUENCIES.has(id)) return id;
  }
  return CANONICAL_CONSTITUENCIES_BY_NAME.get(normalizeConstituencyName(value))?.id ?? null;
}

export type TerenaAssemblyMember = {
  characterId: string;
  sequentialId: number | null;
  characterName: string;
  constituencyId: string | null;
  constituency: string;
  /** Regions this member's constituency is geographically associated with. */
  provinceIds: string[];
  party: string;
  partyName: string;
  partyColor: string;
  isNPP: boolean;
  seatsHeld: number;
  avatarUrl: string | null;
};

export type TerenaAssemblyConstituency = {
  id: string;
  name: string;
  population: number;
  seats: number;
  provinceIds: string[];
  crossesProvinceBoundaries: boolean;
};

export type TerenaAssemblyProvince = {
  id: string;
  name: string;
  population: number;
};

export type TerenaAssemblyReadModel = {
  totalSeats: number;
  filledSeats: number;
  vacantSeats: number;
  composition: Array<{
    partyId: string;
    partyName: string;
    partyColor: string;
    seats: number;
    spectrumOrder: number;
  }>;
  members: TerenaAssemblyMember[];
  constituencies: TerenaAssemblyConstituency[];
  provinces: TerenaAssemblyProvince[];
};

/**
 * Authoritative read of the sitting National Assembly from elected officials.
 * Mirrors the live members API so server-rendered summaries never fall back to
 * the founding opening allocation.
 */
export async function readTerenaAssembly(db: Db): Promise<TerenaAssemblyReadModel> {
  const totalSeats = await getLiveLowerChamberSeats(db, "TER");
  const allOfficials = await electedOfficialsCollection(db)
    .find({ officeType: "terAssembly", countryId: "TER" })
    .toArray();
  const officials = allOfficials.filter(
    (official) =>
      (official.characterId != null || official.nppId != null) &&
      official.characterName &&
      official.characterName !== "Unknown"
  );

  const filledSeats = officials.reduce((sum, official) => sum + (official.seatsHeld ?? 1), 0);
  const partySeats = new Map<string, number>();
  for (const official of officials) {
    const party = official.party || "independent";
    partySeats.set(party, (partySeats.get(party) ?? 0) + (official.seatsHeld ?? 1));
  }

  const partySeqIds = Array.from(partySeats.keys())
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > 0);
  const parties = await politicalPartiesCollection(db)
    .find({ sequentialId: { $in: partySeqIds }, countryId: "TER" })
    .project<{
      sequentialId: number;
      name: string;
      color?: string;
      canonicalPartyId?: string | null;
    }>({
      sequentialId: 1,
      name: 1,
      color: 1,
      canonicalPartyId: 1,
    })
    .toArray();
  const partyMap = new Map(parties.map((party) => [String(party.sequentialId), party]));

  const composition = Array.from(partySeats.entries())
    .map(([partyId, seats]) => {
      const party = partyMap.get(partyId);
      return {
        partyId,
        partyName: party?.name || (partyId === "independent" ? "Independent" : partyId),
        partyColor: party?.color || "#777777",
        seats,
        spectrumOrder: terenaPartySpectrumOrder(party?.canonicalPartyId, party?.name),
      };
    })
    .sort((a, b) => b.seats - a.seats);

  const stateIds = [...new Set(officials.map((official) => official.state).filter(Boolean))];
  const states = stateIds.length
    ? await statesCollection(db)
        .find({ _id: { $in: stateIds as string[] } }, { projection: { name: 1 } })
        .toArray()
    : [];
  const stateName = new Map(states.map((state) => [state._id as string, state.name]));

  const playerIds = officials
    .filter((official) => !(official.isNPP ?? !official.characterId) && official.characterId)
    .map((official) => official.characterId!);
  const nppIds = officials
    .filter((official) => (official.isNPP ?? !official.characterId) && official.nppId)
    .map((official) => official.nppId!);

  const [players, npps] = await Promise.all([
    playerIds.length
      ? charactersCollection(db)
          .find(
            { _id: { $in: playerIds } },
            { projection: { _id: 1, avatarUrl: 1, sequentialId: 1 } }
          )
          .toArray()
      : [],
    nppIds.length
      ? nppsCollection(db)
          .find({ _id: { $in: nppIds } }, { projection: { _id: 1, avatarUrl: 1, sequentialId: 1 } })
          .toArray()
      : [],
  ]);
  const playerData = new Map(
    players.map((row) => [
      row._id.toString(),
      { avatarUrl: row.avatarUrl ?? null, sequentialId: row.sequentialId ?? null },
    ])
  );
  const nppData = new Map(
    npps.map((row) => [
      row._id.toString(),
      { avatarUrl: row.avatarUrl ?? null, sequentialId: row.sequentialId ?? null },
    ])
  );

  const members: TerenaAssemblyMember[] = officials
    .map((official) => {
      const party = partyMap.get(official.party || "");
      const isNPP = official.isNPP ?? !official.characterId;
      const data = isNPP
        ? nppData.get(official.nppId?.toString() ?? "")
        : playerData.get(official.characterId?.toString() ?? "");
      const rawConstituency =
        official.constituencyId ??
        official.constituency ??
        stateName.get(official.state ?? "") ??
        official.state ??
        "Unknown";
      const constituencyId = resolveTerenaConstituencyId(rawConstituency);
      const district = constituencyId ? CANONICAL_CONSTITUENCIES.get(constituencyId) : undefined;
      return {
        characterId: official.characterId?.toString() ?? official.nppId?.toString() ?? "",
        sequentialId: data?.sequentialId ?? null,
        characterName: official.characterName || "Unknown",
        constituencyId,
        constituency: resolveTerenaConstituencyName(constituencyId ?? rawConstituency),
        provinceIds: district?.province_population_shares.map((share) => share.province_id) ?? [],
        party: official.party || "independent",
        partyName: party?.name || "Independent",
        partyColor: party?.color || "#777777",
        isNPP,
        seatsHeld: official.seatsHeld ?? 1,
        avatarUrl: data?.avatarUrl ?? null,
      };
    })
    .sort((a, b) => {
      if (a.isNPP !== b.isNPP) return a.isNPP ? 1 : -1;
      return a.characterName.localeCompare(b.characterName);
    });

  return {
    totalSeats,
    filledSeats,
    vacantSeats: Math.max(0, totalSeats - filledSeats),
    composition,
    members,
    constituencies: geography.constituencies.map((district) => ({
      id: district.id,
      name: resolveTerenaConstituencyName(district.id),
      population: district.population,
      seats: district.seats,
      provinceIds: district.province_population_shares.map((share) => share.province_id),
      crossesProvinceBoundaries: district.crosses_province_boundaries,
    })),
    provinces: geography.provinces.map((province) => ({
      id: province.id,
      name: province.name,
      population: province.population,
    })),
  };
}
