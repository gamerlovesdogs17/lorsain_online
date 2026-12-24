/**
 * Terena Constitutional Court host.
 *
 * Opening Justices are seated from actual canonical NPP records. Future
 * appointments run through presidential nomination and a weighted three-fifths
 * Assembly confirmation. Cases are decided only by seated Justices' recorded
 * votes under the operative judicial-review mode.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import { afterCommit, unboundDb, withSessionDb } from "@/lib/db/sessionDb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { billsCollection } from "@/lib/db/repositories/bills";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { assertTerenaConstitutionalTarget } from "./constitutionalTarget";
import { hasSuspendedTerenaDuties } from "./actingDuties";
import { terenaOpeningId } from "./openingIds";
import { terenaCivilDateAtTurn } from "./rules/presidentialElection";
import {
  emptyTerenaConstitutionalState,
  terenaConstitutionalOrder,
} from "./rules/constitutionalAmendments";
import { terenaCourtTermYears } from "./rules/constitutionalLaw";
import {
  TERENA_COURT_CHIEF_SEAT,
  TERENA_COURT_SEATS,
  terenaCourtSeatTitle,
  terenaJusticeConfirmationSeats,
  terenaJusticeNomineeGaps,
  TERENA_JUSTICE_MIN_QUORUM,
  terenaJusticeReviewOutcome,
  terenaJusticeTermEnd,
  terenaJusticeTermExpired,
  type TerenaCourtCaseKind,
  type TerenaJusticeCaseVote,
  type TerenaJusticeReviewGround,
  type TerenaJusticeReviewOutcome,
} from "./rules/judiciary";

export interface TerenaJusticeNomination {
  id: string;
  seatIndex: number;
  nomineeKind: "npp" | "player";
  nomineeId: string;
  nomineeIdentity: string;
  nomineeName: string;
  party: string;
  nominatedByPresidentIdentity: string;
  status: "pending_confirmation" | "confirmed" | "rejected";
  openedTurn: number;
  openedDate: string;
  closesTurn: number;
  ballots: Record<string, { vote: "for" | "against" | "abstain"; seats: number; castTurn: number }>;
  confirmedTurn?: number;
  confirmedDate?: string;
  officialId?: string;
  termEnds?: string;
}

export interface TerenaConstitutionalCase {
  id: string;
  title: string;
  kind: TerenaCourtCaseKind;
  ground: TerenaJusticeReviewGround;
  challengedType: "bill" | "executive_act" | "provincial_act" | "emergency" | "official";
  challengedId?: string;
  filedBy: string;
  question: string;
  status: "open" | "decided";
  openedTurn: number;
  openedDate: string;
  votes: Record<string, { justiceIdentity: string; vote: TerenaJusticeCaseVote; castTurn: number }>;
  outcome?: TerenaJusticeReviewOutcome;
  decision?: TerenaJusticeReviewOutcome["decision"];
  decidedTurn?: number;
  decidedDate?: string;
}

export interface TerenaJudicialHistoryEntry {
  id: string;
  kind: "nomination" | "confirmation" | "vacancy" | "ruling";
  seatIndex?: number;
  caseId?: string;
  summary: string;
  turn: number;
  date: string;
}

export interface TerenaJudicialState {
  nominations: TerenaJusticeNomination[];
  cases: TerenaConstitutionalCase[];
  history: TerenaJudicialHistoryEntry[];
}

export function emptyTerenaJudicialState(): TerenaJudicialState {
  return { nominations: [], cases: [], history: [] };
}

function isoDate(value: Date | undefined): string | null {
  if (!value || !Number.isFinite(value.getTime())) return null;
  return value.toISOString().slice(0, 10);
}

function dateFromIso(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid civil date");
  return new Date(`${value}T00:00:00Z`);
}

function holderIdentity(row: {
  nppId?: ObjectId | null;
  characterId?: ObjectId | null;
}): string | null {
  if (row.nppId) return `npp:${row.nppId.toHexString()}`;
  if (row.characterId) return `player:${row.characterId.toHexString()}`;
  return null;
}

async function readJudicialState(db: Db): Promise<TerenaJudicialState> {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaJudicial: 1 } }
  );
  const state = row?.terenaJudicial;
  if (!state) return emptyTerenaJudicialState();
  return {
    nominations: state.nominations ?? [],
    cases: state.cases ?? [],
    history: state.history ?? [],
  };
}

/** Read-only access for the bounded NPC judicial host. */
export async function readTerenaJudicialState(db: Db): Promise<TerenaJudicialState> {
  return readJudicialState(db);
}

async function writeJudicialState(db: Db, state: TerenaJudicialState, now: Date) {
  await countryGameStatesCollection(db).updateOne(
    { _id: "TER" },
    {
      $set: { terenaJudicial: state, updatedAt: now },
      $setOnInsert: { countryId: "TER", createdAt: now },
    },
    { upsert: true }
  );
}

async function operativeOrder(db: Db) {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaConstitutional: 1 } }
  );
  return terenaConstitutionalOrder(row?.terenaConstitutional ?? emptyTerenaConstitutionalState());
}

type OpeningCourtFigure = {
  id: string;
  name: string;
  court?: {
    seat_index: number;
    chief?: boolean;
    appointed: string;
    term_ends: string;
    legal_philosophy?: string;
  };
};

async function loadOpeningCourtFigures(): Promise<OpeningCourtFigure[]> {
  const loaded = await import("./data/terena_starting_figures.json");
  const pack = loaded as {
    default?: { figures?: OpeningCourtFigure[] };
    figures?: OpeningCourtFigure[];
  };
  return (pack.default?.figures ?? pack.figures ?? []).filter((row) => row.court);
}

