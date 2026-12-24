/** Read-only summary of native Terena officeholders for the control panel. */
import type { Db } from "mongodb";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { terenaSpeakerRowActive } from "@/lib/countries/ter/legislature/speakerOffice";
import { readTerenaAssemblyLeadership } from "@/lib/countries/ter/legislature/leadership/read";
import { readTerenaAssembly } from "@/lib/countries/ter/assemblyRead";
import { readTerenaCommittees } from "@/lib/countries/ter/legislature/committees/read";
import { readTerenaExecutivePage } from "@/lib/countries/ter/executive/read";
import { findSeatedTerenaPresident } from "@/lib/countries/ter/executive/shared";
import { loadTerenaGovernorState } from "@/lib/countries/ter/governors";
import { TERENA_COURT_SEATS } from "@/lib/countries/ter/rules/judiciary";
import { getTerenaCourtReadModel } from "@/lib/countries/ter/judicial";

export interface TerenaOfficeSummary {
  president: string | null;
  speaker: string | null;
  assembly: {
    seatsFilled: number;
    floorLeaders: Array<{ partyName: string; name: string }>;
    whips: Array<{ partyName: string; name: string }>;
  };
  committees: Array<{ name: string; chair: string | null; members: number }>;
  ministers: Array<{ position: string; holder: string | null }>;
  governors: Array<{ provinceId: string; holder: string | null; status: string }>;
  court: { seated: number; vacancies: number; totalSeats: number };
}

const EMPTY: TerenaOfficeSummary["court"] = {
  seated: 0,
  vacancies: TERENA_COURT_SEATS,
  totalSeats: TERENA_COURT_SEATS,
};

export async function readTerenaOfficeSummary(
  db: Db,
  currentTurn: number
): Promise<TerenaOfficeSummary> {
  const [
    president,
    speakerRows,
    assembly,
    leadership,
    committees,
    executive,
    governorState,
    court,
  ] = await Promise.all([
    findSeatedTerenaPresident(db).catch(() => null),
    electedOfficialsCollection(db)
      .find({ countryId: "TER", officeType: "speaker" })
      .sort({ _id: -1 })
      .limit(5)
      .toArray()
      .catch(() => []),
    readTerenaAssembly(db).catch(() => null),
    readTerenaAssemblyLeadership(db, { currentTurn, viewerCharacterId: null }).catch(() => null),
    readTerenaCommittees(db, { currentTurn, viewerCharacterId: null }).catch(() => null),
    readTerenaExecutivePage(db, { currentTurn, viewerCharacterId: null }).catch(() => null),
    loadTerenaGovernorState(db).catch(() => null),
    getTerenaCourtReadModel(db).catch(() => null),
  ]);
  const speaker = speakerRows.find((row) => terenaSpeakerRowActive(row));
  const seatsFilled =
    assembly?.filledSeats ??
    (leadership ? leadership.parties.reduce((total, party) => total + (party.seats ?? 0), 0) : 0);
  const floorLeaders = (leadership?.parties ?? [])
    .filter((party) => party.floorLeader)
    .map((party) => ({ partyName: party.partyName, name: party.floorLeader!.name }));
  const whips = (leadership?.parties ?? [])
    .filter((party) => party.whip)
    .map((party) => ({ partyName: party.partyName, name: party.whip!.name }));
  const governorRows = governorState
    ? Object.values(governorState.current)
        .sort((a, b) => a.provinceId.localeCompare(b.provinceId))
        .map((term) => ({
          provinceId: term.provinceId,
          holder: term.holderName ?? null,
          status: term.status,
        }))
    : [];
  return {
    president: president?.characterName ?? null,
    speaker: speaker?.characterName ?? null,
    assembly: { seatsFilled, floorLeaders, whips },
    committees: (committees?.committees ?? []).map((committee) => ({
      name: committee.name,
      chair: committee.chair?.name ?? null,
      members: committee.members.length,
    })),
    ministers: (executive?.ministers ?? []).map((minister) => ({
      position: minister.positionName,
      holder: minister.holderName,
    })),
    governors: governorRows,
    court: court
      ? {
          seated: court.seats.filter((seat) => seat.occupied).length,
          vacancies: court.vacancies,
          totalSeats: court.seats.length,
        }
      : EMPTY,
  };
}
