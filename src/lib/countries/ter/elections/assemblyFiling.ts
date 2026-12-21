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
} from "../rules/assemblyElection";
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
        message: "This Assembly contest has an invalid constituency.",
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
        { projection: { countryId: 1, electionType: 1 } }
      );
      if (otherElection && mustUseTerenaAssemblyLifecycle(otherElection))
        return {
          allowed: false,
          message:
            "Withdraw from the other Assembly contest before filing in a second constituency.",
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
  primaryEndTurn?: number;
  totalSeats?: number;
};

export async function fileTerenaAssemblyNpcCandidates(
  db: Db,
  input: { now: Date; currentTurn: number; elections: readonly AssemblyFilingElectionInput[] }
): Promise<number> {
  const open = input.elections.filter((row) => {
    if (!mustUseTerenaAssemblyLifecycle(row)) return false;
    const primaryEndTurn = row.primaryEndTurn;
    return (
      (row.status === "upcoming" || row.status === "active") &&
      typeof primaryEndTurn === "number" &&
      input.currentTurn >= 1 &&
      input.currentTurn < primaryEndTurn
    );
  });
  if (open.length === 0) return 0;
  const electionIds = open.map((row) => row._id);
  const [candidates, npps, officials] = await Promise.all([
    electionCandidatesCollection(db)
      .find(
        { electionId: { $in: electionIds }, status: "active" },
        { projection: { electionId: 1, nppId: 1, constituencyId: 1 } }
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
        { countryId: "TER", officeType: "terAssembly", seatsHeld: { $gt: 0 } },
        { projection: { nppId: 1, constituencyId: 1 } }
      )
      .toArray(),
  ]);
  const incumbentDistrict = new Map<string, string>();
  for (const office of officials) {
    if (office.nppId && office.constituencyId)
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
  const activeNpps = npps.filter(
    (npp) => npp.party !== "independent" || incumbentDistrict.has(npp._id.toHexString())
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
    const needed = Math.max(2, Math.min(district.seats * 2, district.seats + 4));
    const present = candidates.filter((row) => row.electionId.equals(electionId)).length;
    const incumbentIds = new Set(
      [...incumbentDistrict.entries()]
        .filter(([, districtId]) => districtId === district.id)
        .map(([nppId]) => nppId)
    );
    const ranked = activeNpps
      .map((npp) => ({
        npp,
        score:
          (incumbentIds.has(npp._id.toHexString()) ? 100 : 0) +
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
      if (partyCount >= Math.max(1, district.seats)) continue;
      parties.set(npp.party, partyCount + 1);
      chosen.push(npp);
    }
    for (const npp of chosen) {
      const key = `${electionId.toHexString()}:${npp._id.toHexString()}`;
      existing.add(key);
      assignedNpp.add(npp._id.toHexString());
      const candidate: ElectionCandidate = {
        _id: new ObjectId(),
        electionId,
        countryId: "TER",
        isNPP: true,
        nppId: npp._id,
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
  }
  if (ops.length === 0) return 0;
  const result = await electionCandidatesCollection(db).bulkWrite(ops as never[]);
  return result.upsertedCount;
}

/** Export for tests and callers that need constituency metadata. */
export { DISTRICT_METADATA as TERENA_ASSEMBLY_DISTRICTS };
const DISTRICT_METADATA = DISTRICTS;
