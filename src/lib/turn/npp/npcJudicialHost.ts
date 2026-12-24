/**
 * Bounded NPC judicial agency. A seated NPC President nominates eligible
 * nonpartisan candidates to vacant Constitutional Court seats through the
 * native nomination command, and NPC Assembly members cast their weighted
 * confirmation ballots in one batched state write.
 */
import { ObjectId, type Db, type Document } from "mongodb";
import { cabinetMembersCollection } from "@/lib/db/repositories/cabinetMembers";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import {
  castTerenaJusticeConfirmationBallotsBatch,
  ensureTerenaConstitutionalCourt,
  nominateTerenaJustice,
  processTerenaCourtVacancies,
  readTerenaJudicialState,
  type TerenaJusticeNomination,
} from "@/lib/countries/ter/judicial";
import { TERENA_COURT_SEATS, terenaJusticeNomineeGaps } from "@/lib/countries/ter/rules/judiciary";
import { terenaCivilDateAtTurn } from "@/lib/countries/ter/rules/presidentialElection";
import { loadTerenaAssemblyRoster } from "@/lib/countries/ter/executive/censure/shared";
import { loadNppStances } from "@/lib/countries/ter/executive/shared";
import { finite } from "./npcHostUtils";
import {
  npcJusticeConfirmationChoice,
  npcJusticeNomineeQuality,
  rankNpcJusticeNominees,
  type NpcJusticeNomineeCandidate,
  type NpcJusticeStance,
} from "./npcJudicialRules";

export interface NpcJudicialAgencyInput {
  now: Date;
  currentTurn: number;
  maxNominations?: number;
}

export interface NpcJudicialAgencyResult {
  vacanciesProcessed: number;
  nominationsCreated: number;
  ballotsCast: number;
  pendingNominations: number;
  skipped: number;
}

interface PresidentRow {
  nppId?: ObjectId | null;
  characterId?: ObjectId | null;
  isNPP?: boolean;
  party?: string | null;
  seatsHeld?: number;
}

function zeroResult(): NpcJudicialAgencyResult {
  return {
    vacanciesProcessed: 0,
    nominationsCreated: 0,
    ballotsCast: 0,
    pendingNominations: 0,
    skipped: 0,
  };
}

function policyStance(row: Document | null | undefined): NpcJusticeStance | null {
  const policies = (row?.policies ?? {}) as { economic?: unknown; social?: unknown };
  if (
    typeof policies.economic !== "number" ||
    !Number.isFinite(policies.economic) ||
    typeof policies.social !== "number" ||
    !Number.isFinite(policies.social)
  ) {
    return null;
  }
  return { economic: policies.economic, social: policies.social };
}

function candidateFromNpp(row: Document): NpcJusticeNomineeCandidate {
  const office = row.currentOffice as { type?: unknown } | null | undefined;
  return {
    id: (row._id as ObjectId).toHexString(),
    name: typeof row.name === "string" ? row.name : "Citizen",
    party: typeof row.party === "string" ? row.party : "independent",
    currentOfficeType: typeof office?.type === "string" ? office.type : null,
    background: typeof row.terenaBackground === "string" ? row.terenaBackground : null,
    favorability: finite(row.favorability, 50),
    politicalInfluence: finite(row.politicalInfluence, 10),
  };
}