/**
 * Seat the nine canonical opening Justices from actual seeded NPPs. Existing
 * court rows are preserved; this never overwrites a later native appointment.
 */
export async function ensureTerenaConstitutionalCourt(db: Db, now: Date) {
  const existing = await electedOfficialsCollection(db)
    .find(
      { countryId: "TER", officeType: "constitutional_court_justice" },
      { projection: { _id: 1, courtSeatIndex: 1, nppId: 1, characterId: 1 } }
    )
    .toArray();
  const occupied = new Set(
    existing
      .map((row) => row.courtSeatIndex)
      .filter((value): value is number => typeof value === "number")
  );
  if (occupied.size >= TERENA_COURT_SEATS) return { inserted: 0, seated: existing.length };
  const figures = (await loadOpeningCourtFigures())
    .filter(
      (figure) =>
        figure.court &&
        Number.isInteger(figure.court.seat_index) &&
        figure.court.seat_index >= 0 &&
        figure.court.seat_index < TERENA_COURT_SEATS &&
        !occupied.has(figure.court.seat_index)
    )
    .sort((a, b) => a.court!.seat_index - b.court!.seat_index);
  if (figures.length === 0) return { inserted: 0, seated: existing.length };
  const nppIds = figures.map((figure) => terenaOpeningId("npp", figure.id));
  const npps = await nppsCollection(db)
    .find(
      { _id: { $in: nppIds }, countryId: "TER" },
      { projection: { _id: 1, name: 1, party: 1, currentOffice: 1, retiredAt: 1 } }
    )
    .toArray();
  const byId = new Map(npps.map((row) => [row._id.toHexString(), row]));
  const ops: AnyBulkWriteOperation<Record<string, unknown>>[] = [];
  const nppOfficeOps: Array<{
    updateOne: { filter: Record<string, unknown>; update: Record<string, unknown> };
  }> = [];
  let inserted = 0;
  const seatedNppIds: ObjectId[] = [];
  for (const figure of figures) {
    const court = figure.court!;
    const nppId = terenaOpeningId("npp", figure.id);
    const person = byId.get(nppId.toHexString());
    if (!person || person.retiredAt != null) continue;
    const officialId = terenaOpeningId("official", `constitutional_court_justice:${figure.id}`);
    const chief = court.chief === true || court.seat_index === TERENA_COURT_CHIEF_SEAT;
    const termEnds = dateFromIso(court.term_ends);
    const appointed = dateFromIso(court.appointed);
    ops.push({
      updateOne: {
        filter: { _id: officialId },
        update: {
          $setOnInsert: {
            _id: officialId,
            countryId: "TER",
            officeType: "constitutional_court_justice",
            state: "TER",
            characterId: null,
            characterName: person.name,
            isNPP: true,
            nppId,
            party: "independent",
            isAppointment: true,
            seatsHeld: 1,
            electedAt: appointed,
            termEnds,
            courtSeatIndex: court.seat_index,
            courtChief: chief,
            ...(court.legal_philosophy ? { courtLegalPhilosophy: court.legal_philosophy } : {}),
            terenaCourtAppointment: {
              seatIndex: court.seat_index,
              chief,
              appointedDate: court.appointed,
              termEnds: court.term_ends,
              legalPhilosophy: court.legal_philosophy ?? null,
              source: "canonical_opening",
            },
            createdAt: now,
            updatedAt: now,
          },
        },
        upsert: true,
      },
    });
    inserted += 1;
    seatedNppIds.push(nppId);
    if (!person.currentOffice)
      nppOfficeOps.push({
        updateOne: {
          filter: { _id: nppId, countryId: "TER", currentOffice: null },
          update: {
            $set: {
              currentOffice: { type: "constitutional_court_justice" },
              updatedAt: now,
            },
          },
        },
      });
  }
  if (ops.length > 0) await electedOfficialsCollection<Record<string, unknown>>(db).bulkWrite(ops);
  if (nppOfficeOps.length > 0) await nppsCollection(db).bulkWrite(nppOfficeOps as never[]);
  if (seatedNppIds.length > 0) {
    // Article VIII: a serving Justice holds no party membership.
    await nppsCollection(db).updateMany(
      { _id: { $in: seatedNppIds }, countryId: "TER" },
      { $set: { party: "independent", updatedAt: now } }
    );
  }
  return { inserted, seated: existing.length + inserted };
}

