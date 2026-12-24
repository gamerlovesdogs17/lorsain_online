import { ObjectId, type Db, type Document } from "mongodb";
import geography from "./data/terena_geography.json";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { readTerenaProvincialInstitutions } from "./provincialAssemblies";
import { terenaPartySpectrumOrder } from "./politics/rules";
import { terenaCivilDateAtTurn } from "./rules/presidentialElection";
import type {
  TerenaProvincialDelegate,
  TerenaProvincialMotion,
  TerenaProvincialMotionKind,
} from "./rules/provincialAssemblies";

export type ResolvedProvincialDelegate = {
  organizationId: string;
  partyId: string;
  partyName: string;
  partyColor: string;
  identity: string | null;
  name: string;
  href: string | null;
  avatarUrl: string | null;
  isNPP: boolean;
  weight: number;
  seated: boolean;
  isPresidingOfficer: boolean;
  presidingBasis: "elected" | "senior_delegate" | null;
};

export type ProvincialMotionView = {
  id: string;
  provinceId: string;
  title: string;
  subject: string;
  kind: TerenaProvincialMotionKind;
  sponsorIdentity: string | null;
  sponsorName: string;
  candidateIdentity: string | null;
  candidateName: string | null;
  status: "open" | "adopted" | "rejected";
  openedTurn: number;
  openedDate: string;
  closesTurn: number;
  resolvedTurn: number | null;
  resolvedDate: string | null;
  ballots: Array<{
    organizationId: string;
    identity: string;
    name: string;
    partyName: string;
    partyColor: string;
    weight: number;
    vote: "for" | "against" | "abstain";
  }>;
  totals: { yesWeight: number; noWeight: number; abstainWeight: number };
  outcome: {
    quorumMet: boolean;
    yesWeight: number;
    noWeight: number;
    abstainWeight: number;
    approved: boolean;
  } | null;
};

export type ProvincialCompositionParty = {
  partyId: string;
  partyName: string;
  partyColor: string;
  weight: number;
  delegates: number;
  spectrumOrder: number;
};

export type ProvinceAssemblyView = {
  provinceId: string;
  name: string;
  population: number;
  seats: number;
  quorum: number;
  totalWeight: number;
  delegates: ResolvedProvincialDelegate[];
  composition: ProvincialCompositionParty[];
  presidingOfficer: ResolvedProvincialDelegate | null;
  priority: { subject: string; adoptedTurn: number; adoptedDate: string; motionId: string } | null;
  openMotions: ProvincialMotionView[];
  decidedMotions: ProvincialMotionView[];
};

type ArchivedProvincialMotionRow = Document & { motion?: TerenaProvincialMotion };

export type ProvincialDisplayData = {
  turn: number;
  date: string;
  provinces: ProvinceAssemblyView[];
  playerDelegate: { provinceId: string; organizationId: string; identity: string } | null;
};

type PartyDisplay = { name: string; color: string; spectrumOrder: number };

type PersonDisplay = {
  name: string;
  avatarUrl: string | null;
  href: string | null;
  isNPP: boolean;
};

const UNKNOWN_PARTY: PartyDisplay = {
  name: "Unaffiliated",
  color: "#777777",
  spectrumOrder: 50,
};

function parseIdentity(identity: string): { kind: "npp" | "player"; id: string } | null {
  if (identity.startsWith("npp:")) return { kind: "npp", id: identity.slice(4) };
  if (identity.startsWith("player:")) return { kind: "player", id: identity.slice(7) };
  return null;
}

function toObjectId(hex: string): ObjectId | null {
  return ObjectId.isValid(hex) ? new ObjectId(hex) : null;
}

function partyKey(partyId: string | null | undefined): string {
  const value = (partyId ?? "").trim();
  return value || "independent";
}

/**
 * Resolve the seated provincial assemblies, their weighted delegations and
 * legislative business into public-facing records with real names, party
 * labels and portraits instead of internal identifiers.
 */