async function castNpcConfirmationBallots(
  db: Db,
  pending: readonly TerenaJusticeNomination[],
  presidentParty: string | null,
  input: NpcJudicialAgencyInput,
  result: NpcJudicialAgencyResult
) {
  if (pending.length === 0) return;
  const roster = await loadTerenaAssemblyRoster(db);
  const nppVoters = roster.entries.filter(
    (entry) => entry.kind === "npp" && entry.seats > 0 && entry.eligibleSeats === entry.seats
  );
  if (nppVoters.length === 0) return;

  const [stanceRows, nomineeNpps, nomineeCharacters] = await Promise.all([
    loadNppStances(
      db,
      nppVoters.map((entry) => entry.id)
    ),
    (() => {
      const ids = pending
        .filter((row) => row.nomineeKind === "npp" && ObjectId.isValid(row.nomineeId))
        .map((row) => new ObjectId(row.nomineeId));
      return ids.length > 0
        ? nppsCollection<Document>(db)
            .find(
              { _id: { $in: ids }, countryId: "TER" },
              {
                projection: {
                  name: 1,
                  party: 1,
                  policies: 1,
                  terenaBackground: 1,
                  favorability: 1,
                  politicalInfluence: 1,
                },
              }
            )
            .toArray()
        : Promise.resolve([] as Document[]);
    })(),
    (() => {
      const ids = pending
        .filter((row) => row.nomineeKind === "player" && ObjectId.isValid(row.nomineeId))
        .map((row) => new ObjectId(row.nomineeId));
      return ids.length > 0
        ? charactersCollection<Document>(db)
            .find(
              { _id: { $in: ids }, countryId: "TER" },
              { projection: { name: 1, party: 1, policies: 1 } }
            )
            .toArray()
        : Promise.resolve([] as Document[]);
    })(),
  ]);

  const nomineeByIdentity = new Map<string, { stance: NpcJusticeStance | null; quality: number }>();
  for (const row of nomineeNpps) {
    const id = (row._id as ObjectId).toHexString();
    nomineeByIdentity.set(`npp:${id}`, {
      stance: policyStance(row),
      quality: npcJusticeNomineeQuality(candidateFromNpp(row)),
    });
  }
  for (const row of nomineeCharacters) {
    const id = (row._id as ObjectId).toHexString();
    nomineeByIdentity.set(`player:${id}`, {
      stance: policyStance(row),
      quality: 55,
    });
  }

  for (const nomination of pending) {
    const existing = new Set(Object.keys(nomination.ballots ?? {}));
    const nominee = nomineeByIdentity.get(nomination.nomineeIdentity) ?? {
      stance: null,
      quality: 55,
    };
    const ballots = nppVoters
      .filter((entry) => !existing.has(entry.identity))
      .map((entry) => {
        const stanceRow = stanceRows.get(entry.id.toHexString());
        return {
          voterKey: entry.identity,
          vote: npcJusticeConfirmationChoice({
            voterParty: entry.party,
            presidentParty,
            voterStance: stanceRow?.stance ?? null,
            nomineeStance: nominee.stance,
            nomineeQuality: nominee.quality,
          }),
        };
      });
    if (ballots.length === 0) continue;
    const cast = await castTerenaJusticeConfirmationBallotsBatch(db, {
      nominationId: nomination.id,
      ballots,
      turn: input.currentTurn,
      now: input.now,
    });
    if (cast.ok) {
      result.ballotsCast += cast.added;
      result.skipped += cast.skipped;
    } else {
      result.skipped += ballots.length;
    }
  }
}

