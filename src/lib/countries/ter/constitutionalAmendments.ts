import { ObjectId, type Db } from "mongodb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { withSessionDb } from "@/lib/db/sessionDb";
import { assertTerenaConstitutionalTarget } from "./constitutionalTarget";
import { hasSuspendedTerenaDuties } from "./actingDuties";
import { readTerenaProvincialAssemblies } from "./provincialAssemblies";
import {
  emptyTerenaConstitutionalState,
  terenaAmendmentCatalogue,
  terenaApplyAssemblyAmendmentBallot,
  terenaApplyProvincialRatification,
  terenaAssemblyBallotTally,
  terenaCastAssemblyAmendmentBallot,
  terenaConstitutionalOrder,
  terenaProposeConstitutionalAmendment,
  type TerenaConstitutionalState,
} from "./rules/constitutionalAmendments";
import { terenaConstitutionalRules } from "./rules/constitutionalLaw";

async function readState(db: Db) {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaConstitutional: 1 } }
  );
  if (!row) throw new Error("Terena country state is missing");
  return row.terenaConstitutional ?? emptyTerenaConstitutionalState();
}

async function writeState(db: Db, state: TerenaConstitutionalState, now: Date) {
  const result = await countryGameStatesCollection(db).updateOne(
    { _id: "TER" },
    { $set: { terenaConstitutional: state, updatedAt: now } }
  );
  if (result.matchedCount !== 1) throw new Error("Terena country state is missing");
}

async function seatedAssemblySeats(db: Db) {
  const rows = await electedOfficialsCollection(db)
    .find(
      { countryId: "TER", officeType: "terAssembly", seatsHeld: { $gt: 0 } },
      {
        projection: {
          characterId: 1,
          nppId: 1,
          seatsHeld: 1,
          terenaDutySuspension: 1,
        },
      }
    )
    .toArray();
  const seats = new Map<string, number>();
  for (const row of rows) {
    if (hasSuspendedTerenaDuties(row)) continue;
    const key = row.nppId
      ? `npp:${row.nppId}`
      : row.characterId
        ? `character:${row.characterId}`
        : null;
    if (!key) continue;
    const count = row.seatsHeld ?? 0;
    if (!Number.isSafeInteger(count) || count < 1) continue;
    seats.set(key, (seats.get(key) ?? 0) + count);
  }
  return seats;
}

export async function getTerenaConstitutionalReadModel(db: Db) {
  const state = await readState(db);
  const order = terenaConstitutionalOrder(state);
  return {
    state,
    order,
    rules: terenaConstitutionalRules(order),
    subjects: terenaAmendmentCatalogue(),
    provincialAssemblies: await readTerenaProvincialAssemblies(db),
  };
}

/** Lightweight operative-order read for election, legislative and judicial hosts. */
export async function readTerenaConstitutionalOrder(db: Db) {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaConstitutional: 1 } }
  );
  return terenaConstitutionalOrder(row?.terenaConstitutional ?? emptyTerenaConstitutionalState());
}

export async function proposeTerenaConstitutionalAmendment(
  db: Db,
  input: {
    proposalId?: string;
    sponsorKey: string;
    subjectId: string;
    alternativeId: string;
    turn: number;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isSafeInteger(input.turn) || input.turn < 1) {
    return { ok: false as const, error: "Invalid turn" };
  }
  const proposalId = input.proposalId ?? new ObjectId().toHexString();
  if (!/^[a-z0-9-]{6,64}$/i.test(proposalId)) {
    return { ok: false as const, error: "Invalid proposal id" };
  }
  const now = input.now ?? new Date();
  return withSessionDb(db, async (tx) => {
    const seats = await seatedAssemblySeats(tx);
    if (!seats.has(input.sponsorKey)) {
      return { ok: false as const, error: "Only sitting Assembly members may propose amendments" };
    }
    const state = await readState(tx);
    const result = terenaProposeConstitutionalAmendment(state, {
      proposalId,
      sponsorKey: input.sponsorKey,
      subjectId: input.subjectId,
      alternativeId: input.alternativeId,
      turn: input.turn,
    });
    if (!result.ok) return result;
    await writeState(tx, result.state, now);
    return { ok: true as const, proposal: result.proposal, state: result.state };
  });
}

export async function castTerenaConstitutionalAssemblyVote(
  db: Db,
  input: {
    proposalId: string;
    voterKey: string;
    vote: "for" | "against" | "abstain";
    turn: number;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isSafeInteger(input.turn) || input.turn < 1) {
    return { ok: false as const, error: "Invalid turn" };
  }
  return withSessionDb(db, async (tx) => {
    const seats = await seatedAssemblySeats(tx);
    const seatCount = seats.get(input.voterKey);
    if (!seatCount) {
      return { ok: false as const, error: "Only sitting Assembly members may vote" };
    }
    const state = await readState(tx);
    const result = terenaCastAssemblyAmendmentBallot(state, {
      proposalId: input.proposalId,
      voterKey: input.voterKey,
      vote: input.vote,
      seats: seatCount,
      turn: input.turn,
    });
    if (!result.ok) return result;
    await writeState(tx, result.state, input.now ?? new Date());
    return { ok: true as const, proposal: result.proposal, state: result.state };
  });
}

export async function resolveTerenaConstitutionalAssemblyBallot(
  db: Db,
  input: { proposalId: string; turn: number; date: string; now?: Date }
) {
  assertTerenaConstitutionalTarget(db);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false as const, error: "Invalid civil date" };
  }
  return withSessionDb(db, async (tx) => {
    const state = await readState(tx);
    const current = state.proposals.find((row) => row.id === input.proposalId);
    if (!current) return { ok: false as const, error: "Proposal not found" };
    if (current.status !== "assembly_voting") {
      return { ok: false as const, error: "Proposal is not awaiting an Assembly ballot" };
    }
    if (input.turn < current.assemblyClosesTurn) {
      return { ok: false as const, error: "Assembly ballot window is still open" };
    }
    const tally = terenaAssemblyBallotTally(current);
    const result = terenaApplyAssemblyAmendmentBallot(state, {
      proposalId: current.id,
      forSeats: tally.forSeats,
      againstSeats: tally.againstSeats,
      turn: input.turn,
      date: input.date,
    });
    if (!result.ok) return result;
    await writeState(tx, result.state, input.now ?? new Date());
    return { ok: true as const, proposal: result.proposal, state: result.state };
  });
}

/** Provincial ratification is approved by an explicit administrative actor until provincial assemblies exist. */
export async function castTerenaProvincialRatification(
  db: Db,
  input: {
    proposalId: string;
    provinceId: string;
    approve: boolean;
    turn: number;
    date: string;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false as const, error: "Invalid civil date" };
  }
  return withSessionDb(db, async (tx) => {
    const state = await readState(tx);
    const result = terenaApplyProvincialRatification(state, {
      proposalId: input.proposalId,
      provinceId: input.provinceId,
      approve: input.approve,
      turn: input.turn,
      date: input.date,
    });
    if (!result.ok) return result;
    await writeState(tx, result.state, input.now ?? new Date());
    return {
      ok: true as const,
      ratified: result.ratified,
      proposal: result.proposal,
      state: result.state,
    };
  });
}
