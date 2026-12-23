/** Public read model for the 21 Terena provincial governorships. */
import { ObjectId, type Db } from "mongodb";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import geography from "./data/terena_geography.json";
import { terenaCivilDateAtTurn } from "./rules/presidentialElection";
import { TERENA_GOVERNOR_RESPONSIBILITIES } from "./rules/governors";
import { ensureTerenaGovernorState, nextElectionForProvince } from "./governors";
import type { TerenaGovernorElectionRecord, TerenaGovernorTermRecord } from "./governorTypes";

const PROVINCES = geography.provinces as readonly {
  id: string;
  name: string;
  population: number;
}[];

export interface TerenaGovernorPersonView {
  identity: string;
  name: string;
  party: string;
  partyName: string;
  partyColor: string;
  isNPP: boolean;
  avatarUrl: string | null;
  href: string | null;
}

export interface TerenaGovernorTermView {
  officeId: string;
  provinceId: string;
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  cycle: number;
  status: TerenaGovernorTermRecord["status"];
  source: TerenaGovernorTermRecord["source"];
  holder: TerenaGovernorPersonView | null;
  electedAt: string | null;
  endedAt: string | null;
  endedReason: string | null;
}

export interface TerenaGovernorCandidateView extends TerenaGovernorPersonView {
  id: string;
  status: "active" | "withdrawn" | "elected" | "defeated";
  source: "human" | "npc";
}

export interface TerenaGovernorElectionView {
  id: string;
  provinceId: string;
  status: TerenaGovernorElectionRecord["status"];
  reason: TerenaGovernorElectionRecord["reason"];
  pollDate: string;
  assumptionDate: string;
  termEnd: string;
  cycle: number;
  startTurn: number;
  primaryEndTurn: number;
  endTurn: number;
  filingOpen: boolean;
  votingOpen: boolean;
  candidates: TerenaGovernorCandidateView[];
  winner: TerenaGovernorCandidateView | null;
  certifiedTurn: number | null;
}

export interface TerenaGovernorProvinceView {
  provinceId: string;
  name: string;
  population: number;
  officeId: string;
  governor: (TerenaGovernorTermView & { holder: TerenaGovernorPersonView }) | null;
  vacancy: {
    vacancyDate: string;
    reason: string;
    termEnd: string;
    specialRequired: boolean;
    specialPollDeadline: string;
    status: string;
  } | null;
  election: TerenaGovernorElectionView | null;
  history: TerenaGovernorTermView[];
}

export interface TerenaGovernorDisplayData {
  turn: number;
  date: string;
  provinces: TerenaGovernorProvinceView[];
  responsibilities: readonly string[];
}

type PartyDisplay = { name: string; color: string };
const UNKNOWN_PARTY: PartyDisplay = { name: "Unaffiliated", color: "#777777" };

function parseIdentity(identity: string): { kind: "npp" | "player"; id: ObjectId } | null {
  if (identity.startsWith("npp:") && ObjectId.isValid(identity.slice(4)))
    return { kind: "npp", id: new ObjectId(identity.slice(4)) };
  if (identity.startsWith("player:") && ObjectId.isValid(identity.slice(7)))
    return { kind: "player", id: new ObjectId(identity.slice(7)) };
  return null;
}