export async function processNpcJudicialAgency(
  db: Db,
  input: NpcJudicialAgencyInput
): Promise<NpcJudicialAgencyResult> {
  const result = zeroResult();
  if (!Number.isFinite(input.now.getTime()) || !Number.isSafeInteger(input.currentTurn)) {
    return result;
  }
  if (input.currentTurn < 1) return result;
  const gameState = await gameStateCollection(db).findOne(
    { _id: "current" },
    {
      projection: {
        startingYear: 1,
        preIteration: 1,
        preIterationTurns: 1,
      },
    }
  );
  if (!gameState) return result;
  const civilDate = terenaCivilDateAtTurn(input.currentTurn, gameState.startingYear ?? 2028, {
    preIterationActive: gameState.preIteration?.active,
    preIterationTurns: gameState.preIterationTurns ?? 0,
  });

  await ensureTerenaConstitutionalCourt(db, input.now);
  const vacancyResult = await processTerenaCourtVacancies(db, input.now, input.currentTurn);
  result.vacanciesProcessed = vacancyResult.vacancies;

  const presidentRow = await electedOfficialsCollection<Document>(db).findOne(
    {
      countryId: "TER",
      officeType: "president",
      seatsHeld: { $gt: 0 },
    },
    {
      projection: {
        _id: 1,
        nppId: 1,
        characterId: 1,
        isNPP: 1,
        party: 1,
      },
    }
  );
  const president = presidentRow as PresidentRow | null;
  let presidentParty = typeof president?.party === "string" ? president.party : null;
  if (!presidentParty && president?.nppId) {
    const presidentNpp = await nppsCollection<Document>(db).findOne(
      { _id: president.nppId, countryId: "TER" },
      { projection: { party: 1 } }
    );
    presidentParty = typeof presidentNpp?.party === "string" ? presidentNpp.party : null;
  }

  const judicialBefore = await readTerenaJudicialState(db);
  const pendingBefore = judicialBefore.nominations.filter(
    (row) => row.status === "pending_confirmation"
  );
  const maxNominations = Math.max(1, Math.min(Math.floor(finite(input.maxNominations, 1)), 3));

  if (president?.isNPP === true && president.nppId) {
    const courtRows = await electedOfficialsCollection<Document>(db)
      .find(
        { countryId: "TER", officeType: "constitutional_court_justice" },
        {
          projection: {
            courtSeatIndex: 1,
            nppId: 1,
            characterId: 1,
            seatsHeld: 1,
          },
        }
      )
      .toArray();
    const occupiedSeats = new Set<number>();
    for (const row of courtRows) {
      if (typeof row.courtSeatIndex !== "number") continue;
      const occupied = (row.nppId != null || row.characterId != null) && (row.seatsHeld ?? 1) > 0;
      if (occupied) occupiedSeats.add(row.courtSeatIndex);
    }
    const pendingSeats = new Set(pendingBefore.map((row) => row.seatIndex));
    const openSeats = Array.from({ length: TERENA_COURT_SEATS }, (_, seat) => seat).filter(
      (seat) => !occupiedSeats.has(seat) && !pendingSeats.has(seat)
    );
    if (openSeats.length > 0) {
      const candidateDocs = await nppsCollection<Document>(db)
        .find(
          {
            countryId: "TER",
            retiredAt: null,
            $or: [
              { party: { $in: ["independent", "nonpartisan"] } },
              { party: null },
              { party: { $exists: false } },
            ],
          },
          {
            projection: {
              _id: 1,
              name: 1,
              party: 1,
              currentOffice: 1,
              terenaBackground: 1,
              favorability: 1,
              politicalInfluence: 1,
            },
          }
        )
        .limit(500)
        .toArray();
      const pendingNominees = new Set(
        pendingBefore.map((row) => `${row.nomineeKind}:${row.nomineeId}`)
      );
      const candidateIds = candidateDocs.map((row) => row._id as ObjectId);
      const [officeRows, cabinetRows] = candidateIds.length
        ? await Promise.all([
            electedOfficialsCollection<Document>(db)
              .find(
                { countryId: "TER", nppId: { $in: candidateIds } },
                { projection: { nppId: 1, officeType: 1, seatsHeld: 1 } }
              )
              .toArray(),
            cabinetMembersCollection<Document>(db)
              .find(
                { countryId: "TER", nppId: { $in: candidateIds } },
                { projection: { nppId: 1, positionId: 1 } }
              )
              .toArray(),
          ])
        : [[], []];
      const activeOfficesByNpp = new Map<string, string[]>();
      for (const row of officeRows) {
        const id = row.nppId ? (row.nppId as ObjectId).toHexString() : null;
        if (!id || typeof row.officeType !== "string") continue;
        const seats = typeof row.seatsHeld === "number" ? row.seatsHeld : 1;
        if (row.officeType !== "speaker" && seats <= 0) continue;
        const offices = activeOfficesByNpp.get(id) ?? [];
        offices.push(row.officeType);
        activeOfficesByNpp.set(id, offices);
      }
      const cabinetPositionsByNpp = new Map<string, string[]>();
      for (const row of cabinetRows) {
        const id = row.nppId ? (row.nppId as ObjectId).toHexString() : null;
        if (!id || typeof row.positionId !== "string") continue;
        const positions = cabinetPositionsByNpp.get(id) ?? [];
        positions.push(row.positionId);
        cabinetPositionsByNpp.set(id, positions);
      }
      const ranked = rankNpcJusticeNominees(
        candidateDocs
          .filter((row) => !(row._id as ObjectId).equals(president.nppId!))
          .filter((row) => {
            const id = (row._id as ObjectId).toHexString();
            return terenaJusticeNomineeGaps({
              party: typeof row.party === "string" ? row.party : null,
              activeOffices: activeOfficesByNpp.get(id) ?? [],
              cabinetPositionIds: cabinetPositionsByNpp.get(id) ?? [],
            }).eligible;
          })
          .map(candidateFromNpp)
          .filter((candidate) => !pendingNominees.has(`npp:${candidate.id}`))
      );
      const rejectedSeats = new Map<string, Set<number>>();
      for (const row of judicialBefore.nominations) {
        if (row.status !== "rejected") continue;
        const key = `${row.nomineeKind}:${row.nomineeId}`;
        const seats = rejectedSeats.get(key) ?? new Set<number>();
        seats.add(row.seatIndex);
        rejectedSeats.set(key, seats);
      }
      const used = new Set<string>();
      let attempts = 0;
      for (const seat of openSeats) {
        if (result.nominationsCreated >= maxNominations || attempts >= 6) break;
        for (const candidate of ranked) {
          if (attempts >= 6) break;
          if (used.has(candidate.id)) continue;
          if (rejectedSeats.get(`npp:${candidate.id}`)?.has(seat)) continue;
          used.add(candidate.id);
          attempts++;
          const nominated = await nominateTerenaJustice(db, {
            seatIndex: seat,
            nominee: { kind: "npp", id: new ObjectId(candidate.id) },
            turn: input.currentTurn,
            date: civilDate,
            now: input.now,
          });
          if (nominated.ok) {
            result.nominationsCreated += 1;
            break;
          }
          result.skipped += 1;
        }
      }
    }
  }

  const judicial = await readTerenaJudicialState(db);
  const pending = judicial.nominations.filter(
    (row) => row.status === "pending_confirmation" && input.currentTurn <= row.closesTurn
  );
  result.pendingNominations = pending.length;
  await castNpcConfirmationBallots(db, pending, presidentParty, input, result);
  return result;
}
