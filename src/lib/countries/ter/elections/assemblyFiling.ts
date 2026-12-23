/**
 * Native Terena Assembly candidacy filing and NPC slate preparation.
 *
 * Candidates are actual native NPP or player identities entered against one
 * constituency election. This module never creates a vote or a winner; it only
 * applies the constitutional eligibility rules and records candidacies.
 */
import { ObjectId, type AnyBulkWriteOperation, type Db } from "mongodb";
import type { ElectionCandidate } from "@/lib/db/types/election";
import { withSessionDb } from "@/lib/db/sessionDb";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { electedOfficialsCollection } from "@/lib/db/repositories/electedOfficials";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { DEFAULT_CANDIDATE_SUPPORT } from "@/lib/elections/engine/electionFormulaFactors";
import geography from "../data/terena_geography.json";
import {
  mustUseTerenaAssemblyLifecycle,
  terenaAssemblyCandidateEligibility,
  terenaAssemblyElectionKind,
} from "../rules/assemblyElection";
import { TERENA_ASSEMBLY_INCOMPATIBLE_OFFICES } from "../rules/constitution";
import type { CountryCandidateFilingProvider } from "../../contract";

const DISTRICTS = geography.constituencies as readonly {
  id: string;
  seats: number;
  province_population_shares: { province_id: string; share: number }[];
  plurality_province_id: string;
}[];

function districtOf(constituencyId: string) {
  return DISTRICTS.find((district) => district.id === constituencyId) ?? null;
}

function identityOf(holder: { nppId?: ObjectId | null; characterId?: ObjectId | null }) {
  if (holder.nppId) return `npp:${holder.nppId.toHexString()}`;
  if (holder.characterId) return `player:${holder.characterId.toHexString()}`;
  return null;
}

/** Eligibility is checked against actual office rows, never a request-body claim. */
export async function terenaAssemblyFilingGaps(
  db: Db,
  input: {
    targetConstituencyId: string;
    nppId?: ObjectId | null;
    characterId?: ObjectId | null;
    electionKind?: "regular" | "special";
  }
): Promise<string[]> {
  const holder = input.nppId
    ? { nppId: input.nppId }
    : input.characterId
      ? { characterId: input.characterId }
      : null;
  if (!holder) return ["An active Terenan political identity is required"];
  const rows = await electedOfficialsCollection(db)
    .find(
      { countryId: "TER", ...holder },
      {
        projection: {
          officeType: 1,
          constituencyId: 1,
          seatsHeld: 1,
          nppId: 1,
          characterId: 1,
          terenaDutySuspension: 1,
        },
      }
    )
    .toArray();
  const activeDuties = rows.filter((row) => (row.seatsHeld ?? 1) > 0).map((row) => row.officeType);
  const currentMandate = rows.find(
    (row) => row.officeType === "terAssembly" && (row.seatsHeld ?? 1) > 0
  );
  const suspended = rows.some(
    (row) =>
      (row.seatsHeld ?? 1) > 0 &&
      row.terenaDutySuspension &&
      identityOf(row) === row.terenaDutySuspension.holderIdentity
  );
  return terenaAssemblyCandidateEligibility({
    activeDuties,
    suspended,
    heldConstituencyId: currentMandate?.constituencyId ?? null,
    targetConstituencyId: input.targetConstituencyId,
    electionKind: input.electionKind,
  }).gaps;
}

export async function registerTerenaAssemblyFiling(input: {
  db: Db;
  electionId: ObjectId;
  actor: { kind: "npp" | "player"; id: ObjectId };
  now: Date;
}): Promise<
  { allowed: false; message: string } | { allowed: true; applied: boolean; insertedId: ObjectId }
