export type NpcRelationshipAction = "alliance" | "commitment" | "rivalry" | "none";

export interface NpcMemoryEntry {
  turn?: number;
  kind?: string;
  summary?: string;
  actorId?: string;
  candidateId?: string;
  electionId?: string;
}

export interface NpcRelationshipSelf {
  id: string;
  name: string;
  party: string;
  economic: number;
  social: number;
  favorability: number;
  politicalInfluence: number;
  personality: { loyalty: number; ambition: number; stubbornness: number };
  strategicPreference?: string;
  policyPriorities?: readonly string[];
  memories?: readonly NpcMemoryEntry[];
}

export interface NpcRelationshipPeer {
  id: string;
  name: string;
  party: string;
  economic: number;
  social: number;
  favorability: number;
  politicalInfluence: number;
  policyPriorities?: readonly string[];
}

export interface NpcRelationshipInput {
  self: NpcRelationshipSelf;
  peer: NpcRelationshipPeer;
  currentTurn: number;
  cooldownTurns?: number;
}

export interface NpcRelationshipPlan {
  action: NpcRelationshipAction;
  score: number;
  reason: string;
  summary?: string;
  memoryKind?: "leadership_endorsement" | "commitment_offer" | "policy_advocacy";
}

const RELATION_PREFIX = "npc-rel:";

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function relationshipMemorySummary(
  action: Exclude<NpcRelationshipAction, "none">,
  counterpartId: string,
  counterpartName: string
): string {
  const text =
    action === "alliance"
      ? `Backed an alliance with ${counterpartName}.`
      : action === "commitment"
        ? `Offered a policy commitment to ${counterpartName}.`
        : `Opened a rivalry with ${counterpartName}.`;
  return `${RELATION_PREFIX}${action}:${counterpartId}|${text}`;
}

export interface ParsedRelationshipMemory {
  action: Exclude<NpcRelationshipAction, "none">;
  counterpartId: string;
  turn: number | null;
}

export function parseRelationshipMemory(entry: NpcMemoryEntry): ParsedRelationshipMemory | null {
  if (typeof entry.summary !== "string" || !entry.summary.startsWith(RELATION_PREFIX)) return null;
  const body = entry.summary.slice(RELATION_PREFIX.length);
  const splitAt = body.indexOf("|");
  if (splitAt < 0) return null;
  const [action, counterpartId] = body.slice(0, splitAt).split(":");
  if (action !== "alliance" && action !== "commitment" && action !== "rivalry") return null;
  if (!counterpartId) return null;
  return {
    action,
    counterpartId,
    turn: typeof entry.turn === "number" && Number.isFinite(entry.turn) ? entry.turn : null,
  };
}

export function relationshipScoreWith(
  memories: readonly NpcMemoryEntry[] | undefined,
  counterpartId: string
): {
  score: number;
  lastTurn: number | null;
  alliance: number;
  commitment: number;
  rivalry: number;
} {
  let alliance = 0;
  let commitment = 0;
  let rivalry = 0;
  let lastTurn: number | null = null;
  for (const entry of memories ?? []) {
    const parsed = parseRelationshipMemory(entry);
    if (!parsed || parsed.counterpartId !== counterpartId) continue;
    if (parsed.action === "alliance") alliance++;
    else if (parsed.action === "commitment") commitment++;
    else rivalry++;
    if (parsed.turn != null && (lastTurn == null || parsed.turn > lastTurn)) lastTurn = parsed.turn;
  }
  const raw = alliance * 0.45 + commitment * 0.25 - rivalry * 0.5;
  return { score: clamp(raw, -1, 1), lastTurn, alliance, commitment, rivalry };
}

function ideologicalProximity(
  a: { economic: number; social: number },
  b: { economic: number; social: number }
): number {
  const distance =
    (Math.abs(clamp(finite(a.economic), -5, 5) - clamp(finite(b.economic), -5, 5)) +
      Math.abs(clamp(finite(a.social), -5, 5) - clamp(finite(b.social), -5, 5))) /
    10;
  return clamp(1 - distance, 0, 1);
}

function priorityOverlap(a?: readonly string[], b?: readonly string[]): number {
  if (!a?.length || !b?.length) return 0;
  const setB = new Set(b);
  const shared = a.filter((item) => setB.has(item)).length;
  return shared / Math.max(a.length, b.length);
}

export function planNpcRelationshipAction(input: NpcRelationshipInput): NpcRelationshipPlan {
  const self = input.self;
  const peer = input.peer;
  if (!self.id || !peer.id || self.id === peer.id) {
    return { action: "none", score: 0, reason: "No peer selected" };
  }
  const prior = relationshipScoreWith(self.memories, peer.id);
  const cooldown = Math.max(1, input.cooldownTurns ?? 12);
  if (prior.lastTurn != null && input.currentTurn - prior.lastTurn < cooldown) {
    return { action: "none", score: prior.score, reason: "Relationship cooldown" };
  }
  const proximity = ideologicalProximity(self, peer);
  const sameParty = self.party !== "" && self.party === peer.party;
  const overlap = priorityOverlap(self.policyPriorities, peer.policyPriorities);
  const favorability =
    (clamp(finite(self.favorability, 50), 0, 100) + clamp(finite(peer.favorability, 50), 0, 100)) /
    200;
  const influence =
    (clamp(finite(self.politicalInfluence), 0, 100) +
      clamp(finite(peer.politicalInfluence), 0, 100)) /
    200;
  const loyalty = clamp(finite(self.personality.loyalty, 50), 0, 100);
  const ambition = clamp(finite(self.personality.ambition, 50), 0, 100);
  const stubbornness = clamp(finite(self.personality.stubbornness, 50), 0, 100);
  const base =
    0.4 * proximity +
    0.12 * (sameParty ? 1 : 0) +
    0.14 * overlap +
    0.16 * favorability +
    0.1 * influence +
    0.08 * (self.strategicPreference === "coalition_builder" ? 1 : 0) +
    prior.score;
  const score = Math.round(clamp(base, -1, 1) * 100) / 100;

  if (score >= 0.62 && loyalty >= 40 && prior.alliance === 0) {
    return {
      action: "alliance",
      score,
      reason: "Close policy fit and working relationship",
      summary: relationshipMemorySummary("alliance", peer.id, peer.name),
      memoryKind: "leadership_endorsement",
    };
  }
  if (score >= 0.48 && (ambition >= 55 || overlap >= 0.5) && prior.commitment === 0) {
    return {
      action: "commitment",
      score,
      reason: "Shared priorities support a policy commitment",
      summary: relationshipMemorySummary("commitment", peer.id, peer.name),
      memoryKind: "commitment_offer",
    };
  }
  if (score <= 0.28 && prior.rivalry === 0 && (stubbornness >= 55 || ambition >= 60)) {
    return {
      action: "rivalry",
      score,
      reason: "Policy distance supports open rivalry",
      summary: relationshipMemorySummary("rivalry", peer.id, peer.name),
      memoryKind: "policy_advocacy",
    };
  }
  return { action: "none", score, reason: "Relationship already balanced" };
}