export async function readProvincialDisplayData(
  db: Db,
  viewerCharacterId: string | null,
  options: { provinceId?: string } = {}
): Promise<ProvincialDisplayData> {
  const [institutions, game, archivedRows] = await Promise.all([
    readTerenaProvincialInstitutions(db),
    gameStateCollection(db)
      .findOne(
        { _id: "current" },
        { projection: { currentTurn: 1, startingYear: 1, preIteration: 1, preIterationTurns: 1 } }
      )
      .catch(() => null),
    options.provinceId
      ? countryGameStatesCollection<ArchivedProvincialMotionRow>(db)
          .find(
            { kind: "provincial-motion-archive", provinceId: options.provinceId },
            { projection: { motion: 1 } }
          )
          .toArray()
      : [],
  ]);
  const archivedMotions: TerenaProvincialMotion[] = [];
  for (const row of archivedRows) {
    const motion = row.motion;
    if (motion && typeof motion.id === "string" && typeof motion.provinceId === "string") {
      archivedMotions.push(motion);
    }
  }
  const motionById = new Map<string, TerenaProvincialMotion>();
  for (const motion of institutions.motions) motionById.set(motion.id, motion);
  for (const motion of archivedMotions) {
    if (!motionById.has(motion.id)) motionById.set(motion.id, motion);
  }
  const allMotions = [...motionById.values()];
  const turn = game?.currentTurn ?? 1;
  const date = terenaCivilDateAtTurn(turn, game?.startingYear ?? 2028, {
    preIterationActive: game?.preIteration?.active,
    preIterationTurns: game?.preIterationTurns,
  });

  const identityStrings = new Set<string>();
  for (const assembly of institutions.assemblies) {
    for (const delegate of assembly.delegates) {
      if (delegate.identity) identityStrings.add(delegate.identity);
    }
    if (assembly.presidingOfficer?.identity)
      identityStrings.add(assembly.presidingOfficer.identity);
  }
  for (const motion of institutions.motions) {
    if (motion.sponsorIdentity) identityStrings.add(motion.sponsorIdentity);
    if (motion.candidateIdentity) identityStrings.add(motion.candidateIdentity);
    for (const ballot of Object.values(motion.ballots)) identityStrings.add(ballot.identity);
  }

  const nppIds: ObjectId[] = [];
  const characterIds: ObjectId[] = [];
  for (const identity of identityStrings) {
    const parsed = parseIdentity(identity);
    if (!parsed) continue;
    const oid = toObjectId(parsed.id);
    if (!oid) continue;
    if (parsed.kind === "npp") nppIds.push(oid);
    else characterIds.push(oid);
  }

  const partyIds = new Set<string>();
  for (const assembly of institutions.assemblies) {
    for (const delegate of assembly.delegates) partyIds.add(partyKey(delegate.partyId));
  }
  const partySequentialIds = [...partyIds]
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);

  const [npps, players, parties] = await Promise.all([
    nppIds.length
      ? nppsCollection(db)
          .find(
            { _id: { $in: nppIds } },
            { projection: { name: 1, sequentialId: 1, avatarUrl: 1 } }
          )
          .toArray()
      : [],
    characterIds.length
      ? charactersCollection(db)
          .find(
            { _id: { $in: characterIds } },
            { projection: { name: 1, sequentialId: 1, avatarUrl: 1 } }
          )
          .toArray()
      : [],
    partySequentialIds.length
      ? politicalPartiesCollection(db)
          .find(
            { countryId: "TER", sequentialId: { $in: partySequentialIds } },
            { projection: { sequentialId: 1, name: 1, color: 1, canonicalPartyId: 1 } }
          )
          .toArray()
      : [],
  ]);

  const partyDisplay = new Map<string, PartyDisplay>();
  for (const party of parties) {
    const key = String(party.sequentialId);
    partyDisplay.set(key, {
      name: party.name || "Unaffiliated",
      color: party.color || "#777777",
      spectrumOrder: terenaPartySpectrumOrder(party.canonicalPartyId, party.name),
    });
  }
  const partyFor = (partyId: string | null | undefined): PartyDisplay => {
    const key = partyKey(partyId);
    if (key === "independent") return { name: "Independent", color: "#777777", spectrumOrder: 50 };
    return partyDisplay.get(key) ?? UNKNOWN_PARTY;
  };

  const personDisplay = new Map<string, PersonDisplay>();
  for (const row of npps) {
    const seq = row.sequentialId;
    personDisplay.set(`npp:${row._id.toHexString()}`, {
      name: row.name || "Delegate",
      avatarUrl: row.avatarUrl ?? null,
      href: `/politicians/npp/${seq ?? row._id.toHexString()}`,
      isNPP: true,
    });
  }
  for (const row of players) {
    personDisplay.set(`player:${row._id.toHexString()}`, {
      name: row.name || "Delegate",
      avatarUrl: row.avatarUrl ?? null,
      href: row.sequentialId != null ? `/character/${row.sequentialId}` : null,
      isNPP: false,
    });
  }
  const personFor = (identity: string | null): PersonDisplay => {
    if (!identity) {
      return { name: "Seat vacant", avatarUrl: null, href: null, isNPP: false };
    }
    return (
      personDisplay.get(identity) ?? {
        name: "Delegate",
        avatarUrl: null,
        href: null,
        isNPP: identity.startsWith("npp:"),
      }
    );
  };

  const motionView = (motion: TerenaProvincialMotion): ProvincialMotionView => {
    const ballots = Object.values(motion.ballots).map((ballot) => {
      const person = personFor(ballot.identity);
      const party = partyFor(ballot.partyId);
      return {
        organizationId: ballot.organizationId,
        identity: ballot.identity,
        name: person.name,
        partyName: party.name,
        partyColor: party.color,
        weight: ballot.weight,
        vote: ballot.vote,
      };
    });
    const totals = ballots.reduce(
      (sum, ballot) => {
        if (ballot.vote === "for") sum.yesWeight += ballot.weight;
        else if (ballot.vote === "against") sum.noWeight += ballot.weight;
        else sum.abstainWeight += ballot.weight;
        return sum;
      },
      { yesWeight: 0, noWeight: 0, abstainWeight: 0 }
    );
    return {
      id: motion.id,
      provinceId: motion.provinceId,
      title: motion.title,
      subject: motion.subject,
      kind: motion.kind,
      sponsorIdentity: motion.sponsorIdentity,
      sponsorName: personFor(motion.sponsorIdentity).name,
      candidateIdentity: motion.candidateIdentity ?? null,
      candidateName: motion.candidateIdentity ? personFor(motion.candidateIdentity).name : null,
      status: motion.status,
      openedTurn: motion.openedTurn,
      openedDate: motion.openedDate,
      closesTurn: motion.closesTurn,
      resolvedTurn: motion.resolvedTurn ?? null,
      resolvedDate: motion.resolvedDate ?? null,
      ballots: ballots.sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name)),
      totals,
      outcome: motion.outcome ?? null,
    };
  };

  const provinceViews: ProvinceAssemblyView[] = geography.provinces.map((province) => {
    const assembly = institutions.assemblies.find((row) => row.provinceId === province.id);
    const delegatesRaw = assembly?.delegates ?? [];
    const presiding = assembly?.presidingOfficer ?? null;
    const officerKey = presiding ? `${presiding.organizationId}:${presiding.identity}` : null;

    const resolvedDelegates: ResolvedProvincialDelegate[] = delegatesRaw.map((delegate) => {
      const party = partyFor(delegate.partyId);
      const person = personFor(delegate.identity);
      const seated = delegate.identity !== null;
      const isOfficer = seated && officerKey === `${delegate.organizationId}:${delegate.identity}`;
      return {
        organizationId: delegate.organizationId,
        partyId: delegate.partyId,
        partyName: party.name,
        partyColor: party.color,
        identity: delegate.identity,
        name: seated ? person.name : "Seat vacant",
        href: seated ? person.href : null,
        avatarUrl: seated ? person.avatarUrl : null,
        isNPP: seated ? person.isNPP : false,
        weight: delegate.weight,
        seated,
        isPresidingOfficer: isOfficer,
        presidingBasis: isOfficer && presiding ? presiding.basis : null,
      };
    });
    resolvedDelegates.sort((a, b) => {
      if (a.isPresidingOfficer !== b.isPresidingOfficer) return a.isPresidingOfficer ? -1 : 1;
      return b.weight - a.weight || a.partyName.localeCompare(b.partyName);
    });

    const compositionMap = new Map<string, ProvincialCompositionParty>();
    for (const delegate of resolvedDelegates) {
      const party = partyFor(delegate.partyId);
      const existing = compositionMap.get(delegate.partyId);
      if (existing) {
        existing.weight += delegate.weight;
        existing.delegates += delegate.seated ? 1 : 0;
      } else {
        compositionMap.set(delegate.partyId, {
          partyId: delegate.partyId,
          partyName: party.name,
          partyColor: party.color,
          weight: delegate.weight,
          delegates: delegate.seated ? 1 : 0,
          spectrumOrder: party.spectrumOrder,
        });
      }
    }
    const composition = [...compositionMap.values()].sort(
      (a, b) =>
        a.spectrumOrder - b.spectrumOrder ||
        b.weight - a.weight ||
        a.partyName.localeCompare(b.partyName)
    );
    const totalWeight = resolvedDelegates.reduce(
      (sum, delegate) => sum + (delegate.seated ? delegate.weight : 0),
      0
    );
    const presidingView = resolvedDelegates.find((delegate) => delegate.isPresidingOfficer) ?? null;
    const priorityRecord = institutions.priorities[province.id] ?? null;
    const provinceMotions = allMotions.filter((motion) => motion.provinceId === province.id);
    const openMotions = provinceMotions
      .filter((motion) => motion.status === "open")
      .map(motionView)
      .sort((a, b) => a.closesTurn - b.closesTurn || a.openedTurn - b.openedTurn);
    const decidedMotions = provinceMotions
      .filter((motion) => motion.status !== "open")
      .map(motionView)
      .sort((a, b) => (b.resolvedTurn ?? 0) - (a.resolvedTurn ?? 0));

    return {
      provinceId: province.id,
      name: province.name,
      population: province.population,
      seats: assembly?.seats ?? 0,
      quorum: assembly?.quorum ?? 0,
      totalWeight,
      delegates: resolvedDelegates,
      composition,
      presidingOfficer: presidingView,
      priority: priorityRecord
        ? {
            subject: priorityRecord.subject,
            adoptedTurn: priorityRecord.adoptedTurn,
            adoptedDate: priorityRecord.adoptedDate,
            motionId: priorityRecord.motionId,
          }
        : null,
      openMotions,
      decidedMotions,
    };
  });

  let playerDelegate: ProvincialDisplayData["playerDelegate"] = null;
  if (viewerCharacterId) {
    const identity = `player:${viewerCharacterId}`;
    for (const assembly of institutions.assemblies) {
      const delegate = assembly.delegates.find(
        (row: TerenaProvincialDelegate) => row.identity === identity
      );
      if (delegate) {
        playerDelegate = {
          provinceId: assembly.provinceId,
          organizationId: delegate.organizationId,
          identity,
        };
        break;
      }
    }
  }

  return { turn, date, provinces: provinceViews, playerDelegate };
}
