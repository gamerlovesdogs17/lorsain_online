import type { Db } from "mongodb";
import { withSessionDb } from "@/lib/db/sessionDb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import geography from "./data/terena_geography.json";
import { assertTerenaConstitutionalTarget } from "./constitutionalTarget";
import {
  buildTerenaProvincialAssemblies,
  terenaProvincialAssemblyOutcome,
  terenaProvincialOfficerAssignments,
  type TerenaProvincialAssembly,
  type TerenaProvincialDelegateBallot,
} from "./rules/provincialAssemblies";
import {
  emptyTerenaConstitutionalState,
  terenaApplyProvincialAssemblyOutcome,
} from "./rules/constitutionalAmendments";

async function buildAssembliesFromDb(db: Db): Promise<TerenaProvincialAssembly[]> {
  const [organizations, npps] = await Promise.all([
    statePartyOrgCollection(db)
      .find({ countryId: "TER" }, { projection: { stateId: 1, partyId: 1, organizationUnits: 1 } })
      .toArray(),
    nppsCollection(db)
      .find({ countryId: "TER", retiredAt: null }, { projection: { party: 1, homeState: 1 } })
      .toArray(),
  ]);
  return buildTerenaProvincialAssemblies({
    provinceIds: geography.provinces.map((row) => row.id),
    organizations: organizations.map((row) => ({
      _id: row._id,
      stateId: row.stateId,
      partyId: row.partyId,
      organizationUnits: row.organizationUnits ?? 0,
    })),
    npps: npps.map((row) => ({
      id: row._id.toHexString(),
      party: row.party,
      homeState: row.homeState,
    })),
  });
}

export async function readTerenaProvincialAssemblies(db: Db): Promise<TerenaProvincialAssembly[]> {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaProvincialAssemblies: 1 } }
  );
  if (row?.terenaProvincialAssemblies?.length) return row.terenaProvincialAssemblies;
  return buildAssembliesFromDb(db);
}

async function ensureAssemblies(tx: Db, now: Date) {
  const row = await countryGameStatesCollection(tx).findOne(
    { _id: "TER" },
    { projection: { terenaProvincialAssemblies: 1 } }
  );
  if (row?.terenaProvincialAssemblies?.length) return row.terenaProvincialAssemblies;
  const assemblies = await buildAssembliesFromDb(tx);
  const saved = await countryGameStatesCollection(tx).updateOne(
    { _id: "TER", terenaProvincialAssemblies: { $exists: false } },
    { $set: { terenaProvincialAssemblies: assemblies, updatedAt: now } }
  );
  if (saved.matchedCount === 1) return assemblies;
  const reread = await countryGameStatesCollection(tx).findOne(
    { _id: "TER" },
    { projection: { terenaProvincialAssemblies: 1 } }
  );
  if (!reread?.terenaProvincialAssemblies?.length)
    throw new Error("Terena provincial assemblies changed concurrently");
  return reread.terenaProvincialAssemblies;
}

/** Replace vacant provincial party offices from actual resident party members. */
export async function ensureTerenaProvincialPartyOfficers(db: Db, now = new Date()) {
  assertTerenaConstitutionalTarget(db);
  const [organizations, npps] = await Promise.all([
    statePartyOrgCollection(db)
      .find(
        { countryId: "TER" },
        { projection: { stateId: 1, partyId: 1, chairId: 1, viceChairId: 1 } }
      )
      .toArray(),
    nppsCollection(db)
      .find({ countryId: "TER", retiredAt: null }, { projection: { party: 1, homeState: 1 } })
      .toArray(),
  ]);
  const assignments = terenaProvincialOfficerAssignments({
    organizations: organizations.map((row) => ({
      _id: row._id,
      stateId: row.stateId,
      partyId: row.partyId,
      chairId: row.chairId?.toHexString() ?? null,
      viceChairId: row.viceChairId?.toHexString() ?? null,
    })),
    npps: npps.map((row) => ({
      id: row._id.toHexString(),
      party: row.party,
      homeState: row.homeState,
    })),
  });
  // Resolve the original ObjectIds from the loaded rows when assigning.
  const ids = new Map(npps.map((row) => [row._id.toHexString(), row._id] as const));
  for (const assignment of assignments) {
    const set: Record<string, unknown> = { updatedAt: now };
    if (assignment.chairId) set.chairId = ids.get(assignment.chairId);
    if (assignment.viceChairId) set.viceChairId = ids.get(assignment.viceChairId);
    await statePartyOrgCollection(db).updateOne(
      {
        _id: assignment.organizationId,
        countryId: "TER",
        ...(assignment.chairId ? { chairId: null } : {}),
        ...(assignment.viceChairId && !assignment.chairId ? { viceChairId: null } : {}),
      },
      { $set: set }
    );
  }
  return { assigned: assignments.length };
}