/** Expire fixed terms and retire deceased or retired holders without inventing replacements. */
export async function processTerenaCourtVacancies(db: Db, now: Date, currentTurn: number) {
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { startingYear: 1, preIterationTurns: 1, preIteration: 1 } }
  );
  if (!state || typeof state.startingYear !== "number") return { vacancies: 0 };
  const civilDate = terenaCivilDateAtTurn(currentTurn, state.startingYear, {
    preIterationActive: state.preIteration?.active,
    preIterationTurns: state.preIterationTurns ?? 0,
  });
  const seats = await electedOfficialsCollection(db)
    .find(
      { countryId: "TER", officeType: "constitutional_court_justice" },
      {
        projection: {
          _id: 1,
          nppId: 1,
          characterId: 1,
          characterName: 1,
          termEnds: 1,
          courtSeatIndex: 1,
          terenaCourtAppointment: 1,
        },
      }
    )
    .toArray();
  const occupied = seats.filter(
    (row) => (row.nppId != null || row.characterId != null) && (row.seatsHeld ?? 1) > 0
  );
  if (occupied.length === 0) return { vacancies: 0 };
  const nppIds = occupied.filter((row) => row.nppId).map((row) => row.nppId!);
  const npps =
    nppIds.length > 0
      ? await nppsCollection(db)
          .find({ _id: { $in: nppIds } }, { projection: { _id: 1, retiredAt: 1 } })
          .toArray()
      : [];
  const retiredNppIds = new Set(
    npps.filter((row) => row.retiredAt != null).map((row) => row._id.toHexString())
  );
  const expiring = occupied.filter((row) => {
    const termEnds = isoDate(row.termEnds) ?? row.terenaCourtAppointment?.termEnds ?? null;
    if (termEnds && terenaJusticeTermExpired({ termEnds, civilDate })) return true;
    return row.nppId ? retiredNppIds.has(row.nppId.toHexString()) : false;
  });
  if (expiring.length === 0) return { vacancies: 0 };
  const nowDate = dateFromIso(civilDate);
  const ops: AnyBulkWriteOperation<Record<string, unknown>>[] = [];
  const nppOps: Array<{
    updateOne: { filter: Record<string, unknown>; update: Record<string, unknown> };
  }> = [];
  const characterOps: typeof nppOps = [];
  const judicial = await readJudicialState(db);
  const history: TerenaJudicialHistoryEntry[] = [...judicial.history];
  for (const row of expiring) {
    const reason =
      row.nppId && retiredNppIds.has(row.nppId.toHexString()) ? "retired" : "term_expired";
    ops.push({
      updateOne: {
        filter: {
          _id: row._id,
          countryId: "TER",
          officeType: "constitutional_court_justice",
        },
        update: {
          $set: {
            nppId: null,
            characterId: null,
            isNPP: false,
            characterName: "Vacant",
            party: null,
            seatsHeld: 0,
            vacatedAt: nowDate,
            vacancyReason: reason,
            updatedAt: now,
          },
          $unset: { terenaDutySuspension: "" },
        },
      },
    });
    if (row.nppId) {
      nppOps.push({
        updateOne: {
          filter: {
            _id: row.nppId,
            countryId: "TER",
            "currentOffice.type": "constitutional_court_justice",
          },
          update: { $set: { currentOffice: null, updatedAt: now } },
        },
      });
    }
    if (row.characterId) {
      characterOps.push({
        updateOne: {
          filter: {
            _id: row.characterId,
            countryId: "TER",
            "currentOffice.type": "constitutional_court_justice",
          },
          update: { $set: { currentOffice: null, updatedAt: now } },
        },
      });
    }
    history.push({
      id: new ObjectId().toHexString(),
      kind: "vacancy",
      ...(typeof row.courtSeatIndex === "number" ? { seatIndex: row.courtSeatIndex } : {}),
      summary: `${row.characterName ?? "A Justice"} left the Constitutional Court (${reason === "retired" ? "retirement" : "term expiry"}).`,
      turn: currentTurn,
      date: civilDate,
    });
  }
  await electedOfficialsCollection<Record<string, unknown>>(db).bulkWrite(ops);
  if (nppOps.length > 0) await nppsCollection(db).bulkWrite(nppOps as never[]);
  if (characterOps.length > 0) await charactersCollection(db).bulkWrite(characterOps as never[]);
  await writeJudicialState(db, { ...judicial, history }, now);
  return { vacancies: expiring.length };
}

