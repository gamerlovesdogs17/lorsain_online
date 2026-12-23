import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import type { CountryId } from "@/lib/constants/countries";
import { nppsCollection } from "@/lib/db/repositories/npps";
import {
  planNpcRelationshipAction,
  relationshipMemorySummary,
  type NpcMemoryEntry,
} from "./npcRelationshipRules";

export interface NpcRelationshipHostInput {
  now: Date;
  currentTurn: number;
  countryScope?: readonly CountryId[];
  maxNpps?: number;
  cadenceTurns?: number;
}

export interface NpcRelationshipHostResult {
  sampled: number;
  alliances: number;
  commitments: number;
  rivalries: number;
  skipped: number;
}

const MEMORY_LIMIT = 16;
const ACTIVITY_LIMIT = 12;

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stableHash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

function isSampledTurn(nppId: string, currentTurn: number, cadence: number): boolean {
  return currentTurn >= 0 && stableHash(nppId) % cadence === currentTurn % cadence;
}

function profileWithMemories(
  profile: unknown,
  entry: NpcMemoryEntry
): { memories: NpcMemoryEntry[]; recentActivities: NpcMemoryEntry[] } {
  const raw = (profile ?? {}) as {
    memories?: unknown;
    recentActivities?: unknown;
  };
  const memories = Array.isArray(raw.memories)
    ? (raw.memories.filter((item): item is NpcMemoryEntry =>
        Boolean(item && typeof item === "object")
      ) as NpcMemoryEntry[])
    : [];
  const recent = Array.isArray(raw.recentActivities)
    ? (raw.recentActivities.filter((item): item is NpcMemoryEntry =>
        Boolean(item && typeof item === "object")
      ) as NpcMemoryEntry[])
    : [];
  return {
    memories: [...memories, entry].slice(-MEMORY_LIMIT),
    recentActivities: [...recent, entry].slice(-ACTIVITY_LIMIT),
  };
}

interface PeerRow {
  id: string;
  name: string;
  party: string;
  economic: number;
  social: number;
  favorability: number;
  politicalInfluence: number;
  policyPriorities: string[];
}