> {
  const { db, electionId, actor, now } = input;
  if (!Number.isFinite(now.getTime())) return { allowed: false, message: "Invalid filing time" };
  return withSessionDb(db, async (tx) => {
    const [election, state] = await Promise.all([
      electionsCollection(tx).findOne({ _id: electionId, countryId: "TER" }),
      gameStateCollection(tx).findOne({ _id: "current" }, { projection: { currentTurn: 1 } }),
    ]);
    if (!election || !mustUseTerenaAssemblyLifecycle(election))
      return { allowed: false, message: "This Assembly contest is unavailable." } as const;
    if (election.status !== "upcoming" && election.status !== "active")
      return { allowed: false, message: "This Assembly contest is not open for filing." } as const;
    const district = districtOf(election.state);
    if (
      !district ||
      (election.electionType === "special_terAssembly"
        ? election.totalSeats !== 1
        : election.totalSeats !== district.seats)
    )
      return {
        allowed: false,
        message: "This Assembly contest has an invalid district.",
      } as const;
    const currentTurn = state?.currentTurn ?? 0;
    if (
      typeof election.primaryEndTurn !== "number" ||
      currentTurn < 1 ||
      currentTurn >= election.primaryEndTurn
    )
      return { allowed: false, message: "Assembly candidate filing has closed." } as const;

    const person =
      actor.kind === "npp"
        ? await nppsCollection(tx).findOne(
            { _id: actor.id, countryId: "TER", retiredAt: null },
            { projection: { name: 1, party: 1 } }
          )
        : await charactersCollection(tx).findOne(
            { _id: actor.id, countryId: "TER" },
            { projection: { name: 1, party: 1 } }
          );
    if (!person)
      return {
        allowed: false,
        message: "An active Terenan political identity is required.",
      } as const;
    if (person.party && person.party !== "independent") {
      const party = await politicalPartiesCollection(tx).findOne({
        countryId: "TER",
        sequentialId: Number(person.party),
        regimeStatus: { $ne: "banned" },
      });
      if (!party)
        return {
          allowed: false,
          message: "An unbanned party or independent status is required.",
        } as const;
    }
    const gaps = await terenaAssemblyFilingGaps(tx, {
      targetConstituencyId: district.id,
      nppId: actor.kind === "npp" ? actor.id : null,
      characterId: actor.kind === "player" ? actor.id : null,
      electionKind: terenaAssemblyElectionKind(election.electionType) ?? undefined,
    });
    if (gaps.length)
      return {
        allowed: false,
        message: `Assembly eligibility is incomplete: ${gaps.join("; ")}`,
      } as const;

    const existing = await electionCandidatesCollection(tx).findOne({
      electionId,
      status: "active",
      $or: [{ characterId: actor.id }, { nppId: actor.id }],
    });
    if (existing) {
      if (existing.party !== person.party)
        return {
          allowed: false,
          message: "This person already filed under a different party in this contest.",
        } as const;
      return { allowed: true, applied: false, insertedId: existing._id } as const;
    }
    const other = await electionCandidatesCollection(tx).findOne({
      countryId: "TER",
      status: "active",
      electionId: { $ne: electionId },
      ...(actor.kind === "npp"
        ? { nppId: actor.id }
        : { characterId: actor.id, isNPP: { $ne: true } }),
    });
    if (other) {
      const otherElection = await electionsCollection(tx).findOne(
        { _id: other.electionId },
        { projection: { countryId: 1, electionType: 1, status: 1 } }
      );
      if (
        otherElection &&
        (otherElection.status === "upcoming" || otherElection.status === "active") &&
        mustUseTerenaAssemblyLifecycle(otherElection)
      )
        return {
          allowed: false,
          message: "Withdraw from the other Assembly contest before filing in a second district.",
        } as const;
    }
    const insertedId = new ObjectId();
    await electionCandidatesCollection(tx).insertOne({
      _id: insertedId,
      electionId,
      countryId: "TER",
      ...(actor.kind === "npp" ? { isNPP: true, nppId: actor.id } : { isNPP: false }),
      characterId: actor.id,
      characterName: person.name,
      party: person.party ?? "independent",
      constituencyId: district.id,
      status: "active",
      support: DEFAULT_CANDIDATE_SUPPORT,
      enteredAt: now,
    } as never);
    await electionsCollection(tx).updateOne(
      { _id: electionId, countryId: "TER" },
      { $inc: { primarySnapshotRevision: 1 }, $set: { updatedAt: now } }
    );
    return { allowed: true, applied: true, insertedId } as const;
  });
}

export const TER_ASSEMBLY_CANDIDATE_FILING: Record<string, CountryCandidateFilingProvider> = {
  terAssembly: {
    register: registerTerenaAssemblyFiling,
    confirmation: (name) => `${name} has filed for the National Assembly contest.`,
  },
  special_terAssembly: {
    register: registerTerenaAssemblyFiling,
    confirmation: (name) => `${name} has filed for the Assembly by-election.`,
  },
};