export async function nominateTerenaJustice(
  db: Db,
  input: {
    seatIndex: number;
    nominee: { kind: "npp" | "player"; id: ObjectId };
    turn: number;
    date: string;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (
    !Number.isInteger(input.seatIndex) ||
    input.seatIndex < 0 ||
    input.seatIndex >= TERENA_COURT_SEATS
  )
    return { ok: false as const, error: "Unknown Constitutional Court seat" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    return { ok: false as const, error: "Invalid civil date" };
  if (!Number.isSafeInteger(input.turn) || input.turn < 1)
    return { ok: false as const, error: "Invalid turn" };
  const now = input.now ?? new Date();
  return withSessionDb(db, async (tx) => {
    await ensureTerenaConstitutionalCourt(tx, now);
    const courtSeats = await electedOfficialsCollection(tx)
      .find(
        { countryId: "TER", officeType: "constitutional_court_justice" },
        { projection: { _id: 1, courtSeatIndex: 1, nppId: 1, characterId: 1, seatsHeld: 1 } }
      )
      .toArray();
    const seat = courtSeats.find((row) => row.courtSeatIndex === input.seatIndex);
    if (seat && (seat.nppId != null || seat.characterId != null) && (seat.seatsHeld ?? 1) > 0)
      return { ok: false as const, error: "This Court seat is already occupied" };
    const president = await electedOfficialsCollection(tx).findOne(
      { countryId: "TER", officeType: "president" },
      { projection: { _id: 1, nppId: 1, characterId: 1, isActing: 1 } }
    );
    const presidentIdentity = president ? holderIdentity(president) : null;
    if (!presidentIdentity)
      return { ok: false as const, error: "A sitting President must nominate a Justice" };
    const person =
      input.nominee.kind === "npp"
        ? await nppsCollection(tx).findOne(
            { _id: input.nominee.id, countryId: "TER", retiredAt: null },
            { projection: { _id: 1, name: 1, party: 1 } }
          )
        : await charactersCollection(tx).findOne(
            { _id: input.nominee.id, countryId: "TER" },
            { projection: { _id: 1, name: 1, party: 1 } }
          );
    if (!person)
      return { ok: false as const, error: "An active Terenan legal professional is required" };
    const holder =
      input.nominee.kind === "npp"
        ? { nppId: input.nominee.id }
        : { characterId: input.nominee.id };
    const [offices, cabinet] = await Promise.all([
      electedOfficialsCollection(tx)
        .find({ countryId: "TER", ...holder }, { projection: { officeType: 1, seatsHeld: 1 } })
        .toArray(),
      cabinetMembersCollection(tx)
        .find({ countryId: "TER", ...holder }, { projection: { positionId: 1 } })
        .toArray(),
    ]);
    const activeOffices = offices
      .filter((row) => row.officeType === "speaker" || (row.seatsHeld ?? 1) > 0)
      .map((row) => row.officeType);
    const gaps = terenaJusticeNomineeGaps({
      party: person.party,
      activeOffices,
      cabinetPositionIds: cabinet.map((row) => row.positionId),
    });
    if (!gaps.eligible)
      return {
        ok: false as const,
        error: `Judicial nomination is ineligible: ${gaps.gaps.join("; ")}`,
      };
    const judicial = await readJudicialState(tx);
    if (
      judicial.nominations.some(
        (row) => row.status === "pending_confirmation" && row.seatIndex === input.seatIndex
      )
    )
      return { ok: false as const, error: "A nomination for this Court seat is already pending" };
    const nomination: TerenaJusticeNomination = {
      id: new ObjectId().toHexString(),
      seatIndex: input.seatIndex,
      nomineeKind: input.nominee.kind,
      nomineeId: input.nominee.id.toHexString(),
      nomineeIdentity: `${input.nominee.kind === "npp" ? "npp" : "player"}:${input.nominee.id.toHexString()}`,
      nomineeName: person.name,
      party: person.party ?? "independent",
      nominatedByPresidentIdentity: presidentIdentity,
      status: "pending_confirmation",
      openedTurn: input.turn,
      openedDate: input.date,
      closesTurn: input.turn + 1,
      ballots: {},
    };
    const history: TerenaJudicialHistoryEntry[] = [
      ...judicial.history,
      {
        id: new ObjectId().toHexString(),
        kind: "nomination",
        seatIndex: input.seatIndex,
        summary: `The President nominated ${person.name} to the Constitutional Court.`,
        turn: input.turn,
        date: input.date,
      },
    ];
    await writeJudicialState(
      tx,
      { ...judicial, nominations: [...judicial.nominations, nomination], history },
      now
    );
    return { ok: true as const, nomination };
  });
}

export async function castTerenaJusticeConfirmationBallot(
  db: Db,
  input: {
    nominationId: string;
    voterKey: string;
    vote: "for" | "against" | "abstain";
    turn: number;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isSafeInteger(input.turn) || input.turn < 1)
    return { ok: false as const, error: "Invalid turn" };
  return withSessionDb(db, async (tx) => {
    const judicial = await readJudicialState(tx);
    const nomination = judicial.nominations.find((row) => row.id === input.nominationId);
    if (!nomination || nomination.status !== "pending_confirmation")
      return { ok: false as const, error: "Nomination is not awaiting Assembly confirmation" };
    if (input.turn > nomination.closesTurn)
      return { ok: false as const, error: "Assembly confirmation ballot has closed" };
    const officials = await electedOfficialsCollection(tx)
      .find(
        { countryId: "TER", officeType: "terAssembly", seatsHeld: { $gt: 0 } },
        { projection: { nppId: 1, characterId: 1, seatsHeld: 1, terenaDutySuspension: 1 } }
      )
      .toArray();
    const voter = officials.find((row) => {
      if (hasSuspendedTerenaDuties(row)) return false;
      const key = holderIdentity(row);
      return key === input.voterKey;
    });
    if (!voter) return { ok: false as const, error: "Only sitting Assembly members may vote" };
    const seats = voter.seatsHeld ?? 1;
    if (!Number.isSafeInteger(seats) || seats < 1)
      return { ok: false as const, error: "Invalid seated ballot weight" };
    const next: TerenaJusticeNomination = {
      ...nomination,
      ballots: {
        ...nomination.ballots,
        [input.voterKey]: { vote: input.vote, seats, castTurn: input.turn },
      },
    };
    const state = {
      ...judicial,
      nominations: judicial.nominations.map((row) => (row.id === nomination.id ? next : row)),
    };
    await writeJudicialState(tx, state, input.now ?? new Date());
    return { ok: true as const, nomination: next };
  });
}

export interface TerenaJusticeConfirmationBallotInput {
  voterKey: string;
  vote: "for" | "against" | "abstain";
}

/**
 * Record confirmation ballots for several sitting members in one state write.
 * Used by bounded NPC Assembly voting, where an identity may hold several
 * seats and all ballots must land together with the nomination state.
 */
export async function castTerenaJusticeConfirmationBallotsBatch(
  db: Db,
  input: {
    nominationId: string;
    ballots: readonly TerenaJusticeConfirmationBallotInput[];
    turn: number;
    now?: Date;
  }
): Promise<
  | { ok: true; added: number; skipped: number; nomination: TerenaJusticeNomination }
  | { ok: false; error: string }
> {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isSafeInteger(input.turn) || input.turn < 1)
    return { ok: false as const, error: "Invalid turn" };
  if (input.ballots.length === 0)
    return { ok: false as const, error: "No confirmation ballots were supplied" };
  if (input.ballots.some((ballot) => !["for", "against", "abstain"].includes(ballot.vote)))
    return { ok: false as const, error: "Invalid confirmation vote" };
  return withSessionDb(db, async (tx) => {
    const judicial = await readJudicialState(tx);
    const nomination = judicial.nominations.find((row) => row.id === input.nominationId);
    if (!nomination || nomination.status !== "pending_confirmation")
      return { ok: false as const, error: "Nomination is not awaiting Assembly confirmation" };
    if (input.turn > nomination.closesTurn)
      return { ok: false as const, error: "Assembly confirmation ballot has closed" };
    const officials = await electedOfficialsCollection(tx)
      .find(
        { countryId: "TER", officeType: "terAssembly", seatsHeld: { $gt: 0 } },
        { projection: { nppId: 1, characterId: 1, seatsHeld: 1, terenaDutySuspension: 1 } }
      )
      .toArray();
    const seatsByIdentity = new Map<string, number>();
    for (const row of officials) {
      if (hasSuspendedTerenaDuties(row)) continue;
      const key = holderIdentity(row);
      const seats = row.seatsHeld ?? 1;
      if (!key || !Number.isSafeInteger(seats) || seats < 1) continue;
      seatsByIdentity.set(key, (seatsByIdentity.get(key) ?? 0) + seats);
    }
    const nextBallots = { ...nomination.ballots };
    let added = 0;
    let skipped = 0;
    for (const ballot of input.ballots) {
      if (nextBallots[ballot.voterKey]) {
        skipped++;
        continue;
      }
      const seats = seatsByIdentity.get(ballot.voterKey);
      if (!seats) {
        skipped++;
        continue;
      }
      nextBallots[ballot.voterKey] = { vote: ballot.vote, seats, castTurn: input.turn };
      added++;
    }
    if (added === 0) return { ok: true as const, added: 0, skipped, nomination };
    const next: TerenaJusticeNomination = { ...nomination, ballots: nextBallots };
    await writeJudicialState(
      tx,
      {
        ...judicial,
        nominations: judicial.nominations.map((row) => (row.id === nomination.id ? next : row)),
      },
      input.now ?? new Date()
    );
    return { ok: true as const, added, skipped, nomination: next };
  });
}

export async function resolveTerenaJusticeConfirmation(
  db: Db,
  input: { nominationId: string; turn: number; date: string; now?: Date }
) {
  assertTerenaConstitutionalTarget(db);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    return { ok: false as const, error: "Invalid civil date" };
  const now = input.now ?? new Date();
  return withSessionDb(db, async (tx) => {
    const judicial = await readJudicialState(tx);
    const index = judicial.nominations.findIndex((row) => row.id === input.nominationId);
    if (index < 0) return { ok: false as const, error: "Nomination not found" };
    const current = judicial.nominations[index]!;
    if (current.status !== "pending_confirmation")
      return { ok: false as const, error: "Nomination is not awaiting confirmation" };
    if (input.turn < current.closesTurn)
      return { ok: false as const, error: "Assembly confirmation ballot is still open" };
    const forSeats = Object.values(current.ballots)
      .filter((ballot) => ballot.vote === "for")
      .reduce((sum, ballot) => sum + ballot.seats, 0);
    const required = terenaJusticeConfirmationSeats(420);
    if (forSeats < required) {
      const rejected: TerenaJusticeNomination = { ...current, status: "rejected" };
      const history: TerenaJudicialHistoryEntry[] = [
        ...judicial.history,
        {
          id: new ObjectId().toHexString(),
          kind: "confirmation",
          seatIndex: current.seatIndex,
          summary: `The National Assembly declined to confirm ${current.nomineeName}.`,
          turn: input.turn,
          date: input.date,
        },
      ];
      await writeJudicialState(
        tx,
        {
          ...judicial,
          nominations: judicial.nominations.map((row, i) => (i === index ? rejected : row)),
          history,
        },
        now
      );
      return { ok: true as const, confirmed: false, nomination: rejected };
    }
    await ensureTerenaConstitutionalCourt(tx, now);
    const order = await operativeOrder(tx);
    const termYears = terenaCourtTermYears(order);
    const termEnds = terenaJusticeTermEnd(input.date, termYears);
    const existingSeat = await electedOfficialsCollection(tx).findOne({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      courtSeatIndex: current.seatIndex,
    });
    const chief = current.seatIndex === TERENA_COURT_CHIEF_SEAT;
    const holder =
      current.nomineeKind === "npp"
        ? { nppId: new ObjectId(current.nomineeId), characterId: null }
        : { characterId: new ObjectId(current.nomineeId), nppId: null };
    const officialFields = {
      countryId: "TER",
      officeType: "constitutional_court_justice",
      state: "TER",
      ...holder,
      characterName: current.nomineeName,
      party: "independent",
      isNPP: current.nomineeKind === "npp",
      isAppointment: true,
      seatsHeld: 1,
      electedAt: now,
      termEnds: dateFromIso(termEnds),
      courtSeatIndex: current.seatIndex,
      courtChief: chief,
      terenaCourtAppointment: {
        seatIndex: current.seatIndex,
        chief,
        appointedDate: input.date,
        termYears,
        termEnds,
        nominatedByPresidentIdentity: current.nominatedByPresidentIdentity,
        confirmedTurn: input.turn,
        confirmationForSeats: forSeats,
        source: "native_appointment" as const,
      },
      updatedAt: now,
    };
    const officialId = existingSeat?._id ?? new ObjectId();
    const officialOps: AnyBulkWriteOperation<Record<string, unknown>>[] = [
      existingSeat
        ? {
            updateOne: {
              filter: {
                _id: existingSeat._id,
                countryId: "TER",
                officeType: "constitutional_court_justice",
              },
              update: {
                $set: officialFields,
                $unset: { vacatedAt: "", vacancyReason: "", terenaDutySuspension: "" },
              },
            },
          }
        : {
            insertOne: {
              document: { _id: officialId, ...officialFields, createdAt: now } as never,
            },
          },
    ];
    await electedOfficialsCollection<Record<string, unknown>>(tx).bulkWrite(officialOps);
    const personOps: Array<{
      updateOne: { filter: Record<string, unknown>; update: Record<string, unknown> };
    }> = [
      {
        updateOne: {
          filter: {
            _id: new ObjectId(current.nomineeId),
            countryId: "TER",
          },
          update: {
            $set: {
              currentOffice: { type: "constitutional_court_justice" },
              party: "independent",
              updatedAt: now,
            },
          },
        },
      },
    ];
    if (current.nomineeKind === "npp") await nppsCollection(tx).bulkWrite(personOps as never[]);
    else await charactersCollection(tx).bulkWrite(personOps as never[]);
    const confirmed: TerenaJusticeNomination = {
      ...current,
      status: "confirmed",
      confirmedTurn: input.turn,
      confirmedDate: input.date,
      officialId: officialId.toHexString(),
      termEnds,
    };
    const history: TerenaJudicialHistoryEntry[] = [
      ...judicial.history,
      {
        id: new ObjectId().toHexString(),
        kind: "confirmation",
        seatIndex: current.seatIndex,
        summary: `${current.nomineeName} was confirmed as ${terenaCourtSeatTitle(current.seatIndex)}.`,
        turn: input.turn,
        date: input.date,
      },
    ];
    await writeJudicialState(
      tx,
      {
        ...judicial,
        nominations: judicial.nominations.map((row, i) => (i === index ? confirmed : row)),
        history,
      },
      now
    );
    await afterCommit(tx, async () => {
      try {
        const { createSystemNewsPost } = await import("@/lib/news");
        await createSystemNewsPost(
          `${current.nomineeName} was confirmed as ${terenaCourtSeatTitle(current.seatIndex)} for a ${termYears}-year term.`,
          "judicial",
          { db: unboundDb(tx), title: "Constitutional Court appointment" }
        );
      } catch {
        /* A Chronicle outage must not undo a completed judicial appointment. */
      }
    });
    return { ok: true as const, confirmed: true, nomination: confirmed };
  });
}

export async function fileTerenaConstitutionalCase(
  db: Db,
  input: {
    caseId?: string;
    title: string;
    kind: TerenaCourtCaseKind;
    ground: TerenaJusticeReviewGround;
    challengedType: TerenaConstitutionalCase["challengedType"];
    challengedId?: string;
    filedBy: string;
    question: string;
    turn: number;
    date: string;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1
  )
    return { ok: false as const, error: "Invalid case filing date or turn" };
  if (!input.title.trim() || !input.question.trim() || !input.filedBy.trim())
    return {
      ok: false as const,
      error: "A constitutional case requires a title, question and filing authority",
    };
  const validKinds: readonly TerenaCourtCaseKind[] = [
    "constitutional_review",
    "competence_dispute",
    "emergency_review",
    "impeachment",
  ];
  const validGrounds: readonly TerenaJusticeReviewGround[] = [
    "manifest",
    "proportionality",
    "competence",
    "procedure",
  ];
  if (!validKinds.includes(input.kind) || !validGrounds.includes(input.ground))
    return { ok: false as const, error: "Unsupported constitutional case type" };
  const caseId = input.caseId ?? new ObjectId().toHexString();
  if (!/^[a-z0-9-]{6,64}$/i.test(caseId)) return { ok: false as const, error: "Invalid case id" };
  return withSessionDb(db, async (tx) => {
    const judicial = await readJudicialState(tx);
    if (judicial.cases.some((row) => row.id === caseId))
      return { ok: false as const, error: "Use a fresh case id" };
    const legalCase: TerenaConstitutionalCase = {
      id: caseId,
      title: input.title.trim(),
      kind: input.kind,
      ground: input.ground,
      challengedType: input.challengedType,
      ...(input.challengedId ? { challengedId: input.challengedId } : {}),
      filedBy: input.filedBy,
      question: input.question.trim(),
      status: "open",
      openedTurn: input.turn,
      openedDate: input.date,
      votes: {},
    };
    await writeJudicialState(
      tx,
      { ...judicial, cases: [...judicial.cases, legalCase] },
      input.now ?? new Date()
    );
    return { ok: true as const, legalCase };
  });
}

export async function castTerenaJusticeCaseVote(
  db: Db,
  input: {
    caseId: string;
    justiceIdentity: string;
    vote: TerenaJusticeCaseVote;
    turn: number;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isSafeInteger(input.turn) || input.turn < 1)
    return { ok: false as const, error: "Invalid turn" };
  return withSessionDb(db, async (tx) => {
    const judicial = await readJudicialState(tx);
    const index = judicial.cases.findIndex((row) => row.id === input.caseId);
    if (index < 0) return { ok: false as const, error: "Constitutional case not found" };
    const current = judicial.cases[index]!;
    if (current.status !== "open")
      return { ok: false as const, error: "Constitutional case is already decided" };
    const seated = await electedOfficialsCollection(tx)
      .find(
        {
          countryId: "TER",
          officeType: "constitutional_court_justice",
          seatsHeld: { $gt: 0 },
        },
        { projection: { nppId: 1, characterId: 1, terenaDutySuspension: 1 } }
      )
      .toArray();
    const justice = seated.find((row) => {
      if (hasSuspendedTerenaDuties(row)) return false;
      return holderIdentity(row) === input.justiceIdentity;
    });
    if (!justice)
      return {
        ok: false as const,
        error: "Only a seated Justice may vote in a constitutional case",
      };
    if (current.votes[input.justiceIdentity])
      return { ok: false as const, error: "This Justice already voted in the case" };
    const next: TerenaConstitutionalCase = {
      ...current,
      votes: {
        ...current.votes,
        [input.justiceIdentity]: {
          justiceIdentity: input.justiceIdentity,
          vote: input.vote,
          castTurn: input.turn,
        },
      },
    };
    await writeJudicialState(
      tx,
      { ...judicial, cases: judicial.cases.map((row, i) => (i === index ? next : row)) },
      input.now ?? new Date()
    );
    return { ok: true as const, legalCase: next };
  });
}

export async function decideTerenaConstitutionalCase(
  db: Db,
  input: { caseId: string; turn: number; date: string; now?: Date }
) {
  assertTerenaConstitutionalTarget(db);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    return { ok: false as const, error: "Invalid civil date" };
  const now = input.now ?? new Date();
  return withSessionDb(db, async (tx) => {
    const judicial = await readJudicialState(tx);
    const index = judicial.cases.findIndex((row) => row.id === input.caseId);
    if (index < 0) return { ok: false as const, error: "Constitutional case not found" };
    const current = judicial.cases[index]!;
    if (current.status !== "open")
      return { ok: false as const, error: "Constitutional case is already decided" };
    const seated = await electedOfficialsCollection(tx).countDocuments({
      countryId: "TER",
      officeType: "constitutional_court_justice",
      seatsHeld: { $gt: 0 },
    });
    const order = await operativeOrder(tx);
    const outcome = terenaJusticeReviewOutcome({
      mode: order.judicialReview,
      seatedJustices: seated,
      votes: Object.values(current.votes).map((row) => ({
        justiceIdentity: row.justiceIdentity,
        vote: row.vote,
      })),
      ground: current.ground,
      kind: current.kind,
    });
    if (outcome.decision === "no_ruling") return { ok: false as const, error: outcome.reason };
    const decided: TerenaConstitutionalCase = {
      ...current,
      status: "decided",
      outcome,
      decision: outcome.decision,
      decidedTurn: input.turn,
      decidedDate: input.date,
    };
    if (
      outcome.invalidatesChallengedAct &&
      current.challengedType === "bill" &&
      current.challengedId
    ) {
      if (ObjectId.isValid(current.challengedId)) {
        const bill = await billsCollection(tx).findOne(
          { _id: new ObjectId(current.challengedId), countryId: "TER" },
          { projection: { status: 1 } }
        );
        const finalStatuses = new Set([
          "signed",
          "vetoed",
          "failed",
          "override_failed",
          "withdrawn",
        ]);
        const stopsBill = !!bill && !finalStatuses.has(bill.status);
        const invalidatesEnactedBill = bill?.status === "signed";
        await billsCollection(tx).updateOne(
          { _id: new ObjectId(current.challengedId), countryId: "TER" },
          {
            $set: {
              terenaConstitutionalRuling: {
                caseId: current.id,
                decision: outcome.decision,
                binding: outcome.binding,
                date: input.date,
                turn: input.turn,
                reason: outcome.reason,
                billStatusAtRuling: bill?.status ?? null,
                stoppedPendingBill: stopsBill,
                invalidatedEnactedBill: invalidatesEnactedBill,
              },
              ...(stopsBill ? { status: "failed", failedAt: now } : {}),
              updatedAt: now,
            },
          }
        );
      }
    }
    const history: TerenaJudicialHistoryEntry[] = [
      ...judicial.history,
      {
        id: new ObjectId().toHexString(),
        kind: "ruling",
        caseId: current.id,
        summary: `The Court decided ${current.title}: ${outcome.reason}`,
        turn: input.turn,
        date: input.date,
      },
    ];
    await writeJudicialState(
      tx,
      {
        ...judicial,
        cases: judicial.cases.map((row, i) => (i === index ? decided : row)),
        history,
      },
      now
    );
    await afterCommit(tx, async () => {
      try {
        const { createSystemNewsPost } = await import("@/lib/news");
        await createSystemNewsPost(`${current.title}. ${outcome.reason}`, "judicial", {
          db: unboundDb(tx),
          title: "Constitutional Court ruling",
        });
      } catch {
        /* A Chronicle outage must not undo a completed ruling. */
      }
    });
    return { ok: true as const, legalCase: decided, outcome };
  });
}

export async function getTerenaCourtReadModel(db: Db) {
  const [officials, judicial, parties] = await Promise.all([
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", officeType: "constitutional_court_justice" },
        {
          projection: {
            _id: 1,
            characterId: 1,
            nppId: 1,
            characterName: 1,
            party: 1,
            seatsHeld: 1,
            termEnds: 1,
            electedAt: 1,
            courtSeatIndex: 1,
            courtChief: 1,
            courtLegalPhilosophy: 1,
            terenaCourtAppointment: 1,
            vacatedAt: 1,
            vacancyReason: 1,
          },
        }
      )
      .toArray(),
    readJudicialState(db),
    politicalPartiesCollection(db)
      .find({ countryId: "TER" }, { projection: { sequentialId: 1, name: 1 } })
      .toArray(),
  ]);
  const partyNames = new Map(parties.map((row) => [String(row.sequentialId), row.name]));
  const partyName = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    return partyNames.get(raw) ?? (/^\d+$/.test(raw) ? "Independent" : raw);
  };
  const pendingNominations = judicial.nominations.filter(
    (row) => row.status === "pending_confirmation"
  );
  const nppIds = new Map<string, ObjectId>();
  const characterIds = new Map<string, ObjectId>();
  for (const row of officials) {
    if (row.nppId) nppIds.set(row.nppId.toHexString(), row.nppId);
    if (row.characterId) characterIds.set(row.characterId.toHexString(), row.characterId);
  }
  for (const row of pendingNominations) {
    const id = ObjectId.isValid(row.nomineeId) ? new ObjectId(row.nomineeId) : null;
    if (!id) continue;
    if (row.nomineeKind === "npp") nppIds.set(row.nomineeId, id);
    else characterIds.set(row.nomineeId, id);
  }
  const [nppAvatars, characterAvatars] = await Promise.all([
    nppIds.size > 0
      ? nppsCollection(db)
          .find({ _id: { $in: [...nppIds.values()] } }, { projection: { _id: 1, avatarUrl: 1 } })
          .toArray()
      : [],
    characterIds.size > 0
      ? charactersCollection(db)
          .find(
            { _id: { $in: [...characterIds.values()] } },
            { projection: { _id: 1, avatarUrl: 1 } }
          )
          .toArray()
      : [],
  ]);
  const nppAvatarById = new Map(
    nppAvatars.map((row) => [row._id.toHexString(), row.avatarUrl ?? null])
  );
  const characterAvatarById = new Map(
    characterAvatars.map((row) => [row._id.toHexString(), row.avatarUrl ?? null])
  );
  const seats = Array.from({ length: TERENA_COURT_SEATS }, (_, seatIndex) => {
    const row = officials.find((item) => item.courtSeatIndex === seatIndex);
    const occupied =
      !!row && (row.nppId != null || row.characterId != null) && (row.seatsHeld ?? 1) > 0;
    return {
      seatIndex,
      seatTitle: terenaCourtSeatTitle(seatIndex),
      chief: row?.courtChief === true || seatIndex === TERENA_COURT_CHIEF_SEAT,
      occupied,
      holderName: occupied ? (row.characterName ?? null) : null,
      holderAvatarUrl:
        occupied && row
          ? ((row.nppId ? nppAvatarById.get(row.nppId.toHexString()) : null) ??
            (row.characterId ? characterAvatarById.get(row.characterId.toHexString()) : null) ??
            null)
          : null,
      holderIdentity: occupied && row ? holderIdentity(row) : null,
      party: occupied ? partyName(row.party ?? null) : null,
      termEnds: isoDate(row?.termEnds),
      appointedDate: row?.terenaCourtAppointment?.appointedDate ?? isoDate(row?.electedAt) ?? null,
      legalPhilosophy: row?.courtLegalPhilosophy ?? null,
      vacancyReason: occupied ? null : (row?.vacancyReason ?? "vacant"),
    };
  });
  return {
    seats,
    vacancies: seats.filter((seat) => !seat.occupied).length,
    nominations: pendingNominations.map((row) => ({
      ...row,
      party: partyName(row.party) ?? "Independent",
      nomineeAvatarUrl:
        (row.nomineeKind === "npp"
          ? nppAvatarById.get(row.nomineeId)
          : characterAvatarById.get(row.nomineeId)) ?? null,
      closesDate: terenaCivilDateAtTurn(row.closesTurn, 2028),
    })),
    cases: judicial.cases,
    history: judicial.history,
  };
}