export async function processNpcPoliticalRelationships(
  db: Db,
  input: NpcRelationshipHostInput
): Promise<NpcRelationshipHostResult> {
  const result: NpcRelationshipHostResult = {
    sampled: 0,
    alliances: 0,
    commitments: 0,
    rivalries: 0,
    skipped: 0,
  };
  const cadence = Math.max(1, Math.floor(input.cadenceTurns ?? 12));
  const filter: Record<string, unknown> = { retiredAt: null };
  if (input.countryScope && input.countryScope.length > 0) {
    filter.countryId = { $in: [...input.countryScope] };
  }
  const rows = await nppsCollection<Document>(db)
    .find(filter, {
      projection: {
        _id: 1,
        name: 1,
        countryId: 1,
        party: 1,
        homeState: 1,
        sequentialId: 1,
        personality: 1,
        politicalProfile: 1,
        favorability: 1,
        politicalInfluence: 1,
        "policies.economic": 1,
        "policies.social": 1,
      },
    })
    .limit(Math.max(1, Math.min(input.maxNpps ?? 300, 1000)))
    .toArray();
  if (rows.length === 0) return result;

  const byCountry = new Map<string, Document[]>();
  for (const row of rows) {
    const country = typeof row.countryId === "string" ? row.countryId : "US";
    const list = byCountry.get(country) ?? [];
    list.push(row);
    byCountry.set(country, list);
  }

  const ops: AnyBulkWriteOperation<Document>[] = [];
  const updatedProfiles = new Map<
    string,
    { memories: NpcMemoryEntry[]; recentActivities: NpcMemoryEntry[] }
  >();
  for (const countryRows of byCountry.values()) {
    if (countryRows.length < 2) continue;
    const ordered = [...countryRows].sort((a, b) => {
      const aSeq = finite(a.sequentialId, Number.MAX_SAFE_INTEGER);
      const bSeq = finite(b.sequentialId, Number.MAX_SAFE_INTEGER);
      return aSeq - bSeq || String(a._id).localeCompare(String(b._id));
    });
    const peerRows: PeerRow[] = ordered.map((row) => {
      const profile = (row.politicalProfile ?? {}) as { policyPriorities?: unknown };
      const policies = (row.policies ?? {}) as { economic?: number; social?: number };
      return {
        id: String(row._id),
        name: typeof row.name === "string" ? row.name : "Politician",
        party: typeof row.party === "string" ? row.party : "independent",
        economic: finite(policies.economic),
        social: finite(policies.social),
        favorability: finite(row.favorability, 50),
        politicalInfluence: finite(row.politicalInfluence),
        policyPriorities: Array.isArray(profile.policyPriorities)
          ? profile.policyPriorities.filter((item): item is string => typeof item === "string")
          : [],
      };
    });

    for (let index = 0; index < ordered.length; index++) {
      const row = ordered[index];
      const id = String(row._id);
      if (!isSampledTurn(id, input.currentTurn, cadence)) continue;
      result.sampled++;
      const self = peerRows[index];
      const seed = stableHash(`${id}:${input.currentTurn}`);
      const peerIndex = (index + 1 + (seed % (peerRows.length - 1))) % peerRows.length;
      const peer = peerRows[peerIndex === index ? (index + 1) % peerRows.length : peerIndex];
      const profile = (row.politicalProfile ?? {}) as {
        policyPriorities?: unknown;
        strategicPreference?: unknown;
        memories?: unknown;
        recentActivities?: unknown;
      };
      const personality = (row.personality ?? {}) as {
        loyalty?: number;
        ambition?: number;
        stubbornness?: number;
      };
      const currentProfile = updatedProfiles.get(id) ?? {
        memories: Array.isArray(profile.memories) ? (profile.memories as NpcMemoryEntry[]) : [],
        recentActivities: Array.isArray(profile.recentActivities)
          ? (profile.recentActivities as NpcMemoryEntry[])
          : [],
      };
      const plan = planNpcRelationshipAction({
        currentTurn: input.currentTurn,
        self: {
          id,
          name: self.name,
          party: self.party,
          economic: self.economic,
          social: self.social,
          favorability: self.favorability,
          politicalInfluence: self.politicalInfluence,
          personality: {
            loyalty: finite(personality.loyalty, 50),
            ambition: finite(personality.ambition, 50),
            stubbornness: finite(personality.stubbornness, 50),
          },
          strategicPreference:
            typeof profile.strategicPreference === "string"
              ? profile.strategicPreference
              : undefined,
          policyPriorities: self.policyPriorities,
          memories: currentProfile.memories,
        },
        peer: {
          id: peer.id,
          name: peer.name,
          party: peer.party,
          economic: peer.economic,
          social: peer.social,
          favorability: peer.favorability,
          politicalInfluence: peer.politicalInfluence,
          policyPriorities: peer.policyPriorities,
        },
      });
      if (plan.action === "none" || !plan.summary || !plan.memoryKind) {
        result.skipped++;
        continue;
      }
      const selfEntry: NpcMemoryEntry = {
        turn: input.currentTurn,
        kind: plan.memoryKind,
        summary: plan.summary,
        actorId: peer.id,
      };
      const peerSelf = peerRows[peerIndex] ?? self;
      const reciprocalSummary = relationshipMemorySummary(
        plan.action,
        id,
        typeof row.name === "string" ? row.name : peerSelf.name
      );
      const peerProfile = (ordered.find((candidate) => String(candidate._id) === peer.id)
        ?.politicalProfile ?? {}) as { memories?: unknown; recentActivities?: unknown };
      const peerCurrent = updatedProfiles.get(peer.id) ?? {
        memories: Array.isArray(peerProfile.memories)
          ? (peerProfile.memories as NpcMemoryEntry[])
          : [],
        recentActivities: Array.isArray(peerProfile.recentActivities)
          ? (peerProfile.recentActivities as NpcMemoryEntry[])
          : [],
      };
      const peerEntry: NpcMemoryEntry = {
        turn: input.currentTurn,
        kind: plan.memoryKind,
        summary: reciprocalSummary,
        actorId: id,
      };
      const nextSelf = profileWithMemories(
        { memories: currentProfile.memories, recentActivities: currentProfile.recentActivities },
        selfEntry
      );
      const nextPeer = profileWithMemories(
        { memories: peerCurrent.memories, recentActivities: peerCurrent.recentActivities },
        peerEntry
      );
      updatedProfiles.set(id, nextSelf);
      updatedProfiles.set(peer.id, nextPeer);
      ops.push({
        updateOne: {
          filter: { _id: row._id },
          update: {
            $set: {
              "politicalProfile.memories": nextSelf.memories,
              "politicalProfile.recentActivities": nextSelf.recentActivities,
              updatedAt: input.now,
            },
          },
        },
      });
      ops.push({
        updateOne: {
          filter: { _id: new ObjectId(peer.id) },
          update: {
            $set: {
              "politicalProfile.memories": nextPeer.memories,
              "politicalProfile.recentActivities": nextPeer.recentActivities,
              updatedAt: input.now,
            },
          },
        },
      });
      if (plan.action === "alliance") result.alliances++;
      else if (plan.action === "commitment") result.commitments++;
      else result.rivalries++;
    }
  }
  if (ops.length > 0) await nppsCollection<Document>(db).bulkWrite(ops, { ordered: false });
  return result;
}
