/**
 * Native Terena provincial governor host.
 *
 * Current governors, election contests, candidacies, ballots and term history
 * live in the TER country game-state row. Seated governors are mirrored to
 * native elected official rows and holder currentOffice fields. Rules and
 * policy defaults live in rules/governors.ts.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { ElectedOfficial } from "@/lib/db/types/officials";
import { withSessionDb } from "@/lib/db/sessionDb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import geography from "./data/terena_geography.json";
import officesData from "./data/terena_offices.json";
import { terenaOpeningId } from "./openingIds";
import { terenaCivilDateAtTurn } from "./rules/presidentialElection";
import { terenaAssumptionDate, terenaRegularElectionOnOrAfter } from "./rules/constitution";
import {
  countTerenaGovernorBallots,
  terenaGovernorCandidateEligibility,
  terenaGovernorOfficeId,
  terenaGovernorRegularTimeline,
  terenaGovernorTermFor,
  terenaGovernorVacancyCalendar,
  terenaGovernorNpcBallotPreferences,
  terenaNextRegularGovernorPoll,
  terenaGovernorProvinceId,
  TERENA_GOVERNOR_POLICY,
  TERENA_GOVERNOR_RESPONSIBILITIES,
  type TerenaGovernorBallot,
  type TerenaGovernorTerm,
  type TerenaGovernorVacancyCalendar,
} from "./rules/governors";
import type {
  TerenaGovernorBallotRecord,
  TerenaGovernorCandidacy,
  TerenaGovernorElectionRecord,
  TerenaGovernorState,
  TerenaGovernorTermRecord,
  TerenaGovernorVacancyRecord,
} from "./governorTypes";

export { TERENA_GOVERNOR_RESPONSIBILITIES };

const PROVINCES = geography.provinces as readonly {
  id: string;
  name: string;
  population: number;
}[];

const GOVERNOR_OFFICES = new Map(
  (officesData.offices as readonly { id: string; kind: string; province_id?: string }[])
    .filter((office) => office.kind === "governor" && office.province_id)
    .map((office) => [office.province_id!, office.id] as const)
);

type GovernorFigure = {
  id: string;
  name: string;
  party_id?: string | null;
  home_province_id?: string;
  roles?: readonly { type: string; jurisdiction_id?: string }[];
};

async function loadGovernorFigures(): Promise<Map<string, GovernorFigure>> {
  const figuresData = (await import("./data/terena_starting_figures.json")).default;
  return new Map(
    (figuresData.figures as readonly GovernorFigure[])
      .filter((figure) => figure.roles?.some((role) => role.type === "governor"))
      .flatMap((figure) => {
        const role = figure.roles!.find((row) => row.type === "governor");
        return role?.jurisdiction_id ? [[role.jurisdiction_id, figure] as const] : [];
      })
  );
}

type GovernorStateDocument = {
  _id: string;
  countryId?: string;
  terenaGovernors?: TerenaGovernorState;
  updatedAt?: Date;
};

type GovernorOfficial = ElectedOfficial & {
  terenaGovernorTerm?: {
    officeId: string;
    provinceId: string;
    pollDate: string;
    assumptionDate: string;
    termEnd: string;
    cycle: number;
    source: TerenaGovernorTermRecord["source"];
    electionId?: string;
  };
};

export interface TerenaGovernorLifecycleResult {
  electionsScheduled: number;
  candidaciesFiled: number;
  electionsCertified: number;
  governorsSeated: number;
  vacanciesRecorded: number;
}

function parseGovernorState(raw: unknown): TerenaGovernorState | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<TerenaGovernorState>;
  if (
    value.version !== 1 ||
    typeof value.revision !== "number" ||
    !value.current ||
    typeof value.current !== "object" ||
    !Array.isArray(value.history) ||
    !Array.isArray(value.elections)
  )
    return null;
  return value as TerenaGovernorState;
}

function officeIdFor(provinceId: string): string {
  return GOVERNOR_OFFICES.get(provinceId) ?? terenaGovernorOfficeId(provinceId);
}

function foundingTermFor(startingYear: number): TerenaGovernorTerm {
  const nextPoll = terenaNextRegularGovernorPoll({ startingYear });
  const pollYear = Number(nextPoll.slice(0, 4));
  const previousPoll = terenaRegularElectionOnOrAfter(
    "terAssembly",
    `${pollYear - TERENA_GOVERNOR_POLICY.termYears}-01-01`,
    { termYears: TERENA_GOVERNOR_POLICY.termYears }
  );
  const term = terenaGovernorTermFor(previousPoll);
  if (term.termEnd !== terenaAssumptionDate("terAssembly", nextPoll))
    throw new Error("Founding governor term does not end at the first regular poll");
  return term;
}

async function loadStateFrom(db: Db): Promise<TerenaGovernorState | null> {
  const doc = await countryGameStatesCollection<GovernorStateDocument>(db).findOne(
    { _id: "TER" },
    { projection: { terenaGovernors: 1 } }
  );
  return parseGovernorState(doc?.terenaGovernors);
}

export async function loadTerenaGovernorState(db: Db): Promise<TerenaGovernorState | null> {
  return loadStateFrom(db);
}

function vacantTermRecord(
  provinceId: string,
  term: TerenaGovernorTerm,
  now: Date,
  reason: string
): TerenaGovernorTermRecord {
  return {
    officeId: officeIdFor(provinceId),
    provinceId,
    ...term,
    status: "vacant",
    holderIdentity: null,
    holderName: null,
    party: null,
    isNPP: false,
    nppId: null,
    characterId: null,
    source: "canonical_opening",
    electionId: null,
    electedAt: null,
    vacancy: {
      receiptId: new ObjectId().toHexString(),
      vacancyDate: now.toISOString().slice(0, 10),
      reason,
      termEnd: term.termEnd,
      regularPoll: term.pollDate,
      regularAssumption: term.assumptionDate,
      specialRequired: false,
      specialPollDeadline: term.termEnd,
      status: "pending",
    },
  };
}

async function buildInitialState(
  db: Db,
  now: Date,
  startingYear: number
): Promise<TerenaGovernorState> {
  const governorFigures = await loadGovernorFigures();
  const openingIds = [...governorFigures.values()].map((figure) =>
    terenaOpeningId("npp", figure.id)
  );
  const nppRows = await nppsCollection(db)
    .find(
      { _id: { $in: openingIds }, countryId: "TER" },
      { projection: { name: 1, party: 1, homeState: 1, retiredAt: 1 } }
    )
    .toArray();
  const byId = new Map(nppRows.map((row) => [row._id.toHexString(), row] as const));
  const founding = foundingTermFor(startingYear);
  const current: Record<string, TerenaGovernorTermRecord> = {};
  for (const province of PROVINCES) {
    const figure = governorFigures.get(province.id);
    const nppId = figure ? terenaOpeningId("npp", figure.id) : null;
    const npp = nppId ? byId.get(nppId.toHexString()) : null;
    if (figure && npp && npp.retiredAt == null) {
      current[province.id] = {
        officeId: officeIdFor(province.id),
        provinceId: province.id,
        ...founding,
        status: "sitting",
        holderIdentity: `npp:${npp._id.toHexString()}`,
        holderName: npp.name,
        party: npp.party ?? "independent",
        isNPP: true,
        nppId: npp._id.toHexString(),
        characterId: null,
        source: "canonical_opening",
        electionId: null,
        electedAt: null,
      };
    } else {
      current[province.id] = vacantTermRecord(
        province.id,
        founding,
        now,
        "canonical_holder_unavailable"
      );
    }
  }
  return { version: 1, revision: 0, current, history: [], elections: [] };
}

async function saveState(tx: Db, state: TerenaGovernorState, now: Date, inserting: boolean) {
  if (inserting) {
    const initial = { ...state, revision: 1 };
    state.revision = 1;
    const result = await countryGameStatesCollection<GovernorStateDocument>(tx).updateOne(
      { _id: "TER", terenaGovernors: { $exists: false } } as never,
      { $set: { terenaGovernors: initial, updatedAt: now }, $setOnInsert: { countryId: "TER" } },
      { upsert: true }
    );
    if (result.matchedCount === 0 && result.upsertedCount === 0)
      throw new Error("Terena governor state changed concurrently");
    return;
  }
  const expected = state.revision;
  const next = { ...state, revision: expected + 1 };
  const result = await countryGameStatesCollection<GovernorStateDocument>(tx).updateOne(
    { _id: "TER", "terenaGovernors.revision": expected } as never,
    { $set: { terenaGovernors: next, updatedAt: now } }
  );
  if (result.matchedCount !== 1) throw new Error("Terena governor state changed concurrently");
  state.revision = next.revision;
}

function holderMatchesOfficial(official: GovernorOfficial, term: TerenaGovernorTermRecord) {
  if (term.status === "vacant" || !term.holderIdentity) return false;
  const nppMatch = term.isNPP
    ? official.nppId?.toHexString() === term.nppId
    : official.nppId == null;
  const characterMatch = term.isNPP
    ? official.characterId == null
    : official.characterId?.toHexString() === term.characterId;
  return nppMatch && characterMatch;
}

async function syncGovernorOfficeHolders(
  tx: Db,
  state: TerenaGovernorState,
  now: Date
): Promise<void> {
  const officials = await electedOfficialsCollection<GovernorOfficial>(tx)
    .find({ countryId: "TER", officeType: "governor" })
    .toArray();
  const officialOps: AnyBulkWriteOperation<GovernorOfficial>[] = [];
  const nppOps: AnyBulkWriteOperation<Record<string, unknown>>[] = [];
  const characterOps: AnyBulkWriteOperation<Record<string, unknown>>[] = [];

  for (const province of PROVINCES) {
    const term = state.current[province.id];
    if (!term) continue;
    const rows = officials.filter((row) => row.state === province.id);
    const seated = term.status !== "vacant" && term.holderIdentity !== null;
    const currentRow = rows[0];
    const sameHolder = currentRow && holderMatchesOfficial(currentRow, term);
    const sameTerm = currentRow?.termEnds?.toISOString().slice(0, 10) === term.termEnd;
    if (sameHolder && sameTerm && rows.length === 1) continue;

    for (const row of rows) {
      officialOps.push({
        deleteOne: { filter: { _id: row._id, countryId: "TER", officeType: "governor" } },
      });
      const previousNpp = row.nppId;
      const previousCharacter = row.characterId;
      if (previousNpp) {
        nppOps.push({
          updateOne: {
            filter: {
              _id: previousNpp,
              countryId: "TER",
              "currentOffice.type": "governor",
              "currentOffice.state": province.id,
            },
            update: { $set: { currentOffice: null, updatedAt: now } },
          },
        });
      }
      if (previousCharacter) {
        characterOps.push({
          updateOne: {
            filter: {
              _id: previousCharacter,
              countryId: "TER",
              "currentOffice.type": "governor",
              "currentOffice.state": province.id,
            },
            update: { $set: { currentOffice: null, updatedAt: now } },
          },
        });
      }
    }
    if (!seated) continue;

    const document: GovernorOfficial = {
      _id: new ObjectId(),
      countryId: "TER",
      officeType: "governor",
      state: province.id,
      characterId: term.characterId ? new ObjectId(term.characterId) : null,
      nppId: term.isNPP && term.nppId ? new ObjectId(term.nppId) : null,
      characterName: term.holderName ?? "Governor",
      party: term.party ?? "independent",
      isNPP: term.isNPP,
      seatsHeld: 1,
      electedAt: term.electedAt ? new Date(term.electedAt) : now,
      termEnds: new Date(`${term.termEnd}T00:00:00Z`),
      createdAt: now,
      updatedAt: now,
      ...(term.electionId ? { electionId: new ObjectId(term.electionId) } : {}),
      terenaGovernorTerm: {
        officeId: term.officeId,
        provinceId: term.provinceId,
        pollDate: term.pollDate,
        assumptionDate: term.assumptionDate,
        termEnd: term.termEnd,
        cycle: term.cycle,
        source: term.source,
        ...(term.electionId ? { electionId: term.electionId } : {}),
      },
    };
    officialOps.push({ insertOne: { document } });
    const office = { type: "governor", state: province.id };
    if (term.isNPP && term.nppId) {
      nppOps.push({
        updateOne: {
          filter: {
            _id: new ObjectId(term.nppId),
            countryId: "TER",
            $or: [
              { currentOffice: null },
              { currentOffice: { $exists: false } },
              { "currentOffice.type": "governor" },
            ],
          },
          update: { $set: { currentOffice: office, updatedAt: now } },
        },
      });
    } else if (term.characterId) {
      characterOps.push({
        updateOne: {
          filter: {
            _id: new ObjectId(term.characterId),
            countryId: "TER",
            $or: [
              { currentOffice: null },
              { currentOffice: { $exists: false } },
              { "currentOffice.type": "governor" },
            ],
          },
          update: { $set: { currentOffice: office, updatedAt: now } },
        },
      });
    }
  }
  if (officialOps.length > 0)
    await electedOfficialsCollection<GovernorOfficial>(tx).bulkWrite(officialOps);
  if (nppOps.length > 0) await nppsCollection(tx).bulkWrite(nppOps as never[]);
  if (characterOps.length > 0) await charactersCollection(tx).bulkWrite(characterOps as never[]);
}

async function ensureStateInTx(
  tx: Db,
  now: Date
): Promise<{ state: TerenaGovernorState; seeded: boolean }> {
  let state = await loadStateFrom(tx);
  let seeded = false;
  if (!state) {
    const game = await gameStateCollection(tx).findOne(
      { _id: "current" },
      { projection: { startingYear: 1 } }
    );
    const startingYear = typeof game?.startingYear === "number" ? game.startingYear : 2028;
    state = await buildInitialState(tx, now, startingYear);
    await saveState(tx, state, now, true);
    seeded = true;
  }
  let added = false;
  for (const province of PROVINCES) {
    if (state.current[province.id]) continue;
    const term = foundingTermFor(2028);
    state.current[province.id] = vacantTermRecord(
      province.id,
      term,
      now,
      "province_record_missing"
    );
    added = true;
  }
  if (added) await saveState(tx, state, now, false);
  await syncGovernorOfficeHolders(tx, state, now);
  return { state, seeded };
}

function withGovernorSession<T>(db: Db, work: (tx: Db) => Promise<T>): Promise<T> {
  return db.client ? withSessionDb(db, work) : work(db);
}

export async function ensureTerenaGovernorState(
  db: Db,
  now = new Date()
): Promise<TerenaGovernorState> {
  return withGovernorSession(db, async (tx) => (await ensureStateInTx(tx, now)).state);
}

function gameTurnContext(
  game: {
    startingYear?: number;
    preIteration?: { active?: boolean };
    preIterationTurns?: number;
  } | null,
  currentTurn: number
) {
  const startingYear = typeof game?.startingYear === "number" ? game.startingYear : 2028;
  const clock = {
    preIterationActive: game?.preIteration?.active,
    preIterationTurns: game?.preIterationTurns,
  };
  const civilDate =
    currentTurn >= 1
      ? terenaCivilDateAtTurn(currentTurn, startingYear, clock)
      : `${startingYear}-01-01`;
  return { startingYear, civilDate };
}

function openElectionForProvince(
  state: TerenaGovernorState,
  provinceId: string
): TerenaGovernorElectionRecord | undefined {
  return state.elections
    .filter(
      (row) =>
        row.provinceId === provinceId && (row.status === "upcoming" || row.status === "active")
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

function nextElectionForProvince(
  state: TerenaGovernorState,
  provinceId: string
): TerenaGovernorElectionRecord | undefined {
  return (
    openElectionForProvince(state, provinceId) ??
    state.elections
      .filter((row) => row.provinceId === provinceId)
      .sort(
        (a, b) => b.pollDate.localeCompare(a.pollDate) || b.createdAt.localeCompare(a.createdAt)
      )[0]
  );
}

function scheduleRegularElections(
  state: TerenaGovernorState,
  input: { startingYear: number; currentTurn: number; now: Date }
): number {
  let scheduled = 0;
  for (const province of PROVINCES) {
    if (openElectionForProvince(state, province.id)) continue;
    const current = state.current[province.id];
    if (!current) continue;
    if (current.status === "vacant" && current.vacancy?.specialRequired) continue;
    const termYears = TERENA_GOVERNOR_POLICY.termYears;
    let pollDate = terenaNextRegularGovernorPoll({
      startingYear: input.startingYear,
      afterPollDate: current.pollDate,
      termYears,
    });
    let timeline = terenaGovernorRegularTimeline({
      startingYear: input.startingYear,
      pollDate,
      termYears,
    });
    let cycles = 0;
    while (input.currentTurn > timeline.endTurn && cycles < 12) {
      pollDate = terenaNextRegularGovernorPoll({
        startingYear: input.startingYear,
        afterPollDate: pollDate,
        termYears,
      });
      timeline = terenaGovernorRegularTimeline({
        startingYear: input.startingYear,
        pollDate,
        termYears,
      });
      cycles += 1;
    }
    if (input.currentTurn > timeline.endTurn) continue;
    if (input.currentTurn < timeline.startTurn) continue;
    const already = state.elections.some(
      (row) => row.provinceId === province.id && row.pollDate === timeline.pollDate
    );
    if (already) continue;
    const nowIso = input.now.toISOString();
    state.elections.push({
      id: new ObjectId().toHexString(),
      provinceId: province.id,
      officeId: officeIdFor(province.id),
      cycle: timeline.cycle,
      pollDate: timeline.pollDate,
      assumptionDate: timeline.assumptionDate,
      termEnd: timeline.termEnd,
      status: input.currentTurn >= timeline.startTurn ? "active" : "upcoming",
      startTurn: timeline.startTurn,
      primaryEndTurn: timeline.primaryEndTurn,
      endTurn: timeline.endTurn,
      reason: "regular",
      candidacies: [],
      ballots: {},
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    scheduled += 1;
  }
  return scheduled;
}

function scheduleVacancyElections(
  state: TerenaGovernorState,
  input: { startingYear: number; currentTurn: number; now: Date; civilDate: string }
): number {
  let scheduled = 0;
  for (const province of PROVINCES) {
    const current = state.current[province.id];
    if (!current || current.status !== "vacant" || !current.vacancy) continue;
    if (!current.vacancy.specialRequired || current.vacancy.status !== "pending") continue;
    if (openElectionForProvince(state, province.id)) continue;
    const startTurn = input.currentTurn;
    const primaryEndTurn = input.currentTurn + 4;
    const endTurn = input.currentTurn + 10;
    const pollDate = terenaCivilDateAtTurn(endTurn, input.startingYear, {
      preIterationActive: false,
      preIterationTurns: 0,
    });
    const nowIso = input.now.toISOString();
    const vacancy: TerenaGovernorVacancyRecord = {
      ...current.vacancy,
      status: "by_election_scheduled",
      electionId: new ObjectId().toHexString(),
    };
    current.vacancy = vacancy;
    state.elections.push({
      id: vacancy.electionId!,
      provinceId: province.id,
      officeId: officeIdFor(province.id),
      cycle: current.cycle,
      pollDate,
      assumptionDate: pollDate,
      termEnd: current.termEnd,
      status: "active",
      startTurn,
      primaryEndTurn,
      endTurn,
      reason: "vacancy",
      vacancy,
      candidacies: [],
      ballots: {},
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    scheduled += 1;
  }
  return scheduled;
}

async function dutiesByHolder(
  tx: Db,
  input: { nppIds: ObjectId[]; characterIds?: ObjectId[] }
): Promise<Map<string, string[]>> {
  const holders = [
    ...(input.nppIds.length ? [{ nppId: { $in: input.nppIds } }] : []),
    ...(input.characterIds?.length ? [{ characterId: { $in: input.characterIds } }] : []),
  ];
  if (holders.length === 0) return new Map();
  const rows = await electedOfficialsCollection(tx)
    .find(
      {
        countryId: "TER",
        seatsHeld: { $gt: 0 },
        $or: holders,
      },
      { projection: { nppId: 1, characterId: 1, officeType: 1, state: 1 } }
    )
    .toArray();
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const key = row.nppId
      ? `npp:${row.nppId.toHexString()}`
      : row.characterId
        ? `player:${row.characterId.toHexString()}`
        : null;
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(row.officeType);
    map.set(key, list);
  }
  return map;
}

async function fileNpcCandidacies(
  tx: Db,
  state: TerenaGovernorState,
  input: { now: Date; currentTurn: number }
): Promise<number> {
  let filed = 0;
  const open = state.elections.filter(
    (election) =>
      (election.status === "upcoming" || election.status === "active") &&
      input.currentTurn >= election.startTurn &&
      input.currentTurn < election.primaryEndTurn
  );
  if (open.length === 0) return 0;
  const provinceIds = [...new Set(open.map((row) => row.provinceId))];
  const nppRows = await nppsCollection(tx)
    .find(
      { countryId: "TER", retiredAt: null, homeState: { $in: provinceIds } },
      { projection: { _id: 1, name: 1, party: 1, homeState: 1 } }
    )
    .sort({ _id: 1 })
    .toArray();
  const duties = await dutiesByHolder(tx, { nppIds: nppRows.map((row) => row._id) });
  for (const election of open) {
    const seated = state.current[election.provinceId];
    const active = election.candidacies.filter((row) => row.status === "active");
    if (active.length >= 4) continue;
    let addedToElection = 0;
    const residents = nppRows.filter((row) => row.homeState === election.provinceId);
    const partyCounts = new Map<string, number>();
    for (const candidacy of active)
      partyCounts.set(candidacy.party, (partyCounts.get(candidacy.party) ?? 0) + 1);
    for (const npp of residents) {
      if (election.candidacies.some((row) => row.identity === `npp:${npp._id.toHexString()}`))
        continue;
      if (
        state.elections.some(
          (row) =>
            row.id !== election.id &&
            (row.status === "upcoming" || row.status === "active") &&
            row.provinceId !== election.provinceId &&
            row.candidacies.some(
              (c) => c.identity === `npp:${npp._id.toHexString()}` && c.status === "active"
            )
        )
      )
        continue;
      const activeDuties = duties.get(`npp:${npp._id.toHexString()}`) ?? [];
      const incumbentGovernorOf =
        seated?.status !== "vacant" && seated?.holderIdentity === `npp:${npp._id.toHexString()}`
          ? seated.provinceId
          : null;
      const eligibility = terenaGovernorCandidateEligibility({
        provinceId: election.provinceId,
        residentProvinceId: npp.homeState,
        activeDuties: activeDuties.filter((duty) => !(duty === "governor" && incumbentGovernorOf)),
        incumbentGovernorOf,
      });
      if (!eligibility.eligible) continue;
      if ((partyCounts.get(npp.party) ?? 0) >= 2) continue;
      const candidacy: TerenaGovernorCandidacy = {
        id: new ObjectId().toHexString(),
        electionId: election.id,
        provinceId: election.provinceId,
        identity: `npp:${npp._id.toHexString()}`,
        nppId: npp._id.toHexString(),
        characterId: null,
        name: npp.name,
        party: npp.party ?? "independent",
        isNPP: true,
        status: "active",
        source: "npc",
        support: 50,
        enteredAt: input.now.toISOString(),
        registeredTurn: input.currentTurn,
      };
      election.candidacies.push(candidacy);
      partyCounts.set(candidacy.party, (partyCounts.get(candidacy.party) ?? 0) + 1);
      filed += 1;
      addedToElection += 1;
      if (active.length + addedToElection >= 4) break;
    }
    election.updatedAt = input.now.toISOString();
  }
  return filed;
}

async function castNpcBallots(
  tx: Db,
  state: TerenaGovernorState,
  input: { now: Date; currentTurn: number }
): Promise<void> {
  const pending = state.elections.filter(
    (election) => election.status === "active" && input.currentTurn >= election.endTurn
  );
  if (pending.length === 0) return;
  const provinceIds = [...new Set(pending.map((row) => row.provinceId))];
  const nppRows = await nppsCollection(tx)
    .find(
      { countryId: "TER", retiredAt: null, homeState: { $in: provinceIds } },
      { projection: { _id: 1, party: 1, homeState: 1 } }
    )
    .sort({ _id: 1 })
    .toArray();
  for (const election of pending) {
    const candidates = election.candidacies
      .filter((row) => row.status === "active")
      .map((row) => ({ id: row.id, party: row.party, support: row.support }));
    if (candidates.length === 0) continue;
    for (const npp of nppRows) {
      if (npp.homeState !== election.provinceId) continue;
      const key = `npp:${npp._id.toHexString()}`;
      if (election.ballots[key]) continue;
      election.ballots[key] = {
        voterIdentity: key,
        rankings: terenaGovernorNpcBallotPreferences({
          voterParty: npp.party ?? "independent",
          candidates,
        }),
        receivedTurn: input.currentTurn,
        source: "npc",
      };
    }
    election.updatedAt = input.now.toISOString();
  }
}

function certifyElections(
  state: TerenaGovernorState,
  input: { now: Date; currentTurn: number }
): number {
  let certified = 0;
  for (const election of state.elections) {
    if (election.status !== "active" || input.currentTurn < election.endTurn) continue;
    const activeIds = election.candidacies
      .filter((row) => row.status === "active")
      .map((row) => row.id);
    if (activeIds.length === 0) continue;
    const ballots: TerenaGovernorBallot[] = Object.values(election.ballots).map((ballot) => ({
      voterIdentity: ballot.voterIdentity,
      rankings: ballot.rankings,
    }));
    const count = countTerenaGovernorBallots({ candidateIds: activeIds, ballots });
    election.count = count;
    if (!count.resolved || !count.winnerIdentity) {
      election.updatedAt = input.now.toISOString();
      continue;
    }
    const winner = election.candidacies.find((row) => row.id === count.winnerIdentity);
    if (!winner) continue;
    for (const row of election.candidacies) {
      if (row.status !== "active") continue;
      row.status = row.id === winner.id ? "elected" : "defeated";
    }
    election.winnerIdentity = winner.identity;
    election.status = "completed";
    election.certifiedAt = input.now.toISOString();
    election.certifiedTurn = input.currentTurn;
    election.updatedAt = input.now.toISOString();
    certified += 1;
  }
  return certified;
}

function seatCertifiedGovernors(
  state: TerenaGovernorState,
  input: { now: Date; currentTurn: number; civilDate: string }
): number {
  let seated = 0;
  for (const election of state.elections) {
    if (election.status !== "completed" || election.seatedAt) continue;
    if (election.reason === "regular" && election.assumptionDate > input.civilDate) continue;
    const winner = election.candidacies.find((row) => row.status === "elected");
    if (!winner) continue;
    const previous = state.current[election.provinceId];
    if (previous) {
      state.history.push({
        ...previous,
        status: "ended",
        endedAt: input.civilDate,
        endedReason: previous.holderIdentity ? "successor_assumed" : "vacancy_filled",
        vacancy: undefined,
      });
    }
    state.current[election.provinceId] = {
      officeId: election.officeId,
      provinceId: election.provinceId,
      pollDate: election.pollDate,
      assumptionDate: election.assumptionDate,
      termEnd: election.termEnd,
      cycle: election.cycle,
      status: "sitting",
      holderIdentity: winner.identity,
      holderName: winner.name,
      party: winner.party,
      isNPP: winner.isNPP,
      nppId: winner.nppId ?? null,
      characterId: winner.characterId ?? null,
      source: "native_election",
      electionId: election.id,
      electedAt: input.now.toISOString(),
    };
    election.seatedAt = input.now.toISOString();
    election.updatedAt = input.now.toISOString();
    seated += 1;
  }
  return seated;
}

export async function processTerenaGovernorLifecycle(
  db: Db,
  now: Date,
  currentTurn: number
): Promise<TerenaGovernorLifecycleResult> {
  if (!Number.isFinite(now.getTime()) || !Number.isSafeInteger(currentTurn) || currentTurn < 1)
    throw new Error("Invalid governor lifecycle turn");
  return withGovernorSession(db, async (tx) => {
    const result: TerenaGovernorLifecycleResult = {
      electionsScheduled: 0,
      candidaciesFiled: 0,
      electionsCertified: 0,
      governorsSeated: 0,
      vacanciesRecorded: 0,
    };
    const { state } = await ensureStateInTx(tx, now);
    const game = await gameStateCollection(tx).findOne(
      { _id: "current" },
      { projection: { startingYear: 1, preIteration: 1, preIterationTurns: 1 } }
    );
    const { startingYear, civilDate } = gameTurnContext(game, currentTurn);
    result.electionsScheduled += scheduleRegularElections(state, {
      startingYear,
      currentTurn,
      now,
    });
    result.electionsScheduled += scheduleVacancyElections(state, {
      startingYear,
      currentTurn,
      now,
      civilDate,
    });
    for (const election of state.elections) {
      if (election.status === "upcoming" && currentTurn >= election.startTurn) {
        election.status = "active";
        election.updatedAt = now.toISOString();
      }
    }
    result.candidaciesFiled += await fileNpcCandidacies(tx, state, { now, currentTurn });
    await castNpcBallots(tx, state, { now, currentTurn });
    result.electionsCertified += certifyElections(state, { now, currentTurn });
    result.governorsSeated += seatCertifiedGovernors(state, {
      now,
      currentTurn,
      civilDate,
    });
    await syncGovernorOfficeHolders(tx, state, now);
    await saveState(tx, state, now, false);
    return result;
  });
}

async function actorEligibility(
  tx: Db,
  state: TerenaGovernorState,
  input: {
    provinceId: string;
    actor: { kind: "npp" | "player"; id: ObjectId };
    person: {
      name: string;
      party?: string | null;
      homeState?: string | null;
      retiredAt?: Date | null;
    };
  }
) {
  const identity =
    input.actor.kind === "npp"
      ? `npp:${input.actor.id.toHexString()}`
      : `player:${input.actor.id.toHexString()}`;
  const [duties, officialRows] = await Promise.all([
    dutiesByHolder(
      tx,
      input.actor.kind === "npp"
        ? { nppIds: [input.actor.id] }
        : { nppIds: [], characterIds: [input.actor.id] }
    ),
    electedOfficialsCollection(tx)
      .find(
        {
          countryId: "TER",
          seatsHeld: { $gt: 0 },
          ...(input.actor.kind === "npp"
            ? { nppId: input.actor.id }
            : { characterId: input.actor.id, nppId: null }),
        },
        { projection: { officeType: 1, state: 1 } }
      )
      .toArray(),
  ]);
  const incumbentGovernor = officialRows.find((row) => row.officeType === "governor");
  const incumbentGovernorOf = incumbentGovernor?.state ?? null;
  const activeDuties = (duties.get(identity) ?? []).filter(
    (duty, index, all) =>
      !(
        duty === "governor" &&
        incumbentGovernorOf === input.provinceId &&
        all.indexOf(duty) === index
      )
  );
  const alreadyCandidateInAnotherProvince = state.elections.some(
    (election) =>
      (election.status === "upcoming" || election.status === "active") &&
      election.provinceId !== input.provinceId &&
      election.candidacies.some((row) => row.identity === identity && row.status === "active")
  );
  return {
    identity,
    eligibility: terenaGovernorCandidateEligibility({
      provinceId: input.provinceId,
      residentProvinceId: input.person.homeState ?? null,
      activeDuties,
      incumbentGovernorOf,
      retired: input.actor.kind === "npp" && input.person.retiredAt != null,
      alreadyCandidateInAnotherProvince,
    }),
  };
}

export async function fileTerenaGovernorCandidacy(
  db: Db,
  input: {
    provinceId: string;
    actor: { kind: "npp" | "player"; id: ObjectId };
    now: Date;
    currentTurn: number;
  }
): Promise<
  | { allowed: true; applied: boolean; electionId: string; candidacyId: string }
  | { allowed: false; message: string }
> {
  const provinceId = terenaGovernorProvinceId(input.provinceId);
  if (!Number.isFinite(input.now.getTime()) || !Number.isSafeInteger(input.currentTurn))
    return { allowed: false, message: "Invalid filing time" };
  return withGovernorSession(db, async (tx) => {
    const { state } = await ensureStateInTx(tx, input.now);
    const election = openElectionForProvince(state, provinceId);
    if (!election || election.status !== "active")
      return { allowed: false, message: "This governorship is not open for filing." };
    if (input.currentTurn < election.startTurn || input.currentTurn >= election.primaryEndTurn)
      return { allowed: false, message: "Governor filing has closed." };
    const person =
      input.actor.kind === "npp"
        ? await nppsCollection(tx).findOne(
            { _id: input.actor.id, countryId: "TER", retiredAt: null },
            { projection: { name: 1, party: 1, homeState: 1, retiredAt: 1 } }
          )
        : await charactersCollection(tx).findOne(
            { _id: input.actor.id, countryId: "TER" },
            { projection: { name: 1, party: 1, homeState: 1 } }
          );
    if (!person)
      return { allowed: false, message: "An active Terenan political identity is required." };
    const { identity, eligibility } = await actorEligibility(tx, state, {
      provinceId,
      actor: input.actor,
      person,
    });
    if (!eligibility.eligible)
      return {
        allowed: false,
        message: `Governor eligibility is incomplete: ${eligibility.gaps.join("; ")}`,
      };
    const existing = election.candidacies.find(
      (row) => row.identity === identity && row.status === "active"
    );
    if (existing)
      return {
        allowed: true,
        applied: false,
        electionId: election.id,
        candidacyId: existing.id,
      };
    const candidacy: TerenaGovernorCandidacy = {
      id: new ObjectId().toHexString(),
      electionId: election.id,
      provinceId,
      identity,
      nppId: input.actor.kind === "npp" ? input.actor.id.toHexString() : null,
      characterId: input.actor.kind === "player" ? input.actor.id.toHexString() : null,
      name: person.name,
      party: person.party ?? "independent",
      isNPP: input.actor.kind === "npp",
      status: "active",
      source: "human",
      support: 50,
      enteredAt: input.now.toISOString(),
      registeredTurn: input.currentTurn,
    };
    election.candidacies.push(candidacy);
    election.updatedAt = input.now.toISOString();
    await saveState(tx, state, input.now, false);
    return {
      allowed: true,
      applied: true,
      electionId: election.id,
      candidacyId: candidacy.id,
    };
  });
}

export async function castTerenaGovernorBallot(
  db: Db,
  input: {
    electionId: string;
    voterCharacterId: ObjectId;
    rankings: readonly string[];
    now: Date;
    currentTurn: number;
  }
): Promise<{ allowed: true; applied: boolean } | { allowed: false; message: string }> {
  if (!Number.isFinite(input.now.getTime()) || !Number.isSafeInteger(input.currentTurn))
    return { allowed: false, message: "Invalid ballot time" };
  return withGovernorSession(db, async (tx) => {
    const { state } = await ensureStateInTx(tx, input.now);
    const election = state.elections.find((row) => row.id === input.electionId);
    if (!election || election.status !== "active")
      return { allowed: false, message: "This governor contest is not open for voting." };
    if (input.currentTurn < election.startTurn || input.currentTurn >= election.endTurn)
      return { allowed: false, message: "Voting in this governor contest is closed." };
    const voter = await charactersCollection(tx).findOne(
      { _id: input.voterCharacterId, countryId: "TER" },
      { projection: { name: 1, homeState: 1 } }
    );
    if (!voter) return { allowed: false, message: "A Terenan character is required to vote." };
    if (voter.homeState !== election.provinceId)
      return {
        allowed: false,
        message: "Only residents of the province may vote in this contest.",
      };
    const key = `player:${input.voterCharacterId.toHexString()}`;
    if (election.ballots[key])
      return { allowed: false, message: "This character has already voted in this contest." };
    const activeIds = new Set(
      election.candidacies.filter((row) => row.status === "active").map((row) => row.id)
    );
    if (input.rankings.length === 0)
      return { allowed: false, message: "Rank at least one candidate." };
    if (new Set(input.rankings).size !== input.rankings.length)
      return { allowed: false, message: "A ranked ballot cannot repeat a candidate." };
    if (input.rankings.some((id) => !activeIds.has(id)))
      return { allowed: false, message: "A ranked choice is not an active candidate." };
    const ballot: TerenaGovernorBallotRecord = {
      voterIdentity: key,
      rankings: [...input.rankings],
      receivedTurn: input.currentTurn,
      source: "human",
    };
    election.ballots[key] = ballot;
    election.updatedAt = input.now.toISOString();
    await saveState(tx, state, input.now, false);
    return { allowed: true, applied: true };
  });
}

export async function recordTerenaGovernorVacancy(
  db: Db,
  input: {
    provinceId: string;
    vacancyDate: string;
    reason: string;
    now: Date;
    currentTurn: number;
    termYears?: number;
  }
): Promise<
  { allowed: true; calendar: TerenaGovernorVacancyCalendar } | { allowed: false; message: string }
> {
  const provinceId = terenaGovernorProvinceId(input.provinceId);
  return withGovernorSession(db, async (tx) => {
    const { state } = await ensureStateInTx(tx, input.now);
    const current = state.current[provinceId];
    if (!current || current.status === "vacant" || !current.holderIdentity)
      return { allowed: false, message: "This governorship is already vacant." };
    if (input.vacancyDate >= current.termEnd)
      return { allowed: false, message: "The vacancy date falls outside the sitting term." };
    const calendar = terenaGovernorVacancyCalendar({
      vacancyDate: input.vacancyDate,
      termEnd: current.termEnd,
      termYears: input.termYears,
    });
    const ended: TerenaGovernorTermRecord = {
      ...current,
      status: "ended",
      endedAt: input.vacancyDate,
      endedReason: input.reason,
      vacancy: undefined,
    };
    state.history.push(ended);
    state.current[provinceId] = {
      ...current,
      status: "vacant",
      holderIdentity: null,
      holderName: null,
      party: null,
      isNPP: false,
      nppId: null,
      characterId: null,
      source: "vacancy",
      vacancy: {
        receiptId: new ObjectId().toHexString(),
        vacancyDate: input.vacancyDate,
        reason: input.reason,
        termEnd: current.termEnd,
        regularPoll: calendar.regularPoll,
        regularAssumption: calendar.regularAssumption,
        specialRequired: calendar.specialRequired,
        specialPollDeadline: calendar.specialPollDeadline,
        status: calendar.specialRequired ? "pending" : "no_special_election",
      },
    };
    await syncGovernorOfficeHolders(tx, state, input.now);
    await saveState(tx, state, input.now, false);
    return { allowed: true, calendar };
  });
}

export { openElectionForProvince, nextElectionForProvince };