function districtPriorityForNpp(
  homeState: string | null | undefined,
  district: (typeof DISTRICTS)[number]
) {
  if (!homeState) return 0;
  return district.province_population_shares.some((row) => row.province_id === homeState) ? 2 : 0;
}

/**
 * Fill open Assembly ballots with actual resident NPPs when the ordinary NPC
 * entry path has no Assembly priority slot. Sitting members defend their own
 * constituency first. Existing candidacies are never overwritten.
 */
export type AssemblyFilingElectionInput = {
  _id: ObjectId;
  countryId?: string;
  electionType: string;
  state: string;
  status: string;
  startTurn?: number;
  primaryEndTurn?: number;
  totalSeats?: number;
};

/**
 * Legacy Assembly NPC candidacies were created without `boundedNpcNomineeId`.
 * Bind them to their district race so the global active-candidate index cannot
 * block the same NPP from contesting a presidential election.
 */
export async function repairTerenaUnboundAssemblyNpcCandidates(
  db: Db,
  electionIds?: readonly ObjectId[]
): Promise<number> {
  const elections =
    electionIds ??
    (
      await electionsCollection(db)
        .find(
          {
            countryId: "TER",
            electionType: { $in: ["terAssembly", "special_terAssembly"] },
            status: { $in: ["upcoming", "active"] },
          },
          { projection: { _id: 1 } }
        )
        .toArray()
    ).map((row) => row._id);
  if (elections.length === 0) return 0;
  const unbound = await electionCandidatesCollection(db)
    .find(
      {
        electionId: { $in: [...elections] },
        status: "active",
        isNPP: true,
        nppId: { $exists: true },
        boundedNpcNomineeId: { $exists: false },
      },
      { projection: { _id: 1, nppId: 1 } }
    )
    .toArray();
  if (unbound.length === 0) return 0;
  const result = await electionCandidatesCollection(db).bulkWrite(
    unbound.map((row) => ({
      updateOne: {
        filter: { _id: row._id, status: "active", nppId: row.nppId },
        update: { $set: { boundedNpcNomineeId: row.nppId } },
      },
    })),
    { ordered: false }
  );
  return result.modifiedCount;
}

/** Close active candidacies on certified or cancelled Assembly contests. */
export async function closeTerenaCompletedAssemblyCandidacies(db: Db, now: Date): Promise<number> {
  const closedElections = await electionsCollection(db)
    .find(
      {
        countryId: "TER",
        electionType: { $in: ["terAssembly", "special_terAssembly"] },
        $or: [
          { status: "completed", "terenaAssemblyMandate.certification": { $exists: true } },
          { status: "cancelled" },
        ],
      },
      { projection: { _id: 1 } }
    )
    .toArray();
  if (closedElections.length === 0) return 0;
  const result = await electionCandidatesCollection(db).updateMany(
    { electionId: { $in: closedElections.map((row) => row._id) }, status: "active" },
    { $set: { status: "withdrawn", withdrawnAt: now, updatedAt: now } }
  );
  return result.modifiedCount;
}

