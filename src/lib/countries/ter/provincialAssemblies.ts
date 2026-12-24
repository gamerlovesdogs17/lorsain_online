import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import type { StatePartyOrg } from "@/lib/db/types/statePartyOrg";
import { afterCommit, unboundDb, withSessionDb } from "@/lib/db/sessionDb";
import { countryGameStatesCollection } from "@/lib/db/repositories/countryGameStates";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { statePartyOrgCollection } from "@/lib/db/repositories/statePartyOrg";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import geography from "./data/terena_geography.json";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { terenaCivilDateAtTurn } from "./rules/presidentialElection";
import { assertTerenaConstitutionalTarget } from "./constitutionalTarget";
import {
  buildTerenaProvincialAssemblies,
  terenaProvincialAssemblyOutcome,
  terenaProvincialMotionAdmissible,
  terenaProvincialMotionOutcome,
  terenaProvincialOfficerAssignments,
  terenaProvincialPresidingOfficer,
  type TerenaProvincialAssembly,
  type TerenaProvincialDelegate,
  type TerenaProvincialDelegateBallot,
  type TerenaProvincialMotion,
  type TerenaProvincialMotionKind,
  type TerenaProvincialPriorityRecord,
} from "./rules/provincialAssemblies";
import {
  emptyTerenaConstitutionalState,
  terenaApplyProvincialAssemblyOutcome,
  terenaConstitutionalOrder,
} from "./rules/constitutionalAmendments";

async function buildAssembliesFromDb(db: Db): Promise<TerenaProvincialAssembly[]> {
  const [organizations, npps, players] = await Promise.all([
    statePartyOrgCollection(db)
      .find({ countryId: "TER" }, { projection: { stateId: 1, partyId: 1, organizationUnits: 1 } })
      .toArray(),
    nppsCollection(db)
      .find({ countryId: "TER", retiredAt: null }, { projection: { party: 1, homeState: 1 } })
      .toArray(),
    charactersCollection(db)
      .find({ countryId: "TER" }, { projection: { party: 1, homeState: 1 } })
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
    players: players.map((row) => ({
      id: row._id.toHexString(),
      party: row.party,
      homeState: row.homeState,
    })),
  });
}

function withProvincialLeadership(
  assemblies: TerenaProvincialAssembly[]
): TerenaProvincialAssembly[] {
  return assemblies.map((assembly) => ({
    ...assembly,
    presidingOfficer: terenaProvincialPresidingOfficer(assembly) ?? undefined,
  }));
}

export async function readTerenaProvincialAssemblies(db: Db): Promise<TerenaProvincialAssembly[]> {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    { projection: { terenaProvincialAssemblies: 1 } }
  );
  if (row?.terenaProvincialAssemblies?.length) return row.terenaProvincialAssemblies;
  return buildAssembliesFromDb(db);
}

export async function readTerenaProvincialInstitutions(db: Db): Promise<{
  assemblies: TerenaProvincialAssembly[];
  motions: TerenaProvincialMotion[];
  priorities: Record<string, TerenaProvincialPriorityRecord>;
}> {
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    {
      projection: {
        terenaProvincialAssemblies: 1,
        terenaProvincialMotions: 1,
        terenaProvincialPriorities: 1,
      },
    }
  );
  const assemblies = row?.terenaProvincialAssemblies?.length
    ? row.terenaProvincialAssemblies
    : await buildAssembliesFromDb(db);
  return {
    assemblies: withProvincialLeadership(assemblies),
    motions: row?.terenaProvincialMotions ?? [],
    priorities: row?.terenaProvincialPriorities ?? {},
  };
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
  // Resolve the original ObjectIds and write every vacant office in one batch.
  const ids = new Map(npps.map((row) => [row._id.toHexString(), row._id] as const));
  const ops: AnyBulkWriteOperation<StatePartyOrg>[] = [];
  for (const assignment of assignments) {
    const set: Record<string, unknown> = { updatedAt: now };
    if (assignment.chairId) set.chairId = ids.get(assignment.chairId);
    if (assignment.viceChairId) set.viceChairId = ids.get(assignment.viceChairId);
    ops.push({
      updateOne: {
        filter: {
          _id: assignment.organizationId,
          countryId: "TER",
          ...(assignment.chairId ? { chairId: null } : {}),
          ...(assignment.viceChairId && !assignment.chairId ? { viceChairId: null } : {}),
        } as never,
        update: { $set: set } as never,
      },
    });
  }
  if (ops.length > 0) await statePartyOrgCollection(db).bulkWrite(ops as never[]);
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
        .filter((delegate) => delegate.identity !== null)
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

