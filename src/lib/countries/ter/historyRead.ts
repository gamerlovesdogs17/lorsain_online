/**
 * Persistent historical record for the Republic of Terena.
 *
 * Reads the canonical founding records together with native simulation
 * collections (elections, mandates, constitutional amendments, judicial
 * history, civil society events, country history and long-horizon telemetry)
 * so the website can explain how the world reached its present state.
 */
import type { Db } from "mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { countryHistoryCollection } from "@/lib/db/repositories/countryHistory";
import { statesCollection } from "@/lib/db/repositories/states";
import { governmentApprovalsCollection } from "@/lib/db/repositories/governmentApprovals";
import {
  civilSocietyCivicEventsCollection,
  civilSocietyOrganizationsCollection,
} from "@/lib/db/collections/civilSociety";
import {
  getApprovalTelemetryCollection,
  getMacroTelemetryCollection,
} from "@/lib/db/collections/longHorizonTelemetry";
import { readTerenaAssembly } from "./assemblyRead";
import { getTerenaCourtReadModel } from "./judicial";
import { resolveTerenaConstituencyName } from "./constituencyNames";
import { terenaCivilDateAtTurn } from "./rules/presidentialElection";
import {
  emptyTerenaConstitutionalState,
  findTerenaAmendmentAlternative,
  terenaConstitutionalOrder,
} from "./rules/constitutionalAmendments";
import partiesData from "./data/terena_parties.json";
import historyTimelineData from "./data/terena_history_timeline.json";
import presidentialAdministrationsData from "./data/terena_presidential_administrations.json";

export type HistoryParty = { id: string; name: string; color: string };

export type HistoryElectionRecord = {
  key: string;
  type: "president" | "president_special" | "assembly" | "assembly_special";
  typeLabel: string;
  pollDate: string | null;
  year: number | null;
  cycle: number | null;
  constituency: string | null;
  seatsFilled: number | null;
  vacancies: number | null;
  winners: Array<{ name: string; party: HistoryParty; constituency: string | null }>;
  seatTotals: Array<{ party: HistoryParty; seats: number }>;
  candidateCount: number;
};

export type HistoryAdministration = {
  name: string;
  party: HistoryParty;
  electedDate: string | null;
  termStart: string | null;
  termEnd: string | null;
  current: boolean;
  source: "founding" | "simulation";
  note: string | null;
};

export type HistoryAssemblyTerm = {
  year: number | null;
  pollDate: string | null;
  assumptionDate: string | null;
  termEnd: string | null;
  cycle: number | null;
  seatsFilled: number;
  vacancies: number;
  composition: Array<{ party: HistoryParty; seats: number }>;
  source: "founding" | "simulation";
};

export type HistoryConstitutionalRecord = {
  title: string;
  subject: string | null;
  alternative: string | null;
  statusLabel: string;
  detail: string | null;
  date: string | null;
};

export type HistoryCourtRecord = {
  date: string | null;
  title: string;
  detail: string | null;
};

export type HistoryCivilEvent = {
  date: string | null;
  organization: string;
  title: string;
  kindLabel: string;
  participants: number;
  outcome: string | null;
};

export type HistoryEconomyPoint = {
  turn: number;
  year: number | null;
  gdpMillions: number | null;
  population: number | null;
  approval: number | null;
};

export type HistoryTimelineEntry = { year: number | null; title: string };

export type HistoryWorldEvent = { date: string | null; title: string; detail: string | null };

export type TerenaHistoryReadModel = {
  currentTurn: number;
  civilDate: string | null;
  nextAssemblyElection: {
    pollDate: string | null;
    assumptionDate: string | null;
    electionYear: number | null;
    endDate: string | null;
  } | null;
  sittingPresident: { name: string; party: HistoryParty; since: string | null } | null;
  sittingAssembly: {
    totalSeats: number;
    filledSeats: number;
    vacantSeats: number;
    composition: Array<{ party: HistoryParty; seats: number }>;
  };
  nextTermEnd: string | null;
  administrations: HistoryAdministration[];
  elections: HistoryElectionRecord[];
  assemblyTerms: HistoryAssemblyTerm[];
  constitution: {
    lastAmendedDate: string | null;
    ratified: HistoryConstitutionalRecord[];
    proposals: HistoryConstitutionalRecord[];
  };
  court: {
    seatedJustices: number;
    vacancies: number;
    records: HistoryCourtRecord[];
    decidedCases: HistoryCourtRecord[];
  };
  civilSociety: {
    organizationCount: number;
    events: HistoryCivilEvent[];
  };
  economy: {
    series: HistoryEconomyPoint[];
    current: HistoryEconomyPoint | null;
    currentApproval: number | null;
  };
  foundingTimeline: HistoryTimelineEntry[];
  worldEvents: HistoryWorldEvent[];
};