export async function fileTerenaAssemblyNpcCandidates(
  db: Db,
  input: { now: Date; currentTurn: number; elections: readonly AssemblyFilingElectionInput[] }
): Promise<number> {
  const open = input.elections.filter((row) => {
    if (!mustUseTerenaAssemblyLifecycle(row)) return false;
    const primaryEndTurn = row.primaryEndTurn;
    const startTurn = row.startTurn;
    return (
      (row.status === "upcoming" || row.status === "active") &&
      typeof primaryEndTurn === "number" &&
      input.currentTurn >= 1 &&
      (typeof startTurn !== "number" || input.currentTurn >= startTurn) &&
      input.currentTurn < primaryEndTurn
    );
  });
  if (open.length === 0) return 0;
  await closeTerenaCompletedAssemblyCandidacies(db, input.now);
  // Bind and read only live Assembly candidacies. Completed contests keep
  // their history but never hold a nomination slot.
  const liveElectionIds = (
    await electionsCollection(db)
      .find(
        {
          countryId: "TER",
          electionType: { $in: ["terAssembly", "special_terAssembly"] },
          status: { $in: ["upcoming", "active"] },
        },
        { projection: { _id: 1 } }
      )
      .toArray()
  ).map((row) => row._id);
  if (liveElectionIds.length === 0) return 0;
  await repairTerenaUnboundAssemblyNpcCandidates(db, liveElectionIds);
  const [candidates, npps, officials] = await Promise.all([
    electionCandidatesCollection(db)
      .find(
        { electionId: { $in: liveElectionIds }, status: "active" },
        { projection: { _id: 1, electionId: 1, isNPP: 1, nppId: 1, constituencyId: 1, party: 1 } }
      )
      .toArray(),
    nppsCollection(db)
      .find(
        { countryId: "TER", retiredAt: null },
        { projection: { _id: 1, name: 1, party: 1, homeState: 1 } }
      )
      .sort({ _id: 1 })
      .toArray(),
    electedOfficialsCollection(db)
      .find(
        { countryId: "TER", seatsHeld: { $gt: 0 } },
        { projection: { nppId: 1, constituencyId: 1, officeType: 1 } }
      )
      .toArray(),
  ]);
  const incumbentDistrict = new Map<string, string>();
  const ineligibleNppIds = new Set<string>();
  for (const office of officials) {
    if (!office.nppId) continue;
    if ((TERENA_ASSEMBLY_INCOMPATIBLE_OFFICES as readonly string[]).includes(office.officeType))
      ineligibleNppIds.add(office.nppId.toHexString());
    if (office.officeType === "terAssembly" && office.constituencyId)
      incumbentDistrict.set(office.nppId.toHexString(), office.constituencyId);
  }
  const existing = new Set(
    candidates
      .filter((row) => row.nppId)
      .map((row) => `${row.electionId.toHexString()}:${row.nppId!.toHexString()}`)
  );
  const assignedNpp = new Set(
    candidates.filter((row) => row.nppId).map((row) => row.nppId!.toHexString())
  );
  const ops: AnyBulkWriteOperation<ElectionCandidate>[] = [];
  const nppById = new Map(npps.map((npp) => [npp._id.toHexString(), npp]));
  const sourceElections = await electionsCollection(db)
    .find(
      { _id: { $in: candidates.map((row) => row.electionId) } },
      {
        projection: {
          _id: 1,
          countryId: 1,
          electionType: 1,
          status: 1,
          startTurn: 1,
          primaryEndTurn: 1,
        },
      }
    )
    .toArray();
  const sourceById = new Map(sourceElections.map((row) => [row._id.toHexString(), row]));
  const pendingNppIds = new Set<string>();
  const activeNpps = npps.filter(
    (npp) =>
      !ineligibleNppIds.has(npp._id.toHexString()) &&
      (npp.party !== "independent" || incumbentDistrict.has(npp._id.toHexString()))
  );
  const sortedOpen = [...open].sort((a, b) => {
    const aSpecial = a.electionType === "special_terAssembly" ? 0 : 1;
    const bSpecial = b.electionType === "special_terAssembly" ? 0 : 1;
    return aSpecial - bSpecial || String(a.state).localeCompare(String(b.state));
  });
  for (const election of sortedOpen) {
    const district = districtOf(String(election.state));
    if (!district) continue;
    const electionId = election._id as ObjectId;
    const isSpecial = election.electionType === "special_terAssembly";
    const contestSeats = isSpecial ? 1 : district.seats;
    const needed = Math.max(2, Math.min(contestSeats * 2, contestSeats + 4));
    const present = candidates.filter((row) => row.electionId.equals(electionId)).length;
    const incumbentIds = new Set(
      [...incumbentDistrict.entries()]
        .filter(([, districtId]) => districtId === district.id)
        .map(([nppId]) => nppId)
    );
    const ranked = activeNpps
      .filter((npp) => {
        const incumbentOf = incumbentDistrict.get(npp._id.toHexString());
        if (!incumbentOf) return true;
        return !isSpecial && incumbentOf === district.id;
      })
      .map((npp) => ({
        npp,
        score:
          (!isSpecial && incumbentIds.has(npp._id.toHexString()) ? 100 : 0) +
          districtPriorityForNpp(npp.homeState, district),
      }))
      .sort(
        (a, b) =>
          b.score - a.score || a.npp._id.toHexString().localeCompare(b.npp._id.toHexString())
      );
    const chosen: typeof npps = [];
    const parties = new Map<string, number>();
    for (const { npp } of ranked) {
      if (present + chosen.length >= needed) break;
      const key = `${electionId.toHexString()}:${npp._id.toHexString()}`;
      const nppId = npp._id.toHexString();
      if (existing.has(key) || assignedNpp.has(nppId)) continue;
      const partyCount = parties.get(npp.party) ?? 0;
      if (partyCount >= Math.max(1, contestSeats)) continue;
      parties.set(npp.party, partyCount + 1);
      chosen.push(npp);
    }
    for (const npp of chosen) {
      const key = `${electionId.toHexString()}:${npp._id.toHexString()}`;
      existing.add(key);
      assignedNpp.add(npp._id.toHexString());
      pendingNppIds.add(npp._id.toHexString());
      const candidate: ElectionCandidate = {
        _id: new ObjectId(),
        electionId,
        countryId: "TER",
        isNPP: true,
        nppId: npp._id,
        boundedNpcNomineeId: npp._id,
        characterId: npp._id,
        characterName: npp.name,
        party: npp.party,
        constituencyId: district.id,
        status: "active",
        support: DEFAULT_CANDIDATE_SUPPORT,
        enteredAt: input.now,
      };
      ops.push({
        updateOne: {
          filter: { electionId, nppId: npp._id, status: "active" },
          update: { $setOnInsert: candidate },
          upsert: true,
        },
      });
    }
    // A by-election can open after every eligible party figure already filed
    // in a regular district race. Let local non-incumbent candidates switch
    // contests before the regular filing deadline rather than leave the seat
    // without a field. Sitting members of the district are never moved.
    if (isSpecial && present + chosen.length < needed) {
      const transferable = candidates
        .filter((row) => {
          if (!row.nppId || row.electionId.equals(electionId) || row.isNPP === false) return false;
          const nppId = row.nppId.toHexString();
          if (pendingNppIds.has(nppId)) return false;
          const source = sourceById.get(row.electionId.toHexString());
          if (
            !source ||
            !mustUseTerenaAssemblyLifecycle(source) ||
            source.electionType !== "terAssembly" ||
            (source.status !== "upcoming" && source.status !== "active")
          )
            return false;
          if (typeof source.startTurn === "number" && input.currentTurn < source.startTurn)
            return false;
          if (
            typeof source.primaryEndTurn !== "number" ||
            input.currentTurn >= source.primaryEndTurn
          )
            return false;
          if (incumbentDistrict.has(nppId) || ineligibleNppIds.has(nppId)) return false;
          return nppById.has(nppId);
        })
        .map((row) => {
          const npp = nppById.get(row.nppId!.toHexString());
          return { row, npp, priority: npp ? districtPriorityForNpp(npp.homeState, district) : 0 };
        })
        .sort(
          (a, b) =>
            b.priority - a.priority ||
            a.row.nppId!.toHexString().localeCompare(b.row.nppId!.toHexString())
        );
      let transferred = 0;
      for (const entry of transferable) {
        if (present + chosen.length + transferred >= needed) break;
        const { row, npp } = entry;
        if (!npp) continue;
        const nppId = row.nppId!.toHexString();
        if (pendingNppIds.has(nppId)) continue;
        const party = npp.party ?? row.party ?? "independent";
        const partyCount = parties.get(party) ?? 0;
        if (partyCount >= Math.max(1, contestSeats)) continue;
        parties.set(party, partyCount + 1);
        pendingNppIds.add(nppId);
        existing.add(`${electionId.toHexString()}:${nppId}`);
        ops.push({
          updateOne: {
            filter: { _id: row._id, status: "active", electionId: row.electionId },
            update: { $set: { status: "withdrawn", withdrawnAt: input.now, updatedAt: input.now } },
          },
        });
        const candidate: ElectionCandidate = {
          _id: new ObjectId(),
          electionId,
          countryId: "TER",
          isNPP: true,
          nppId: row.nppId!,
          boundedNpcNomineeId: row.nppId!,
          characterId: row.nppId!,
          characterName: npp.name,
          party,
          constituencyId: district.id,
          status: "active",
          support: DEFAULT_CANDIDATE_SUPPORT,
          enteredAt: input.now,
        };
        ops.push({ insertOne: { document: candidate } });
        transferred += 1;
      }
    }
  }
  if (ops.length === 0) return 0;
  const result = await electionCandidatesCollection(db).bulkWrite(ops as never[]);
  return result.upsertedCount + result.insertedCount;
}

/** Export for tests and callers that need constituency metadata. */
export { DISTRICT_METADATA as TERENA_ASSEMBLY_DISTRICTS };
const DISTRICT_METADATA = DISTRICTS;