/**
 * Open a provincial motion. Only a seated provincial delegate may sponsor it;
 * a motion can voice priorities, petitions, intergovernmental requests,
 * constitutional memorials or choose the assembly's presiding delegate.
 */
export async function openTerenaProvincialMotion(
  db: Db,
  input: {
    motionId?: string;
    provinceId: string;
    title: string;
    subject: string;
    kind: TerenaProvincialMotionKind;
    sponsorIdentity: string;
    candidateIdentity?: string;
    closesTurn?: number;
    turn: number;
    date: string;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!/^[a-z0-9-]{6,64}$/i.test(input.motionId ?? "motion") && input.motionId)
    return { ok: false as const, error: "Invalid motion id" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    return { ok: false as const, error: "Invalid civil date" };
  if (!Number.isSafeInteger(input.turn) || input.turn < 1)
    return { ok: false as const, error: "Invalid turn" };
  const motionKinds: readonly TerenaProvincialMotionKind[] = [
    "priority",
    "petition",
    "intergovernmental_request",
    "constitutional_memorial",
    "leadership",
  ];
  if (!motionKinds.includes(input.kind))
    return { ok: false as const, error: "Unsupported provincial motion type" };
  const motionId = input.motionId ?? new ObjectId().toHexString();
  if (!/^[a-z0-9-]{6,64}$/i.test(motionId))
    return { ok: false as const, error: "Invalid motion id" };
  return withSessionDb(db, async (tx) => {
    const row = await countryGameStatesCollection(tx).findOne(
      { _id: "TER" },
      {
        projection: {
          terenaConstitutional: 1,
          terenaProvincialAssemblies: 1,
          terenaProvincialMotions: 1,
          terenaProvincialPriorities: 1,
        },
      }
    );
    const order = terenaConstitutionalOrder(
      row?.terenaConstitutional ?? emptyTerenaConstitutionalState()
    );
    const assemblies = row?.terenaProvincialAssemblies?.length
      ? row.terenaProvincialAssemblies
      : await ensureAssemblies(tx, input.now ?? new Date());
    const assembly = assemblies.find((item) => item.provinceId === input.provinceId);
    if (!assembly) return { ok: false as const, error: "Unknown province" };
    const admissible = terenaProvincialMotionAdmissible({
      assembly,
      kind: input.kind,
      sponsorIdentity: input.sponsorIdentity,
      candidateIdentity: input.candidateIdentity,
      provincialCompetence: order.provincialCompetence,
    });
    if (!admissible.admissible)
      return { ok: false as const, error: admissible.reason ?? "Motion is not admissible" };
    const motions = row?.terenaProvincialMotions ?? [];
    if (motions.some((item) => item.id === motionId))
      return { ok: false as const, error: "Use a fresh motion id" };
    if (
      motions.some(
        (item) =>
          item.provinceId === input.provinceId &&
          item.kind === "leadership" &&
          input.kind === "leadership" &&
          item.status === "open"
      )
    )
      return { ok: false as const, error: "A provincial leadership motion is already open" };
    const closesTurn = input.closesTurn ?? input.turn + 1;
    if (!Number.isSafeInteger(closesTurn) || closesTurn < input.turn)
      return { ok: false as const, error: "Invalid closing turn" };
    const motion: TerenaProvincialMotion = {
      id: motionId,
      provinceId: input.provinceId,
      title: input.title.trim(),
      subject: input.subject.trim(),
      kind: input.kind,
      ...(input.candidateIdentity ? { candidateIdentity: input.candidateIdentity } : {}),
      sponsorIdentity: input.sponsorIdentity,
      status: "open",
      openedTurn: input.turn,
      openedDate: input.date,
      closesTurn,
      ballots: {},
    };
    if (!motion.title || !motion.subject)
      return { ok: false as const, error: "A provincial motion needs a title and subject" };
    await countryGameStatesCollection(tx).updateOne(
      { _id: "TER" },
      {
        $set: {
          terenaProvincialAssemblies: assemblies,
          terenaProvincialMotions: [...motions, motion],
          ...(row?.terenaProvincialPriorities
            ? { terenaProvincialPriorities: row.terenaProvincialPriorities }
            : {}),
          updatedAt: input.now ?? new Date(),
        },
        $setOnInsert: { countryId: "TER", createdAt: input.now ?? new Date() },
      },
      { upsert: true }
    );
    return { ok: true as const, motion, state: { assemblies, motions: [...motions, motion] } };
  });
}

/** Cast one weighted open ballot for a seated provincial delegate. */
export async function castTerenaProvincialMotionBallot(
  db: Db,
  input: {
    motionId: string;
    organizationId: string;
    identity: string;
    vote: "for" | "against" | "abstain";
    turn: number;
    now?: Date;
  }
) {
  assertTerenaConstitutionalTarget(db);
  if (!Number.isSafeInteger(input.turn) || input.turn < 1)
    return { ok: false as const, error: "Invalid turn" };
  return withSessionDb(db, async (tx) => {
    const row = await countryGameStatesCollection(tx).findOne(
      { _id: "TER" },
      {
        projection: {
          terenaProvincialAssemblies: 1,
          terenaProvincialMotions: 1,
          terenaProvincialPriorities: 1,
        },
      }
    );
    const assemblies = row?.terenaProvincialAssemblies?.length
      ? row.terenaProvincialAssemblies
      : await ensureAssemblies(tx, input.now ?? new Date());
    const motions = row?.terenaProvincialMotions ?? [];
    const index = motions.findIndex((item) => item.id === input.motionId);
    if (index < 0) return { ok: false as const, error: "Provincial motion not found" };
    const current = motions[index]!;
    if (current.status !== "open")
      return { ok: false as const, error: "Provincial motion is not open" };
    if (input.turn > current.closesTurn)
      return { ok: false as const, error: "Provincial motion ballot window has closed" };
    const assembly = assemblies.find((item) => item.provinceId === current.provinceId);
    const delegate = assembly?.delegates.find(
      (item) =>
        item.organizationId === input.organizationId &&
        item.identity === input.identity &&
        item.identity !== null
    );
    if (!delegate)
      return { ok: false as const, error: "Ballot does not match a seated provincial delegate" };
    const key = `${delegate.organizationId}:${delegate.identity}`;
    const ballot: TerenaProvincialDelegateBallot = {
      provinceId: current.provinceId,
      organizationId: delegate.organizationId,
      identity: delegate.identity!,
      partyId: delegate.partyId,
      weight: delegate.weight,
      vote: input.vote,
      castTurn: input.turn,
    };
    if (current.ballots[key] && JSON.stringify(current.ballots[key]) !== JSON.stringify(ballot))
      return { ok: false as const, error: "Provincial delegate already cast a different ballot" };
    const next: TerenaProvincialMotion = {
      ...current,
      ballots: { ...current.ballots, [key]: ballot },
    };
    const nextMotions = motions.map((item, i) => (i === index ? next : item));
    await countryGameStatesCollection(tx).updateOne(
      { _id: "TER" },
      {
        $set: {
          terenaProvincialAssemblies: assemblies,
          terenaProvincialMotions: nextMotions,
          updatedAt: input.now ?? new Date(),
        },
      }
    );
    return { ok: true as const, motion: next, state: { assemblies, motions: nextMotions } };
  });
}

/** Resolve a provincial motion from its actual weighted delegate ballots. */
export async function resolveTerenaProvincialMotion(
  db: Db,
  input: { motionId: string; turn: number; date: string; now?: Date }
) {
  assertTerenaConstitutionalTarget(db);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    return { ok: false as const, error: "Invalid civil date" };
  return withSessionDb(db, async (tx) => {
    const row = await countryGameStatesCollection(tx).findOne(
      { _id: "TER" },
      {
        projection: {
          terenaProvincialAssemblies: 1,
          terenaProvincialMotions: 1,
          terenaProvincialPriorities: 1,
          terenaConstitutional: 1,
        },
      }
    );
    const assemblies = row?.terenaProvincialAssemblies?.length
      ? row.terenaProvincialAssemblies.map((item) => ({ ...item }))
      : await ensureAssemblies(tx, input.now ?? new Date());
    const motions = row?.terenaProvincialMotions ?? [];
    const index = motions.findIndex((item) => item.id === input.motionId);
    if (index < 0) return { ok: false as const, error: "Provincial motion not found" };
    const current = motions[index]!;
    if (current.status !== "open")
      return { ok: false as const, error: "Provincial motion is not open" };
    if (input.turn < current.closesTurn)
      return { ok: false as const, error: "Provincial ballot window is still open" };
    const assembly = assemblies.find((item) => item.provinceId === current.provinceId);
    if (!assembly) return { ok: false as const, error: "Unknown province" };
    const outcome = terenaProvincialMotionOutcome(
      assembly,
      Object.values(current.ballots),
      current.provinceId
    );
    const adopted = outcome.approved;
    const resolved: TerenaProvincialMotion = {
      ...current,
      status: adopted ? "adopted" : "rejected",
      outcome,
      resolvedTurn: input.turn,
      resolvedDate: input.date,
    };
    const order = terenaConstitutionalOrder(
      row?.terenaConstitutional ?? emptyTerenaConstitutionalState()
    );
    const priorities = { ...(row?.terenaProvincialPriorities ?? {}) };
    if (adopted) {
      if (current.kind === "leadership" && current.candidateIdentity) {
        const candidate = assembly.delegates.find(
          (item) => item.identity === current.candidateIdentity && item.identity !== null
        );
        if (candidate) {
          assembly.presidingOfficer = {
            organizationId: candidate.organizationId,
            partyId: candidate.partyId,
            identity: candidate.identity!,
            nppId: candidate.nppId ?? null,
            characterId: candidate.characterId ?? null,
            weight: candidate.weight,
            basis: "elected",
            electedTurn: input.turn,
            electedDate: input.date,
          };
        }
      } else if (
        current.kind === "priority" ||
        (current.kind === "intergovernmental_request" &&
          order.provincialCompetence === "strong_devolution")
      ) {
        priorities[current.provinceId] = {
          provinceId: current.provinceId,
          motionId: current.id,
          subject: current.subject,
          adoptedTurn: input.turn,
          adoptedDate: input.date,
        };
      }
    }
    const nextMotions = motions.map((item, i) => (i === index ? resolved : item));
    await countryGameStatesCollection(tx).updateOne(
      { _id: "TER" },
      {
        $set: {
          terenaProvincialAssemblies: assemblies,
          terenaProvincialMotions: nextMotions,
          terenaProvincialPriorities: priorities,
          updatedAt: input.now ?? new Date(),
        },
      }
    );
    if (adopted) {
      await afterCommit(tx, async () => {
        try {
          const { createSystemNewsPost } = await import("@/lib/news");
          const provinceName =
            geography.provinces.find((province) => province.id === current.provinceId)?.name ??
            "the province";
          await createSystemNewsPost(
            `${current.title} was adopted by the Provincial Assembly of ${provinceName}.`,
            "general",
            { db: unboundDb(tx), title: "Provincial assembly decision" }
          );
        } catch {
          /* A Chronicle outage must not undo a completed provincial decision. */
        }
      });
    }
    return {
      ok: true as const,
      motion: resolved,
      outcome,
      state: { assemblies, motions: nextMotions, priorities },
    };
  });
}

/** Reconcile the stored assemblies once so provincial institutions exist before first use. */
export async function ensureTerenaProvincialInstitutions(db: Db, now: Date) {
  assertTerenaConstitutionalTarget(db);
  return withSessionDb(db, async (tx) => {
    const assemblies = await ensureAssemblies(tx, now);
    return assemblies.length;
  });
}

/** Decided motions kept inline per province; older decisions move to archive rows. */
const PROVINCIAL_DECIDED_MOTION_RETENTION = 12;

function voteForProvincialMotion(
  delegate: TerenaProvincialDelegate,
  motion: TerenaProvincialMotion,
  assembly: TerenaProvincialAssembly
): "for" | "against" {
  if (motion.kind === "leadership" && motion.candidateIdentity) {
    const candidate = assembly.delegates.find((row) => row.identity === motion.candidateIdentity);
    return candidate?.partyId === delegate.partyId ? "for" : "against";
  }
  const weights = new Map<string, number>();
  for (const row of assembly.delegates) {
    if (row.identity === null) continue;
    weights.set(row.partyId, (weights.get(row.partyId) ?? 0) + row.weight);
  }
  const largest = [...weights.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  )[0]?.[0];
  return delegate.partyId === largest ? "for" : "against";
}

/**
 * Bound the inline decision history. Open motions always stay inline, and the
 * newest decisions per province remain readable; older ones move to archive
 * rows in the same collection so the main document stays small.
 */
function trimProvincialMotions(motions: TerenaProvincialMotion[]): {
  kept: TerenaProvincialMotion[];
  archived: TerenaProvincialMotion[];
} {
  const keptIds = new Set<string>();
  const decidedByProvince = new Map<string, TerenaProvincialMotion[]>();
  for (const motion of motions) {
    if (motion.status === "open") {
      keptIds.add(motion.id);
      continue;
    }
    const rows = decidedByProvince.get(motion.provinceId) ?? [];
    rows.push(motion);
    decidedByProvince.set(motion.provinceId, rows);
  }
  for (const rows of decidedByProvince.values()) {
    rows
      .slice()
      .sort(
        (a, b) =>
          (b.resolvedTurn ?? b.openedTurn) - (a.resolvedTurn ?? a.openedTurn) ||
          b.openedTurn - a.openedTurn ||
          a.id.localeCompare(b.id)
      )
      .slice(0, PROVINCIAL_DECIDED_MOTION_RETENTION)
      .forEach((motion) => keptIds.add(motion.id));
  }
  return {
    kept: motions.filter((motion) => keptIds.has(motion.id)),
    archived: motions.filter((motion) => !keptIds.has(motion.id)),
  };
}

/**
 * Ordinary country phase: create missing provincial assemblies, let seated NPC
 * delegates cast their open ballots and resolve closed motions, and open a
 * standing provincial priority when the province has no open business. One
 * document read and one write cover every ballot and decision in the phase.
 */
export async function processTerenaProvincialAssemblyPhase(
  now: Date,
  currentTurn?: number,
  dbOverride?: Db
) {
  const { getDb } = await import("@/lib/mongodb");
  const db = dbOverride ?? (await getDb());
  if (!db.client) return 0;
  const state = await gameStateCollection(db).findOne(
    { _id: "current" },
    { projection: { currentTurn: 1, startingYear: 1 } }
  );
  if (!state) return 0;
  const turn = currentTurn ?? state.currentTurn ?? 1;
  const date = terenaCivilDateAtTurn(turn, state.startingYear ?? 2028);
  await ensureTerenaProvincialPartyOfficers(db, now).catch(() => 0);
  const ensured = (await ensureTerenaProvincialInstitutions(db, now).catch(() => 0)) as number;
  const row = await countryGameStatesCollection(db).findOne(
    { _id: "TER" },
    {
      projection: {
        terenaProvincialAssemblies: 1,
        terenaProvincialMotions: 1,
        terenaProvincialPriorities: 1,
        terenaConstitutional: 1,
      },
    }
  );
  const assemblies: TerenaProvincialAssembly[] = row?.terenaProvincialAssemblies?.length
    ? row.terenaProvincialAssemblies.map((assembly) => ({ ...assembly }))
    : await ensureAssemblies(db, now);
  const priorities: Record<string, TerenaProvincialPriorityRecord> = {
    ...(row?.terenaProvincialPriorities ?? {}),
  };
  const order = terenaConstitutionalOrder(
    row?.terenaConstitutional ?? emptyTerenaConstitutionalState()
  );
  const nextMotions: TerenaProvincialMotion[] = [];
  const adoptedNews: Array<{ provinceId: string; title: string }> = [];
  let changed = false;

  for (const motion of row?.terenaProvincialMotions ?? []) {
    if (motion.status !== "open") {
      nextMotions.push(motion);
      continue;
    }
    const assembly = assemblies.find((item) => item.provinceId === motion.provinceId);
    if (!assembly) {
      nextMotions.push(motion);
      continue;
    }
    let current = motion;
    const ballots: Record<string, TerenaProvincialDelegateBallot> = { ...motion.ballots };
    let ballotsChanged = false;
    for (const delegate of assembly.delegates) {
      if (delegate.identity === null || delegate.nppId === null) continue;
      const key = `${delegate.organizationId}:${delegate.identity}`;
      if (ballots[key]) continue;
      ballots[key] = {
        provinceId: motion.provinceId,
        organizationId: delegate.organizationId,
        identity: delegate.identity,
        partyId: delegate.partyId,
        weight: delegate.weight,
        vote: voteForProvincialMotion(delegate, current, assembly),
        castTurn: turn,
      };
      ballotsChanged = true;
    }
    if (ballotsChanged) {
      current = { ...current, ballots };
      changed = true;
    }
    if (turn >= current.closesTurn) {
      const outcome = terenaProvincialMotionOutcome(
        assembly,
        Object.values(current.ballots),
        current.provinceId
      );
      const adopted = outcome.approved;
      const resolved: TerenaProvincialMotion = {
        ...current,
        status: adopted ? "adopted" : "rejected",
        outcome,
        resolvedTurn: turn,
        resolvedDate: date,
      };
      if (adopted) {
        if (resolved.kind === "leadership" && resolved.candidateIdentity) {
          const candidate = assembly.delegates.find(
            (item) => item.identity === resolved.candidateIdentity && item.identity !== null
          );
          if (candidate) {
            assembly.presidingOfficer = {
              organizationId: candidate.organizationId,
              partyId: candidate.partyId,
              identity: candidate.identity!,
              nppId: candidate.nppId ?? null,
              characterId: candidate.characterId ?? null,
              weight: candidate.weight,
              basis: "elected",
              electedTurn: turn,
              electedDate: date,
            };
          }
        } else if (
          resolved.kind === "priority" ||
          (resolved.kind === "intergovernmental_request" &&
            order.provincialCompetence === "strong_devolution")
        ) {
          priorities[resolved.provinceId] = {
            provinceId: resolved.provinceId,
            motionId: resolved.id,
            subject: resolved.subject,
            adoptedTurn: turn,
            adoptedDate: date,
          };
        }
        adoptedNews.push({ provinceId: resolved.provinceId, title: resolved.title });
      }
      nextMotions.push(resolved);
      changed = true;
      continue;
    }
    nextMotions.push(current);
  }

  if (turn % 6 === 0) {
    for (const assembly of assemblies) {
      const open = nextMotions.some(
        (motion) => motion.provinceId === assembly.provinceId && motion.status === "open"
      );
      if (open) continue;
      const officer = terenaProvincialPresidingOfficer(assembly);
      if (!officer) continue;
      const provinceName =
        geography.provinces.find((province) => province.id === assembly.provinceId)?.name ??
        assembly.provinceId;
      nextMotions.push({
        id: new ObjectId().toHexString(),
        provinceId: assembly.provinceId,
        title: `${provinceName} public services priority`,
        subject: `Provincial public services and infrastructure priorities for ${provinceName}`,
        kind: "priority",
        sponsorIdentity: officer.identity,
        status: "open",
        openedTurn: turn,
        openedDate: date,
        closesTurn: turn + 1,
        ballots: {},
      });
      changed = true;
    }
  }

  const { kept, archived } = trimProvincialMotions(nextMotions);
  if (archived.length > 0) {
    await countryGameStatesCollection<Document>(db).bulkWrite(
      archived.map((motion) => ({
        updateOne: {
          filter: { _id: `provincial-motion-archive:${motion.id}` } as never,
          update: {
            $setOnInsert: {
              countryId: "TER",
              kind: "provincial-motion-archive",
              provinceId: motion.provinceId,
              motionId: motion.id,
              archivedTurn: turn,
              archivedAt: now,
              motion,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false }
    );
    changed = true;
  }
  if (changed) {
    await countryGameStatesCollection(db).updateOne(
      { _id: "TER" },
      {
        $set: {
          terenaProvincialAssemblies: assemblies,
          terenaProvincialMotions: kept,
          terenaProvincialPriorities: priorities,
          updatedAt: now,
        },
      }
    );
  }
  if (adoptedNews.length > 0) {
    await afterCommit(db, async () => {
      try {
        const { createSystemNewsPost } = await import("@/lib/news");
        for (const adopted of adoptedNews) {
          const provinceName =
            geography.provinces.find((province) => province.id === adopted.provinceId)?.name ??
            "the province";
          await createSystemNewsPost(
            `${adopted.title} was adopted by the Provincial Assembly of ${provinceName}.`,
            "general",
            { db: unboundDb(db), title: "Provincial assembly decision" }
          );
        }
      } catch {
        /* A Chronicle outage must not undo a completed provincial decision. */
      }
    });
  }
  return ensured;
}