type StaticParty = { id: string; name: string; color?: string };
type DbPartyRow = {
  sequentialId?: number;
  name?: string;
  color?: string;
  canonicalPartyId?: string | null;
  dissolvedAt?: Date | null;
};
type ElectionRow = {
  _id: unknown;
  electionType?: string;
  status?: string;
  state?: string | null;
  electionYear?: number | null;
  cycle?: number | null;
  endTurn?: number | null;
  terenaPresidentialMandate?: {
    pollDate?: string;
    assumptionDate?: string;
    certification?: {
      winnerCandidateId?: string;
      winnerIdentity?: string;
      turn?: number;
    };
  };
  terenaAssemblyMandate?: {
    pollDate?: string;
    assumptionDate?: string;
    termEnd?: string;
    cycle?: number;
    certification?: {
      seatsFilled?: number;
      vacancies?: number;
      winners?: Array<{
        candidateId?: string;
        identity?: string;
        party?: string;
        constituencyId?: string;
      }>;
    };
  };
  terenaAssemblyVacancy?: { constituencyId?: string; termEnd?: string };
};
type CandidateRow = {
  _id: unknown;
  electionId?: unknown;
  characterName?: string | null;
  party?: string | null;
  isNPP?: boolean;
  status?: string;
  characterId?: string | null;
  nppId?: string | null;
  constituencyId?: string | null;
};
type ConstitutionalStateRow = {
  proposals?: Array<{
    id?: string;
    subjectId?: string;
    targetClauseId?: string;
    alternativeId?: string;
    title?: string;
    status?: string;
    assemblyForSeats?: number;
    assemblyAgainstSeats?: number;
    provincesRequired?: number;
    provincialYes?: string[];
    provincialNo?: string[];
    createdTurn?: number;
    ratifiedTurn?: number;
  }>;
  ratified?: Array<{
    proposalId?: string;
    subjectId?: string;
    alternativeId?: string;
    title?: string;
    clauseText?: string;
    ratifiedTurn?: number;
    ratifiedDate?: string;
  }>;
};

const FALLBACK_PARTY: HistoryParty = { id: "independent", name: "Independent", color: "#777777" };
const staticParties = (partiesData as { parties?: StaticParty[] }).parties ?? [];
const staticPartyById = new Map(staticParties.map((party) => [party.id, party]));

function staticParty(canonicalId: string | null | undefined): HistoryParty {
  if (!canonicalId) return FALLBACK_PARTY;
  const party = staticPartyById.get(canonicalId);
  if (!party) return { id: canonicalId, name: canonicalId, color: "#777777" };
  return { id: party.id, name: party.name, color: party.color ?? "#777777" };
}

function buildPartyResolver(parties: DbPartyRow[]) {
  const bySequentialId = new Map<string, HistoryParty>();
  const byCanonicalId = new Map<string, HistoryParty>();
  for (const party of parties) {
    const canonical = staticParty(party.canonicalPartyId);
    const resolved: HistoryParty = {
      id: String(party.sequentialId ?? canonical.id),
      name: party.name || canonical.name,
      color: party.color || canonical.color,
    };
    if (party.sequentialId != null) bySequentialId.set(String(party.sequentialId), resolved);
    if (party.canonicalPartyId) byCanonicalId.set(party.canonicalPartyId, resolved);
  }
  return (partyId: string | null | undefined): HistoryParty => {
    if (!partyId || partyId === "independent") return FALLBACK_PARTY;
    const direct = bySequentialId.get(String(partyId)) ?? byCanonicalId.get(String(partyId));
    if (direct) return direct;
    if (partyId.startsWith("PARTY_")) return staticParty(partyId);
    return FALLBACK_PARTY;
  };
}

function electionTypeLabel(type: HistoryElectionRecord["type"]): string {
  if (type === "president") return "Presidential election";
  if (type === "president_special") return "Special presidential election";
  if (type === "assembly") return "National Assembly election";
  return "Assembly by-election";
}

function identityKey(kind: "npp" | "character", id: string | null | undefined): string | null {
  return id ? `${kind}:${id}` : null;
}

