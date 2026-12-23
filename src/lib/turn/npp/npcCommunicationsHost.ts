import { createHash } from "node:crypto";
import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { newsPostsCollection } from "@/lib/db/repositories/newsPosts";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import {
  npcCommunicationSlot,
  planNpcPoliticalCommunication,
  type NpcCommunicationPlan,
} from "./npcCommunicationsRules";

export interface NpcCommunicationsHostInput {
  now: Date;
  currentTurn: number;
  countryScope?: readonly CountryId[];
  maxNpps?: number;
  cadenceTurns?: number;
}

export interface NpcCommunicationsHostResult {
  sampled: number;
  published: number;
  skipped: number;
}

const ELECTION_LABELS: Record<string, string> = {
  president: "presidential election",
  terAssembly: "National Assembly election",
  governor: "provincial governorship election",
  senate: "senate election",
  house: "house election",
};

function stableObjectId(seed: string): ObjectId {
  return new ObjectId(createHash("sha256").update(seed).digest("hex").slice(0, 24));
}

function electionTitle(type: unknown, state: unknown): string {
  const base = ELECTION_LABELS[typeof type === "string" ? type : ""] ?? "general election";
  return typeof state === "string" && state.trim() ? `${base} in ${state.trim()}` : base;
}

function officeLabel(office: unknown): string | null {
  if (typeof office === "string" && office.trim()) return office.trim();
  if (office && typeof office === "object" && "type" in office) {
    const type = (office as { type?: unknown }).type;
    return typeof type === "string" && type.trim() ? type.trim() : null;
  }
  return null;
}

export async function processNpcPoliticalCommunications(
  db: Db,
  input: NpcCommunicationsHostInput
): Promise<NpcCommunicationsHostResult> {
  const result: NpcCommunicationsHostResult = {
    sampled: 0,
    published: 0,
    skipped: 0,
  };
  const cadence = Math.max(1, Math.floor(input.cadenceTurns ?? 24));
  const filter: Record<string, unknown> = { retiredAt: null };
  if (input.countryScope && input.countryScope.length > 0) {
    filter.countryId = { $in: [...input.countryScope] };
  }
  const npps = await nppsCollection<Document>(db)
    .find(filter, {
      projection: {
        _id: 1,
        name: 1,
        countryId: 1,
        party: 1,
        homeState: 1,
        sequentialId: 1,
        currentOffice: 1,
        politicalProfile: 1,
      },
    })
    .limit(Math.max(1, Math.min(input.maxNpps ?? 300, 1000)))
    .toArray();
  if (npps.length === 0) return result;

  const nppIds = npps.map((npp) => npp._id as ObjectId);
  const candidateRows = await electionCandidatesCollection<Document>(db)
    .find(
      {
        status: "active",
        $or: [{ nppId: { $in: nppIds } }, { isNPP: true, characterId: { $in: nppIds } }],
      },
      { projection: { nppId: 1, characterId: 1, electionId: 1, isNPP: 1 } }
    )
    .toArray();
  const electionIds = [
    ...new Map(
      candidateRows
        .map((row) => row.electionId)
        .filter((id): id is ObjectId => id instanceof ObjectId)
        .map((id) => [id.toHexString(), id])
    ).values(),
  ];
  const elections = electionIds.length
    ? await electionsCollection<Document>(db)
        .find(
          { _id: { $in: electionIds }, status: { $in: ["active", "upcoming"] } },
          { projection: { _id: 1, electionType: 1, state: 1, countryId: 1 } }
        )
        .toArray()
    : [];
  const electionById = new Map(elections.map((row) => [(row._id as ObjectId).toHexString(), row]));
  const candidateByNpp = new Map<string, { title: string }>();
  for (const row of candidateRows) {
    const nppId =
      row.nppId instanceof ObjectId
        ? row.nppId
        : row.characterId instanceof ObjectId && row.isNPP === true
          ? row.characterId
          : null;
    if (!nppId) continue;
    const election = electionById.get((row.electionId as ObjectId).toHexString());
    if (!election) continue;
    candidateByNpp.set(nppId.toHexString(), {
      title: electionTitle(election.electionType, election.state),
    });
  }

  const partyFilterRows = npps
    .filter((npp) => typeof npp.countryId === "string" && npp.party != null)
    .map((npp) => ({
      countryId: npp.countryId,
      sequentialId: Number(npp.party),
    }))
    .filter((row) => Number.isFinite(row.sequentialId));
  const parties = partyFilterRows.length
    ? await politicalPartiesCollection<Document>(db)
        .find({ $or: partyFilterRows }, { projection: { countryId: 1, sequentialId: 1, name: 1 } })
        .toArray()
    : [];
  const partyNameByKey = new Map(
    parties.map((party) => [
      `${String(party.countryId)}:${String(party.sequentialId)}`,
      String(party.name),
    ])
  );

  const ops: AnyBulkWriteOperation<Document>[] = [];
  for (const npp of npps) {
    const id = (npp._id as ObjectId).toHexString();
    const slot = npcCommunicationSlot(id, input.currentTurn, cadence);
    if (!slot.eligible) continue;
    result.sampled++;
    const profile = (npp.politicalProfile ?? {}) as {
      policyPriorities?: unknown;
      strategicPreference?: unknown;
    };
    const priorities = Array.isArray(profile.policyPriorities)
      ? profile.policyPriorities.filter((item): item is string => typeof item === "string")
      : [];
    const candidate = candidateByNpp.get(id) ?? null;
    const plan = planNpcPoliticalCommunication({
      nppId: id,
      name: typeof npp.name === "string" ? npp.name : "Representative",
      partyName:
        partyNameByKey.get(`${String(npp.countryId ?? "")}:${String(npp.party ?? "")}`) ??
        "Independent",
      homeState: typeof npp.homeState === "string" ? npp.homeState : "the country",
      currentTurn: input.currentTurn,
      sequentialId: typeof npp.sequentialId === "number" ? npp.sequentialId : null,
      currentOffice: officeLabel(npp.currentOffice),
      isCandidate: candidate != null,
      electionTitle: candidate?.title ?? null,
      topPriority: priorities[0] ?? null,
      strategicPreference:
        typeof profile.strategicPreference === "string" ? profile.strategicPreference : null,
      cadenceTurns: cadence,
    });
    if (!plan.eligible || !plan.kind) {
      result.skipped++;
      continue;
    }
    const post = buildNewsPost(npp, plan, input.now);
    ops.push({
      updateOne: {
        filter: { _id: post._id },
        update: { $setOnInsert: post },
        upsert: true,
      },
    });
    result.published++;
  }
  if (ops.length > 0) await newsPostsCollection<Document>(db).bulkWrite(ops, { ordered: false });
  return result;
}

function buildNewsPost(npp: Document, plan: NpcCommunicationPlan, now: Date): Document {
  const id = stableObjectId(`${plan.idSeed}:${plan.period}:${String(npp._id)}`);
  return {
    _id: id,
    authorId: new ObjectId("000000000000000000000000"),
    authorName: typeof npp.name === "string" ? npp.name : "Representative",
    authorParty: typeof npp.party === "string" ? npp.party : undefined,
    isSystem: true,
    category: plan.category,
    title: plan.title,
    content: plan.content,
    newsKind: "report",
    sourceName: "The Terena Chronicle",
    eventRefs: [plan.eventRef],
    reactions: { agree: 0, disagree: 0 },
    replyCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function stableCommunicationPostId(seed: string): ObjectId {
  return stableObjectId(seed);
}