/**
 * Native provincial ratification: each seated NPC delegate votes with the
 * majority of their party's actual Assembly ballots on the proposal. No
 * administrative actor chooses the outcome.
 */
export async function resolveTerenaProvincialRatification(
  db: Db,
  input: { proposalId: string; turn: number; date: string; now?: Date }
) {
  assertTerenaConstitutionalTarget(db);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    return { ok: false as const, error: "Invalid civil date" };
  return withSessionDb(db, async (tx) => {
    const row = await countryGameStatesCollection(tx).findOne(
      { _id: "TER" },
      { projection: { terenaConstitutional: 1 } }
    );
    let state = row?.terenaConstitutional ?? emptyTerenaConstitutionalState();
    const proposal = state.proposals.find((item) => item.id === input.proposalId);
    if (!proposal) return { ok: false as const, error: "Proposal not found" };
    if (proposal.status !== "pending_provincial")
      return { ok: false as const, error: "Proposal is not awaiting provincial ratification" };
    const assemblies = await ensureAssemblies(tx, input.now ?? new Date());
    const officials = await electedOfficialsCollection(tx)
      .find(
        { countryId: "TER", officeType: "terAssembly", seatsHeld: { $gt: 0 } },
        { projection: { party: 1, nppId: 1, characterId: 1 } }
      )
      .toArray();
    const partyByVoter = new Map<string, string>();
    for (const office of officials) {
      if (typeof office.party !== "string" || !office.party) continue;
      if (office.nppId) partyByVoter.set(`npp:${office.nppId}`, office.party);
      if (office.characterId) partyByVoter.set(`character:${office.characterId}`, office.party);
    }
    const partyAssemblyVotes = new Map<string, { forSeats: number; againstSeats: number }>();
    for (const [voterKey, ballot] of Object.entries(proposal.assemblyBallots)) {
      const party = partyByVoter.get(voterKey);
      if (!party) continue;
      const total = partyAssemblyVotes.get(party) ?? { forSeats: 0, againstSeats: 0 };
      if (ballot.vote === "for") total.forSeats += ballot.seats;
      else if (ballot.vote === "against") total.againstSeats += ballot.seats;
      partyAssemblyVotes.set(party, total);
    }
    const outcomes: {
      provinceId: string;
      approved: boolean;
      quorumMet: boolean;
      yesWeight: number;
      noWeight: number;
    }[] = [];
    let ratified = false;
    for (const assembly of assemblies) {
      const ballots: TerenaProvincialDelegateBallot[] = assembly.delegates
        .filter((delegate) => delegate.identity !== null && delegate.nppId !== null)
        .map((delegate) => {
          const partyVotes = partyAssemblyVotes.get(delegate.partyId);
          const vote: TerenaProvincialDelegateBallot["vote"] =
            !partyVotes || (partyVotes.forSeats === 0 && partyVotes.againstSeats === 0)
              ? "abstain"
              : partyVotes.forSeats > partyVotes.againstSeats
                ? "for"
                : partyVotes.againstSeats > partyVotes.forSeats
                  ? "against"
                  : "abstain";
          return {
            provinceId: assembly.provinceId,
            organizationId: delegate.organizationId,
            identity: delegate.identity!,
            partyId: delegate.partyId,
            weight: delegate.weight,
            vote,
            castTurn: input.turn,
          };
        });
      const tally = terenaProvincialAssemblyOutcome(assembly, ballots, assembly.provinceId);
      outcomes.push({
        provinceId: assembly.provinceId,
        approved: tally.approved,
        quorumMet: tally.quorumMet,
        yesWeight: tally.yesWeight,
        noWeight: tally.noWeight,
      });
      const applied = terenaApplyProvincialAssemblyOutcome(state, {
        proposalId: input.proposalId,
        provinceId: assembly.provinceId,
        approve: tally.approved,
        ballots,
        turn: input.turn,
        date: input.date,
      });
      if (!applied.ok) return applied;
      state = applied.state;
      ratified = applied.ratified;
      if (applied.ratified || applied.proposal.status !== "pending_provincial") break;
    }
    await countryGameStatesCollection(tx).updateOne(
      { _id: "TER" },
      {
        $set: {
          terenaConstitutional: state,
          terenaProvincialAssemblies: assemblies,
          updatedAt: input.now ?? new Date(),
        },
      }
    );
    return {
      ok: true as const,
      ratified,
      proposal: state.proposals.find((item) => item.id === input.proposalId)!,
      assemblies: assemblies.map((assembly) => ({
        provinceId: assembly.provinceId,
        seats: assembly.seats,
        quorum: assembly.quorum,
      })),
      outcomes,
      state,
    };
  });
}