function candidateIdentity(candidate: CandidateRow): string | null {
  return (
    identityKey("npp", candidate.nppId) ?? identityKey("character", candidate.characterId) ?? null
  );
}

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export async function readTerenaHistory(db: Db): Promise<TerenaHistoryReadModel> {
  const [game, countryState, parties, officials, allElections] = await Promise.all([
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        {
          projection: {
            currentTurn: 1,
            startingYear: 1,
            preIteration: 1,
            preIterationTurns: 1,
            nppTurnoverEnabled: 1,
            nppPartyRenewalEnabled: 1,
          },
        }
      )
      .catch(() => null),
    countryGameStatesCollection(db)
      .findOne({ _id: "TER" }, { projection: { terenaConstitutional: 1, currentTurn: 1 } })
      .catch(() => null),
    politicalPartiesCollection(db)
      .find({ countryId: "TER" })
      .project<DbPartyRow>({
        sequentialId: 1,
        name: 1,
        color: 1,
        canonicalPartyId: 1,
        dissolvedAt: 1,
      })
      .toArray()
      .catch(() => []),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", seatsHeld: { $gt: 0 } },
        {
          projection: {
            officeType: 1,
            characterName: 1,
            party: 1,
            nppId: 1,
            characterId: 1,
            electedAt: 1,
            heldSinceTurn: 1,
            seatsHeld: 1,
          },
        }
      )
      .toArray()
      .catch(() => []),
    electionsCollection<ElectionRow>(db)
      .find({ countryId: "TER" })
      .sort({ endTurn: 1, _id: 1 })
      .toArray()
      .catch(() => []),
  ]);

  const currentTurn = game?.currentTurn ?? 1;
  const startingYear = game?.startingYear ?? 2028;
  const clock = {
    preIterationActive: game?.preIteration?.active,
    preIterationTurns: game?.preIterationTurns,
  };
  const turnDate = (turn: number | null | undefined): string | null => {
    if (!turn || turn < 1 || !Number.isFinite(turn)) return null;
    try {
      return terenaCivilDateAtTurn(Math.floor(turn), startingYear, clock);
    } catch {
      return null;
    }
  };
  const civilDate = turnDate(currentTurn);
  const resolveParty = buildPartyResolver(parties);

  const resolvedElections = allElections.filter(
    (row) => row.status === "completed" || row.status === "resolved"
  );
  const resolvedIds = resolvedElections.map((row) => row._id);
  const resolvedStringIds = resolvedIds.map(String);
  // electionCandidates.electionId is stored as an ObjectId; legacy rows may
  // carry a string. Query both types so winners and candidate counts resolve.
  const candidateLookupIds = [...resolvedIds, ...resolvedStringIds];
  const candidateDocs =
    resolvedIds.length > 0
      ? await electionCandidatesCollection<CandidateRow>(db)
          .find({ electionId: { $in: candidateLookupIds } })
          .toArray()
          .catch(() => [])
      : [];
  const candidatesByElection = new Map<string, CandidateRow[]>();
  for (const candidate of candidateDocs) {
    const key = String(candidate.electionId ?? "");
    const rows = candidatesByElection.get(key) ?? [];
    rows.push(candidate);
    candidatesByElection.set(key, rows);
  }
  const candidateById = new Map<string, CandidateRow>();
  const candidateByIdentity = new Map<string, CandidateRow>();
  for (const candidate of candidateDocs) {
    candidateById.set(String(candidate._id), candidate);
    const identity = candidateIdentity(candidate);
    if (identity && !candidateByIdentity.has(identity))
      candidateByIdentity.set(identity, candidate);
  }
  const findCandidate = (candidateId?: string, identity?: string): CandidateRow | null => {
    if (candidateId && candidateById.has(candidateId)) return candidateById.get(candidateId)!;
    if (identity && candidateByIdentity.has(identity)) return candidateByIdentity.get(identity)!;
    return null;
  };

  // Group regular Assembly elections by poll/cycle so all 48 constituencies form one national term.
  type Group = { type: HistoryElectionRecord["type"]; docs: ElectionRow[] };
  const groups = new Map<string, Group>();
  for (const election of resolvedElections) {
    const type =
      election.electionType === "president"
        ? "president"
        : election.electionType === "special_president"
          ? "president_special"
          : election.electionType === "terAssembly"
            ? "assembly"
            : election.electionType === "special_terAssembly"
              ? "assembly_special"
              : null;
    if (!type) continue;
    const mandate = election.terenaAssemblyMandate;
    const key =
      type === "assembly"
        ? `assembly:${election.cycle ?? election.electionYear ?? "term"}:${mandate?.pollDate ?? ""}`
        : `${type}:${String(election._id)}`;
    const group = groups.get(key) ?? { type, docs: [] };
    group.docs.push(election);
    groups.set(key, group);
  }

  const electionRecords: HistoryElectionRecord[] = [];
  for (const [key, group] of groups.entries()) {
    if (group.type === "president" || group.type === "president_special") {
      const election = group.docs[0]!;
      const mandate = election.terenaPresidentialMandate;
      const certification = mandate?.certification;
      const winner = findCandidate(certification?.winnerCandidateId, certification?.winnerIdentity);
      const party = resolveParty(winner?.party ?? null);
      const candidates = candidatesByElection.get(String(election._id)) ?? [];
      const pollDate = mandate?.pollDate ?? null;
      electionRecords.push({
        key,
        type: group.type,
        typeLabel: electionTypeLabel(group.type),
        pollDate,
        year: pollDate ? Number(pollDate.slice(0, 4)) : (election.electionYear ?? null),
        cycle: election.cycle ?? null,
        constituency: null,
        seatsFilled: 1,
        vacancies: 0,
        winners: certification
          ? [
              {
                name: winner?.characterName ?? "Certified winner",
                party,
                constituency: null,
              },
            ]
          : [],
        seatTotals: [],
        candidateCount: candidates.length,
      });
      continue;
    }

    if (group.type === "assembly_special") {
      const election = group.docs[0]!;
      const mandate = election.terenaAssemblyMandate;
      const winnerRow = mandate?.certification?.winners?.[0];
      const winner = findCandidate(winnerRow?.candidateId, winnerRow?.identity);
      const constituencyId =
        winnerRow?.constituencyId ??
        election.terenaAssemblyVacancy?.constituencyId ??
        election.state ??
        null;
      const pollDate = mandate?.pollDate ?? null;
      const candidates = candidatesByElection.get(String(election._id)) ?? [];
      electionRecords.push({
        key,
        type: "assembly_special",
        typeLabel: electionTypeLabel("assembly_special"),
        pollDate,
        year: pollDate ? Number(pollDate.slice(0, 4)) : (election.electionYear ?? null),
        cycle: election.cycle ?? null,
        constituency: constituencyId ? resolveTerenaConstituencyName(constituencyId) : null,
        seatsFilled: mandate?.certification?.seatsFilled ?? 0,
        vacancies: mandate?.certification?.vacancies ?? 0,
        winners: winnerRow
          ? [
              {
                name: winner?.characterName ?? "Certified winner",
                party: resolveParty(winnerRow.party ?? winner?.party ?? null),
                constituency: constituencyId ? resolveTerenaConstituencyName(constituencyId) : null,
              },
            ]
          : [],
        seatTotals: [],
        candidateCount: candidates.length,
      });
      continue;
    }

    let seatsFilled = 0;
    let vacancies = 0;
    let pollDate: string | null = null;
    let electionYear: number | null = null;
    let cycle: number | null = null;
    const partySeats = new Map<string, number>();
    let candidateCount = 0;
    for (const election of group.docs) {
      const mandate = election.terenaAssemblyMandate;
      pollDate ??= mandate?.pollDate ?? null;
      electionYear ??= election.electionYear ?? null;
      cycle ??= election.cycle ?? null;
      const certification = mandate?.certification;
      if (!certification) continue;
      seatsFilled += certification.seatsFilled ?? 0;
      vacancies += certification.vacancies ?? 0;
      for (const winner of certification.winners ?? []) {
        const partyId = String(winner.party ?? "independent");
        partySeats.set(partyId, (partySeats.get(partyId) ?? 0) + 1);
      }
      candidateCount += (candidatesByElection.get(String(election._id)) ?? []).length;
    }
    if (seatsFilled === 0 && partySeats.size === 0) continue;
    const seatTotals = [...partySeats.entries()]
      .map(([partyId, seats]) => ({ party: resolveParty(partyId), seats }))
      .sort((a, b) => b.seats - a.seats);
    electionRecords.push({
      key,
      type: "assembly",
      typeLabel: electionTypeLabel("assembly"),
      pollDate,
      year: pollDate ? Number(pollDate.slice(0, 4)) : electionYear,
      cycle,
      constituency: null,
      seatsFilled,
      vacancies,
      winners: [],
      seatTotals,
      candidateCount,
    });
  }
  electionRecords.sort((a, b) => {
    const dateA = a.pollDate ?? "";
    const dateB = b.pollDate ?? "";
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    return a.key.localeCompare(b.key);
  });

  // Upcoming regular Assembly election schedule (active or upcoming).
  const scheduledAssembly = allElections
    .filter(
      (row) =>
        row.electionType === "terAssembly" &&
        (row.status === "active" || row.status === "upcoming") &&
        row.terenaAssemblyMandate
    )
    .sort(
      (a, b) => (a.endTurn ?? Number.MAX_SAFE_INTEGER) - (b.endTurn ?? Number.MAX_SAFE_INTEGER)
    )[0];
  const nextAssemblyElection = scheduledAssembly
    ? {
        pollDate: scheduledAssembly.terenaAssemblyMandate?.pollDate ?? null,
        assumptionDate: scheduledAssembly.terenaAssemblyMandate?.assumptionDate ?? null,
        electionYear: scheduledAssembly.electionYear ?? null,
        endDate: turnDate(scheduledAssembly.endTurn),
      }
    : null;

  // Sitting president from elected officials.
  const presidentOfficial = officials.find((row) => row.officeType === "president");
  const sittingPresident = presidentOfficial
    ? {
        name: presidentOfficial.characterName || "President",
        party: resolveParty(presidentOfficial.party ?? null),
        since: null as string | null,
      }
    : null;
  if (sittingPresident && presidentOfficial) {
    const sim = electionRecords.find(
      (row) =>
        row.type === "president" &&
        row.winners.some((winner) => winner.name === sittingPresident.name)
    );
    const matchedDoc = sim
      ? resolvedElections.find(
          (row) => row.electionType === "president" && groupKeyFor(row) === sim.key
        )
      : null;
    sittingPresident.since = matchedDoc?.terenaPresidentialMandate?.assumptionDate ?? null;
  }
  function groupKeyFor(row: ElectionRow): string {
    return `president:${String(row._id)}`;
  }

  // Administrations: founding canon followed by simulated presidential elections.
  const staticAdministrations =
    (
      presidentialAdministrationsData as {
        administrations?: Array<{
          id: string;
          president_name: string;
          party_id?: string;
          elected?: string;
          term_start?: string;
          term_end?: string;
          status?: string;
          notes?: string;
        }>;
      }
    ).administrations ?? [];
  const administrations: HistoryAdministration[] = staticAdministrations.map((row) => ({
    name: row.president_name,
    party: staticParty(row.party_id),
    electedDate: row.elected ?? null,
    termStart: row.term_start ?? null,
    termEnd: row.term_end ?? null,
    current: false,
    source: "founding" as const,
    note: row.notes ?? null,
  }));
  const simulatedPresidents = resolvedElections
    .filter((row) => row.electionType === "president" || row.electionType === "special_president")
    .map((row) => {
      const mandate = row.terenaPresidentialMandate;
      const winner = findCandidate(
        mandate?.certification?.winnerCandidateId,
        mandate?.certification?.winnerIdentity
      );
      const party = resolveParty(winner?.party ?? null);
      return {
        name: winner?.characterName ?? "Certified winner",
        party,
        electedDate: mandate?.pollDate ?? null,
        termStart: mandate?.assumptionDate ?? null,
        termEnd: null as string | null,
        current: false,
        source: "simulation" as const,
        note: null as string | null,
      };
    })
    .sort((a, b) => (a.termStart ?? "").localeCompare(b.termStart ?? ""));
  for (const row of simulatedPresidents) {
    const existingIndex = administrations.findIndex(
      (item) => item.name === row.name && item.termStart === row.termStart
    );
    if (existingIndex >= 0) administrations[existingIndex] = row;
    else administrations.push(row);
  }
  administrations.sort((a, b) => (a.termStart ?? "").localeCompare(b.termStart ?? ""));
  if (sittingPresident) {
    for (let index = administrations.length - 1; index >= 0; index -= 1) {
      if (administrations[index]!.name === sittingPresident.name) {
        administrations[index]!.current = true;
        sittingPresident.since ??= administrations[index]!.termStart;
        break;
      }
    }
  }

  // Assembly terms and sitting composition.
  const assemblyRead = await readTerenaAssembly(db).catch(() => null);
  const sittingAssembly = assemblyRead
    ? {
        totalSeats: assemblyRead.totalSeats,
        filledSeats: assemblyRead.filledSeats,
        vacantSeats: assemblyRead.vacantSeats,
        composition: assemblyRead.composition.map((row) => ({
          party: { id: row.partyId, name: row.partyName, color: row.partyColor },
          seats: row.seats,
        })),
      }
    : { totalSeats: 420, filledSeats: 0, vacantSeats: 420, composition: [] };
  const assembly2026Data = (await import("./data/terena_election_assembly_2026.json")).default as {
    national_party_seats?: Record<string, number>;
    election_date?: string;
  };
  const foundingSeats = assembly2026Data.national_party_seats ?? {};
  const foundingComposition = Object.entries(foundingSeats)
    .map(([partyId, seats]) => ({ party: resolveParty(partyId), seats }))
    .sort((a, b) => b.seats - a.seats);
  const assemblyTerms: HistoryAssemblyTerm[] = [
    {
      year: 2026,
      pollDate: assembly2026Data.election_date ?? null,
      assumptionDate: null,
      termEnd: nextAssemblyElection?.assumptionDate ?? "2030-06-01",
      cycle: 2026,
      seatsFilled: Object.values(foundingSeats).reduce((sum, seats) => sum + seats, 0),
      vacancies: 0,
      composition: foundingComposition,
      source: "founding",
    },
  ];
  const simulatedGeneral = resolvedElections.filter((row) => row.electionType === "terAssembly");
  const simulatedGeneralGroups = new Map<string, ElectionRow[]>();
  for (const row of simulatedGeneral) {
    const mandate = row.terenaAssemblyMandate;
    if (!mandate?.certification) continue;
    const key = `${row.cycle ?? row.electionYear ?? "term"}:${mandate.pollDate ?? ""}`;
    const rows = simulatedGeneralGroups.get(key) ?? [];
    rows.push(row);
    simulatedGeneralGroups.set(key, rows);
  }
  for (const rows of simulatedGeneralGroups.values()) {
    let pollDate: string | null = null;
    let assumptionDate: string | null = null;
    let termEnd: string | null = null;
    let cycle: number | null = null;
    let seatsFilled = 0;
    let vacancies = 0;
    const partySeats = new Map<string, number>();
    for (const row of rows) {
      const mandate = row.terenaAssemblyMandate!;
      pollDate ??= mandate.pollDate ?? null;
      assumptionDate ??= mandate.assumptionDate ?? null;
      termEnd ??= mandate.termEnd ?? null;
      cycle ??= mandate.cycle ?? row.cycle ?? null;
      seatsFilled += mandate.certification?.seatsFilled ?? 0;
      vacancies += mandate.certification?.vacancies ?? 0;
      for (const winner of mandate.certification?.winners ?? []) {
        partySeats.set(
          String(winner.party ?? "independent"),
          (partySeats.get(String(winner.party ?? "independent")) ?? 0) + 1
        );
      }
    }
    assemblyTerms.push({
      year: pollDate ? Number(pollDate.slice(0, 4)) : null,
      pollDate,
      assumptionDate,
      termEnd,
      cycle,
      seatsFilled,
      vacancies,
      composition: [...partySeats.entries()]
        .map(([partyId, seats]) => ({ party: resolveParty(partyId), seats }))
        .sort((a, b) => b.seats - a.seats),
      source: "simulation",
    });
  }
  assemblyTerms.sort((a, b) => (a.pollDate ?? "").localeCompare(b.pollDate ?? ""));
  const latestSimulationTerm = [...assemblyTerms]
    .reverse()
    .find((term) => term.source === "simulation");
  const nextTermEnd =
    latestSimulationTerm?.termEnd ??
    nextAssemblyElection?.assumptionDate ??
    assemblyTerms[0]?.termEnd ??
    null;

  // Constitution and amendments.
  const constitutional = (countryState as { terenaConstitutional?: ConstitutionalStateRow } | null)
    ?.terenaConstitutional;
  let orderLastAmended: string | null = null;
  try {
    orderLastAmended = terenaConstitutionalOrder(
      (constitutional ?? emptyTerenaConstitutionalState()) as never
    ).lastAmendedDate;
  } catch {
    orderLastAmended = null;
  }
  const constitutionalLabel = (subjectId?: string, alternativeId?: string) => {
    if (!subjectId) return { subject: null, alternative: null };
    const found = findTerenaAmendmentAlternative(subjectId, alternativeId ?? "");
    return {
      subject: found?.subject?.subject ?? null,
      alternative: found?.alternative?.label ?? null,
    };
  };
  const ratifiedRecords: HistoryConstitutionalRecord[] = (constitutional?.ratified ?? [])
    .map((row) => {
      const label = constitutionalLabel(row.subjectId, row.alternativeId);
      return {
        title: row.title || label.alternative || label.subject || "Constitutional amendment",
        subject: label.subject,
        alternative: label.alternative,
        statusLabel: "Ratified",
        detail: row.clauseText ?? null,
        date: row.ratifiedDate ?? null,
      };
    })
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const statusLabels: Record<string, string> = {
    assembly_voting: "Before the National Assembly",
    pending_provincial: "Awaiting provincial ratification",
    ratified: "Ratified",
    failed: "Failed",
  };
  const proposalRecords: HistoryConstitutionalRecord[] = (constitutional?.proposals ?? [])
    .map((row) => {
      const label = constitutionalLabel(row.subjectId, row.alternativeId);
      const detailParts: string[] = [];
      if (row.status === "assembly_voting") {
        detailParts.push(
          `${row.assemblyForSeats ?? 0} for and ${row.assemblyAgainstSeats ?? 0} against in the Assembly`
        );
      } else if (row.status === "pending_provincial") {
        detailParts.push(
          `${row.provincialYes?.length ?? 0} provincial assemblies in favour, ${row.provincialNo?.length ?? 0} against, ${row.provincesRequired ?? 0} required`
        );
      }
      return {
        title: row.title || label.alternative || label.subject || "Constitutional proposal",
        subject: label.subject,
        alternative: label.alternative,
        statusLabel: statusLabels[row.status ?? ""] ?? "Proposed",
        detail: detailParts.join("; ") || null,
        date: turnDate(row.ratifiedTurn ?? row.createdTurn),
      };
    })
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  // Constitutional Court.
  const court = await getTerenaCourtReadModel(db).catch(() => null);
  const courtRecords: HistoryCourtRecord[] = (court?.history ?? [])
    .slice()
    .sort((a, b) => b.turn - a.turn)
    .slice(0, 12)
    .map((row) => ({
      date: row.date ?? turnDate(row.turn),
      title: row.summary,
      detail: row.kind ? titleCase(row.kind) : null,
    }));
  const decisionLabels: Record<string, string> = {
    strike: "Struck down as unconstitutional",
    uphold: "Upheld as constitutional",
    advisory_strike: "Advisory opinion: inconsistent with the Constitution",
    advisory_uphold: "Advisory opinion: consistent with the Constitution",
    no_ruling: "No ruling reached",
  };
  const decidedCases: HistoryCourtRecord[] = (court?.cases ?? [])
    .filter((row) => row.status === "decided")
    .sort((a, b) => (b.decidedTurn ?? b.openedTurn) - (a.decidedTurn ?? a.openedTurn))
    .slice(0, 12)
    .map((row) => ({
      date: row.decidedDate ?? turnDate(row.decidedTurn),
      title: row.title,
      detail: row.decision ? (decisionLabels[row.decision] ?? "Decided") : null,
    }));

  // Civil society milestones.
  const [organizations, civilEvents] = await Promise.all([
    civilSocietyOrganizationsCollection(db)
      .find({ countryId: "TER" }, { projection: { _id: 1 } })
      .toArray()
      .catch(() => []),
    civilSocietyCivicEventsCollection(db)
      .find({ countryId: "TER", status: "completed" })
      .sort({ endTurn: -1 })
      .limit(12)
      .toArray()
      .catch(() => []),
  ]);
  const kindLabels: Record<string, string> = {
    petition: "Petition",
    campaign: "Campaign",
    protest: "Protest",
    demonstration: "Demonstration",
    meeting: "Public meeting",
  };
  const events: HistoryCivilEvent[] = civilEvents.map((row) => ({
    date: turnDate(row.endTurn ?? row.startTurn),
    organization: row.orgName || "Civil society organization",
    title: row.title,
    kindLabel: kindLabels[row.kind ?? ""] ?? "Civic event",
    participants: row.actualParticipants ?? 0,
    outcome: row.outcomeSummary ?? null,
  }));

  // Long-horizon economic and demographic series (national aggregates of durable telemetry).
  const [macroRows, approvalRows, states, currentApprovalRow] = await Promise.all([
    getMacroTelemetryCollection(db)
      .aggregate<{
        _id: { worldId?: string; turn: number; metric: string };
        year: number | null;
        total: number;
      }>([
        {
          $match: {
            country: "TER",
            metric: { $in: ["economic.gdp", "population.population"] },
          },
        },
        {
          $group: {
            _id: { worldId: "$worldId", turn: "$turn", metric: "$metric" },
            year: { $first: "$year" },
            total: { $sum: "$value" },
          },
        },
      ])
      .toArray()
      .catch(() => []),
    getApprovalTelemetryCollection(db)
      .find(
        { country: "TER", region: null },
        { projection: { worldId: 1, turn: 1, year: 1, approval: 1 } }
      )
      .toArray()
      .catch(() => []),
    statesCollection(db)
      .find({ countryId: "TER" }, { projection: { population: 1, gdp: 1 } })
      .toArray()
      .catch(() => []),
    governmentApprovalsCollection(db)
      .findOne({ _id: "TER" as never }, { projection: { approvalRating: 1, updatedAt: 1 } })
      .catch(() => null),
  ]);
  const worldMaxTurn = new Map<string, number>();
  for (const row of macroRows) {
    const worldId = row._id.worldId ?? "";
    worldMaxTurn.set(worldId, Math.max(worldMaxTurn.get(worldId) ?? 0, row._id.turn));
  }
  for (const row of approvalRows) {
    const worldId = row.worldId ?? "";
    worldMaxTurn.set(worldId, Math.max(worldMaxTurn.get(worldId) ?? 0, row.turn));
  }
  let activeWorldId: string | null = null;
  let activeTurn = -1;
  for (const [worldId, maxTurn] of worldMaxTurn.entries()) {
    if (maxTurn > activeTurn) {
      activeTurn = maxTurn;
      activeWorldId = worldId;
    }
  }
  const pointsByTurn = new Map<number, HistoryEconomyPoint>();
  for (const row of macroRows) {
    if (activeWorldId == null || (row._id.worldId ?? "") !== activeWorldId) continue;
    const point = pointsByTurn.get(row._id.turn) ?? {
      turn: row._id.turn,
      year: row.year ?? null,
      gdpMillions: null,
      population: null,
      approval: null,
    };
    point.year ??= row.year ?? null;
    if (row._id.metric === "economic.gdp") point.gdpMillions = row.total;
    if (row._id.metric === "population.population") point.population = row.total;
    pointsByTurn.set(row._id.turn, point);
  }
  for (const row of approvalRows) {
    if (activeWorldId != null && (row.worldId ?? "") !== activeWorldId) continue;
    const point = pointsByTurn.get(row.turn) ?? {
      turn: row.turn,
      year: row.year ?? null,
      gdpMillions: null,
      population: null,
      approval: null,
    };
    point.year ??= row.year ?? null;
    point.approval = row.approval ?? null;
    pointsByTurn.set(row.turn, point);
  }
  const allPoints = [...pointsByTurn.values()].sort((a, b) => a.turn - b.turn);
  const latestByYear = new Map<number, HistoryEconomyPoint>();
  for (const point of allPoints) {
    if (point.year == null) continue;
    const existing = latestByYear.get(point.year);
    if (!existing || point.turn >= existing.turn) latestByYear.set(point.year, point);
  }
  let yearlyPoints = [...latestByYear.values()].sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
  if (yearlyPoints.length > 12) {
    const first = yearlyPoints[0]!;
    const last = yearlyPoints[yearlyPoints.length - 1]!;
    const step = (yearlyPoints.length - 1) / 11;
    const sampled: HistoryEconomyPoint[] = [first];
    for (let index = 1; index < 11; index += 1) {
      sampled.push(yearlyPoints[Math.round(index * step)]!);
    }
    sampled.push(last);
    yearlyPoints = sampled;
  }
  if (
    allPoints.length > 0 &&
    yearlyPoints[yearlyPoints.length - 1]?.turn !== allPoints[allPoints.length - 1]!.turn
  ) {
    yearlyPoints.push(allPoints[allPoints.length - 1]!);
  }
  const livePopulation = states.reduce((sum, row) => sum + (row.population ?? 0), 0);
  const liveGdp = states.reduce((sum, row) => sum + (row.gdp ?? 0), 0);
  const currentPoint: HistoryEconomyPoint | null =
    allPoints.length > 0
      ? { ...allPoints[allPoints.length - 1]! }
      : states.length > 0
        ? {
            turn: currentTurn,
            year: startingYear + Math.floor(Math.max(0, currentTurn - 1) / 48),
            gdpMillions: liveGdp > 0 ? liveGdp : null,
            population: livePopulation > 0 ? livePopulation : null,
            approval: currentApprovalRow?.approvalRating ?? null,
          }
        : null;

  // Founding timeline and recorded world events.
  const foundingTimeline: HistoryTimelineEntry[] = (
    (historyTimelineData as { timeline?: Array<{ year: number; title: string }> }).timeline ?? []
  )
    .map((row) => ({ year: row.year, title: row.title }))
    .sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
  const worldEventRows = await countryHistoryCollection(db)
    .find({ countryId: "TER" }, { projection: { turn: 1, title: 1, eventType: 1, description: 1 } })
    .sort({ turn: -1 })
    .limit(20)
    .toArray()
    .catch(() => []);
  const worldEvents: HistoryWorldEvent[] = worldEventRows.map((row) => ({
    date: turnDate((row as { turn?: number }).turn),
    title: (row as { title?: string }).title ?? "National event",
    detail: null,
  }));

  return {
    currentTurn,
    civilDate,
    nextAssemblyElection,
    sittingPresident,
    sittingAssembly,
    nextTermEnd,
    administrations,
    elections: electionRecords,
    assemblyTerms,
    constitution: {
      lastAmendedDate: orderLastAmended,
      ratified: ratifiedRecords,
      proposals: proposalRecords,
    },
    court: {
      seatedJustices: court?.seats.filter((seat) => seat.occupied).length ?? 0,
      vacancies: court?.vacancies ?? 0,
      records: courtRecords,
      decidedCases,
    },
    civilSociety: {
      organizationCount: organizations.length,
      events,
    },
    economy: {
      series: yearlyPoints,
      current: currentPoint,
      currentApproval: currentApprovalRow?.approvalRating ?? null,
    },
    foundingTimeline,
    worldEvents,
  };
}