export async function processTerenaJudiciaryPhase(
  now: Date,
  currentTurn?: number,
  dbOverride?: Db
) {
  const { getDb } = await import("@/lib/mongodb");
  const db = dbOverride ?? (await getDb());
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    {
      projection: {
        currentTurn: 1,
        preset: 1,
        startingYear: 1,
        preIteration: 1,
        preIterationTurns: 1,
      },
    }
  );
  if (!state) return { inserted: 0, vacancies: 0, confirmationsResolved: 0, rulings: 0 };
  const turn = currentTurn ?? state.currentTurn ?? 1;
  const date = terenaCivilDateAtTurn(turn, state.startingYear ?? 2028, {
    preIterationActive: state.preIteration?.active,
    preIterationTurns: state.preIterationTurns,
  });
  const ensured = await ensureTerenaConstitutionalCourt(db, now);
  const vacancies = await processTerenaCourtVacancies(db, now, turn);

  // Resolve confirmations whose Assembly ballot window has closed.
  let confirmationsResolved = 0;
  let judicial = await readJudicialState(db);
  for (const nomination of judicial.nominations) {
    if (nomination.status !== "pending_confirmation" || turn < nomination.closesTurn) continue;
    const resolved = await resolveTerenaJusticeConfirmation(db, {
      nominationId: nomination.id,
      turn,
      date,
      now,
    });
    if (resolved.ok) confirmationsResolved += 1;
  }

  // Autonomous judicial activity: seated NPC Justices cast their votes from
  // the case record, and the Court rules once every seated Justice has voted.
  const seated = await electedOfficialsCollection(db)
    .find(
      {
        countryId: "TER",
        officeType: "constitutional_court_justice",
        seatsHeld: { $gt: 0 },
      },
      { projection: { nppId: 1, characterId: 1, seatsHeld: 1, terenaDutySuspension: 1 } }
    )
    .toArray();
  const seatedIdentities = seated
    .filter((row) => !hasSuspendedTerenaDuties(row))
    .map((row) => holderIdentity(row))
    .filter((value): value is string => value !== null);
  judicial = await readJudicialState(db);
  let rulings = 0;
  for (const legalCase of judicial.cases) {
    if (legalCase.status !== "open") continue;
    for (const justice of seated) {
      if (hasSuspendedTerenaDuties(justice)) continue;
      if (!justice.nppId) continue;
      const identity = holderIdentity(justice);
      if (!identity || legalCase.votes[identity]) continue;
      const vote: TerenaJusticeCaseVote =
        legalCase.kind === "impeachment" ||
        legalCase.ground === "manifest" ||
        legalCase.ground === "competence" ||
        legalCase.ground === "procedure"
          ? "strike"
          : "uphold";
      await castTerenaJusticeCaseVote(db, {
        caseId: legalCase.id,
        justiceIdentity: identity,
        vote,
        turn,
        now,
      });
    }
    judicial = await readJudicialState(db);
    const refreshed = judicial.cases.find((row) => row.id === legalCase.id);
    if (!refreshed || refreshed.status !== "open") continue;
    const voted = seatedIdentities.filter((identity) => refreshed.votes[identity]).length;
    if (voted < Math.min(TERENA_JUSTICE_MIN_QUORUM, seatedIdentities.length)) continue;
    if (voted < seatedIdentities.length) continue;
    const decided = await decideTerenaConstitutionalCase(db, {
      caseId: refreshed.id,
      turn,
      date,
      now,
    });
    if (decided.ok) rulings += 1;
  }
  return { ...ensured, ...vacancies, confirmationsResolved, rulings };
}