export async function readTerenaGovernorDisplayData(
  db: Db,
  now = new Date()
): Promise<TerenaGovernorDisplayData> {
  const state = await ensureTerenaGovernorState(db, now);
  const [game, partyRows] = await Promise.all([
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, startingYear: 1, preIteration: 1, preIterationTurns: 1 } }
      )
      .catch(() => null),
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1, color: 1 } })
      .toArray(),
  ]);
  const turn = game?.currentTurn ?? 1;
  const date = terenaCivilDateAtTurn(turn, game?.startingYear ?? 2028, {
    preIterationActive: game?.preIteration?.active,
    preIterationTurns: game?.preIterationTurns,
  });
  const partyByKey = new Map<string, PartyDisplay>(
    partyRows
      .filter((row) => row.sequentialId != null)
      .map((row) => [
        String(row.sequentialId),
        { name: row.name || "Unaffiliated", color: row.color || "#777777" },
      ])
  );

  const nppIds = new Set<string>();
  const characterIds = new Set<string>();
  for (const term of Object.values(state.current)) {
    if (term.status !== "vacant" && term.holderIdentity) {
      const parsed = parseIdentity(term.holderIdentity);
      if (parsed?.kind === "npp") nppIds.add(parsed.id.toHexString());
      if (parsed?.kind === "player") characterIds.add(parsed.id.toHexString());
    }
  }
  for (const election of state.elections) {
    for (const row of election.candidacies) {
      const parsed = parseIdentity(row.identity);
      if (parsed?.kind === "npp") nppIds.add(parsed.id.toHexString());
      if (parsed?.kind === "player") characterIds.add(parsed.id.toHexString());
    }
  }
  const [nppRows, characterRows] = await Promise.all([
    nppIds.size
      ? nppsCollection(db)
          .find(
            { _id: { $in: [...nppIds].map((id) => new ObjectId(id)) } },
            { projection: { name: 1, party: 1, sequentialId: 1, avatarUrl: 1 } }
          )
          .toArray()
      : [],
    characterIds.size
      ? charactersCollection(db)
          .find(
            { _id: { $in: [...characterIds].map((id) => new ObjectId(id)) } },
            { projection: { name: 1, party: 1, sequentialId: 1, avatarUrl: 1 } }
          )
          .toArray()
      : [],
  ]);
  const people = new Map<string, TerenaGovernorPersonView>();
  const addPerson = (
    key: string,
    row: {
      name: string;
      party?: string | null;
      sequentialId?: number | null;
      avatarUrl?: string | null;
    },
    isNPP: boolean,
    fallbackName: string,
    fallbackParty: string
  ) => {
    const partyKey = row.party ?? fallbackParty;
    const party = partyByKey.get(partyKey) ?? UNKNOWN_PARTY;
    people.set(key, {
      identity: key,
      name: row.name || fallbackName,
      party: partyKey,
      partyName: party.name,
      partyColor: party.color,
      isNPP,
      avatarUrl: row.avatarUrl ?? null,
      href:
        row.sequentialId != null
          ? isNPP
            ? `/politicians/npp/${row.sequentialId}`
            : `/character/${row.sequentialId}`
          : null,
    });
  };
  for (const row of nppRows)
    addPerson(`npp:${row._id.toHexString()}`, row, true, "Governor", "independent");
  for (const row of characterRows)
    addPerson(`player:${row._id.toHexString()}`, row, false, "Governor", "independent");

  const personForTerm = (term: TerenaGovernorTermRecord): TerenaGovernorPersonView | null => {
    if (term.status === "vacant" || !term.holderIdentity) return null;
    const known = people.get(term.holderIdentity);
    if (known) return known;
    const party = partyByKey.get(term.party ?? "independent") ?? UNKNOWN_PARTY;
    return {
      identity: term.holderIdentity,
      name: term.holderName ?? "Governor",
      party: term.party ?? "independent",
      partyName: party.name,
      partyColor: party.color,
      isNPP: term.isNPP,
      avatarUrl: null,
      href: null,
    };
  };
  const termView = (term: TerenaGovernorTermRecord): TerenaGovernorTermView => ({
    officeId: term.officeId,
    provinceId: term.provinceId,
    pollDate: term.pollDate,
    assumptionDate: term.assumptionDate,
    termEnd: term.termEnd,
    cycle: term.cycle,
    status: term.status,
    source: term.source,
    holder: personForTerm(term),
    electedAt: term.electedAt ?? null,
    endedAt: term.endedAt ?? null,
    endedReason: term.endedReason ?? null,
  });
  const candidateView = (
    row: TerenaGovernorElectionRecord["candidacies"][number]
  ): TerenaGovernorCandidateView => {
    const known = people.get(row.identity);
    if (known) return { ...known, id: row.id, status: row.status, source: row.source };
    const party = partyByKey.get(row.party) ?? UNKNOWN_PARTY;
    return {
      identity: row.identity,
      id: row.id,
      name: row.name,
      party: row.party,
      partyName: party.name,
      partyColor: party.color,
      isNPP: row.isNPP,
      avatarUrl: null,
      href: null,
      status: row.status,
      source: row.source,
    };
  };
  const electionView = (election: TerenaGovernorElectionRecord): TerenaGovernorElectionView => {
    const candidates = election.candidacies.map(candidateView);
    return {
      id: election.id,
      provinceId: election.provinceId,
      status: election.status,
      reason: election.reason,
      pollDate: election.pollDate,
      assumptionDate: election.assumptionDate,
      termEnd: election.termEnd,
      cycle: election.cycle,
      startTurn: election.startTurn,
      primaryEndTurn: election.primaryEndTurn,
      endTurn: election.endTurn,
      filingOpen:
        election.status === "active" &&
        turn >= election.startTurn &&
        turn < election.primaryEndTurn,
      votingOpen:
        election.status === "active" && turn >= election.startTurn && turn < election.endTurn,
      candidates,
      winner: candidates.find((row) => row.identity === election.winnerIdentity) ?? null,
      certifiedTurn: election.certifiedTurn ?? null,
    };
  };

  const provinces: TerenaGovernorProvinceView[] = PROVINCES.map((province) => {
    const current = state.current[province.id];
    const holderTerm =
      current && current.status !== "vacant" && current.holderIdentity ? termView(current) : null;
    const holder = holderTerm?.holder ?? null;
    const governor = holderTerm && holder ? { ...holderTerm, holder } : null;
    const electionRecord = nextElectionForProvince(state, province.id);
    return {
      provinceId: province.id,
      name: province.name,
      population: province.population,
      officeId: current?.officeId ?? `OFFICE_GOVERNOR_${province.id}`,
      governor,
      vacancy:
        current?.status === "vacant" && current.vacancy
          ? {
              vacancyDate: current.vacancy.vacancyDate,
              reason: current.vacancy.reason,
              termEnd: current.vacancy.termEnd,
              specialRequired: current.vacancy.specialRequired,
              specialPollDeadline: current.vacancy.specialPollDeadline,
              status: current.vacancy.status,
            }
          : null,
      election: electionRecord ? electionView(electionRecord) : null,
      history: state.history
        .filter((row) => row.provinceId === province.id)
        .sort((a, b) => (b.endedAt ?? b.termEnd).localeCompare(a.endedAt ?? a.termEnd))
        .map(termView),
    };
  });

  return { turn, date, provinces, responsibilities: TERENA_GOVERNOR_RESPONSIBILITIES };
}
