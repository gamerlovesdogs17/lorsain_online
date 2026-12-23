import type { ObjectId } from "mongodb";
import type { Db } from "mongodb";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { TER_CABINET_POSITIONS } from "../cabinet/positions";
import { loadTerenaAssemblyRoster } from "./censure/shared";
import { findSeatedTerenaPresident } from "./shared";
import { readTerenaExecutiveState } from "./state";
import { terenaCivilDateAtTurn } from "../rules/presidentialElection";

export interface ExecutiveMinisterView {
  positionId: string;
  positionName: string;
  holderName: string | null;
  holderKind: "character" | "npp" | null;
  party: string | null;
}

export interface ExecutiveAppointmentCandidate {
  id: string;
  name: string;
  party: string;
}

export interface ExecutiveRegulationView {
  id: string;
  kind: string;
  title: string;
  text: string;
  legalBasis: string;
  scope: string;
  status: string;
  issuerName: string;
  issuedTurn: number;
  reviewEndsTurn: number | null;
  issuedDate: string;
  reviewEndsDate: string | null;
  seatsFor: number;
  seatsAgainst: number;
  seatsAbstain: number;
  seatsRequired: number | null;
  viewerVoted: boolean;
}

export interface ExecutiveTreatyView {
  id: string;
  title: string;
  summary: string;
  partner: string;
  category: string;
  status: string;
  proposedByName: string;
  proposedTurn: number;
  votingEndsTurn: number | null;
  seatsFor: number;
  seatsAgainst: number;
  seatsAbstain: number;
  seatsRequired: number | null;
  viewerVoted: boolean;
}

export interface TerenaExecutivePageRead {
  currentTurn: number;
  viewer: {
    characterId: string | null;
    isPresident: boolean;
    isAssemblyMember: boolean;
    seatedAssembly: boolean;
  };
  ministers: ExecutiveMinisterView[];
  candidates: ExecutiveAppointmentCandidate[];
  regulations: ExecutiveRegulationView[];
  treaties: ExecutiveTreatyView[];
}

export async function readTerenaExecutivePage(
  db: Db,
  input: { viewerCharacterId?: ObjectId | null; currentTurn: number }
): Promise<TerenaExecutivePageRead> {
  const viewerId = input.viewerCharacterId ?? null;
  const viewerIdentity = viewerId ? `player:${viewerId.toHexString()}` : null;
  const [state, members, npps, roster, president, parties] = await Promise.all([
    readTerenaExecutiveState(db),
    cabinetMembersCollection(db)
      .find(
        { countryId: "TER" },
        {
          projection: {
            positionId: 1,
            characterName: 1,
            isNPP: 1,
            nppId: 1,
            characterId: 1,
            party: 1,
          },
        }
      )
      .toArray(),
    nppsCollection(db)
      .find({ countryId: "TER", retiredAt: null }, { projection: { name: 1, party: 1 } })
      .sort({ name: 1 })
      .limit(80)
      .toArray(),
    loadTerenaAssemblyRoster(db),
    findSeatedTerenaPresident(db),
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1 } })
      .toArray(),
  ]);
  const partyNames = new Map(parties.map((row) => [String(row.sequentialId), row.name]));
  const partyLabel = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    return partyNames.get(raw) ?? (/^\d+$/.test(raw) ? "Independent" : raw);
  };
  const presidentIdentity = president
    ? president.isNPP && president.nppId
      ? `npp:${president.nppId.toHexString()}`
      : president.characterId
        ? `player:${president.characterId.toHexString()}`
        : null
    : null;
  const member = viewerIdentity ? roster.byIdentity.get(viewerIdentity) : undefined;
  const isAssemblyMember = !!member && member.kind === "human" && member.eligibleSeats > 0;
  const holderByPosition = new Map(members.map((row) => [row.positionId, row]));
  const ministers: ExecutiveMinisterView[] = [...TER_CABINET_POSITIONS]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((position) => {
      const holder = holderByPosition.get(position.id);
      return {
        positionId: position.id,
        positionName: position.name,
        holderName: holder?.characterName ?? null,
        holderKind: holder ? (holder.isNPP ? "npp" : "character") : null,
        party: partyLabel(holder?.party),
      };
    });
  const viewerKey = viewerIdentity;
  const regulations = state.regulations
    .slice(-40)
    .reverse()
    .map((row) => ({
      id: row._id.toHexString(),
      kind: row.kind,
      title: row.title,
      text: row.text,
      legalBasis: row.legalBasis,
      scope: row.scope,
      status: row.status,
      issuerName: row.issuerName,
      issuedTurn: row.issuedTurn,
      reviewEndsTurn: row.reviewEndsTurn,
      issuedDate: terenaCivilDateAtTurn(row.issuedTurn, 2028),
      reviewEndsDate:
        row.reviewEndsTurn != null ? terenaCivilDateAtTurn(row.reviewEndsTurn, 2028) : null,
      seatsFor: row.tally?.seatsFor ?? 0,
      seatsAgainst: row.tally?.seatsAgainst ?? 0,
      seatsAbstain: row.tally?.seatsAbstain ?? 0,
      seatsRequired: row.seatsRequired,
      viewerVoted: viewerKey != null && Boolean(row.votes?.[viewerKey]),
    }));
  const treaties = state.treaties
    .slice(-30)
    .reverse()
    .map((row) => ({
      id: row._id.toHexString(),
      title: row.title,
      summary: row.summary,
      partner: row.partner,
      category: row.category,
      status: row.status,
      proposedByName: row.proposedByName,
      proposedTurn: row.proposedTurn,
      votingEndsTurn: row.votingEndsTurn,
      seatsFor: row.tally?.seatsFor ?? 0,
      seatsAgainst: row.tally?.seatsAgainst ?? 0,
      seatsAbstain: row.tally?.seatsAbstain ?? 0,
      seatsRequired: row.seatsRequired,
      viewerVoted: viewerKey != null && Boolean(row.votes?.[viewerKey]),
    }));
  return {
    currentTurn: input.currentTurn,
    viewer: {
      characterId: viewerId?.toHexString() ?? null,
      isPresident: viewerIdentity != null && viewerIdentity === presidentIdentity,
      isAssemblyMember,
      seatedAssembly: !!member,
    },
    ministers,
    candidates: npps.map((npp) => ({
      id: npp._id.toHexString(),
      name: npp.name ?? "Citizen",
      party: partyLabel(npp.party) ?? "Independent",
    })),
    regulations,
    treaties,
  };
}
