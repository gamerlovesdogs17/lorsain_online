export interface PoliticalObservation {
  player: number | null;
  npc: number | null;
  weight: number;
}

/** Unobserved positions contribute uncertainty rather than inferred moderation. */
export function observedPoliticalAgreement(observations: readonly PoliticalObservation[]) {
  let knownWeight = 0,
    totalWeight = 0,
    agreement = 0;
  for (const observation of observations) {
    if (!Number.isFinite(observation.weight) || observation.weight < 0)
      throw new Error("Invalid political observation weight");
    totalWeight += observation.weight;
    if (
      ![observation.player, observation.npc].every(
        (value) => value === null || (Number.isFinite(value) && value >= -5 && value <= 5)
      )
    )
      throw new Error("Political observations require native policy positions");
    if (observation.player === null || observation.npc === null) continue;
    knownWeight += observation.weight;
    agreement += observation.weight * (1 - Math.abs(observation.player - observation.npc) / 10);
  }
  if (![agreement, totalWeight, knownWeight].every(Number.isFinite))
    throw new Error("Political observation weights overflow");
  return {
    agreement: knownWeight > 0 ? agreement / knownWeight : null,
    observedShare: totalWeight > 0 ? knownWeight / totalWeight : 0,
  };
}

export interface InterpersonalScoreUpdate {
  action: string;
  relationshipDelta: number;
  currentTrust: number | null;
  currentAffinity: number | null;
  turn: number;
  lastTurn: number | null;
}

/** Derived private trust and affinity stay bounded, slow to decay and separate from public score. */
export function updateInterpersonalScores(input: InterpersonalScoreUpdate) {
  if (
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1 ||
    (input.lastTurn !== null &&
      (!Number.isSafeInteger(input.lastTurn) || input.lastTurn > input.turn)) ||
    !Number.isFinite(input.relationshipDelta)
  )
    throw new Error("Invalid interpersonal score context");
  const clamp = (value: number) => Math.max(-100, Math.min(100, Math.round(value)));
  const elapsed = input.lastTurn === null ? 0 : input.turn - input.lastTurn;
  const decay = elapsed > 0 ? Math.floor(elapsed / 12) : 0;
  const towardZero = (value: number) =>
    value > 0 ? Math.max(0, value - decay) : Math.min(0, value + decay);
  const trust = towardZero(input.currentTrust ?? 0);
  const affinity = towardZero(input.currentAffinity ?? 0);
  const delta = input.relationshipDelta;
  const sign = Math.sign(delta);
  const trustDelta = sign * Math.max(1, Math.round(Math.abs(delta) * 0.6));
  const affinityDelta = sign * Math.max(1, Math.round(Math.abs(delta) * 0.5));
  return {
    trust: clamp(trust + trustDelta),
    affinity: clamp(affinity + affinityDelta),
  };
}

export interface InterpersonalMemory {
  receiptId: string;
  ownerCharacterId: string;
  nppId: string;
  turn: number;
  expiresAfterTurn: number;
  kind: "interaction" | "commitment_fulfilled" | "commitment_breached";
}

export const INTERPERSONAL_COMMITMENT_KINDS = [
  "meeting_followup",
  "policy_consultation",
  "campaign_support",
  "constituency_service",
  "leadership_support",
  "legislative_support",
  "party_organizing",
  "constituency_activity",
] as const;
export type InterpersonalCommitmentKind = (typeof INTERPERSONAL_COMMITMENT_KINDS)[number];
export type InterpersonalCommitmentStatus =
  "offered" | "accepted" | "refused" | "fulfilled" | "breached" | "withdrawn";

export interface InterpersonalCommitment {
  id: string;
  ownerCharacterId: string;
  nppId: string;
  kind: InterpersonalCommitmentKind;
  terms: string;
  initiatedBy?: "player" | "npp";
  status: InterpersonalCommitmentStatus;
  offeredTurn: number;
  dueTurn: number;
  respondedTurn?: number;
  resolvedTurn?: number;
}

const COMMITMENT_LIMIT = 24;
const ACTIVE_COMMITMENT_LIMIT = 4;
const COMMITMENT_WINDOW = 12;

function validateCommitments(
  commitments: readonly InterpersonalCommitment[],
  ownerCharacterId: string,
  nppId: string
) {
  if (!ownerCharacterId || !nppId) throw new Error("Invalid interpersonal commitment owner");
  if (commitments.some((row) => row.ownerCharacterId !== ownerCharacterId || row.nppId !== nppId))
    throw new Error("Interpersonal commitment ownership changed");
  if (new Set(commitments.map((row) => row.id)).size !== commitments.length)
    throw new Error("Duplicate interpersonal commitment id");
}

export function offerInterpersonalCommitment(input: {
  commitments: readonly InterpersonalCommitment[];
  id: string;
  ownerCharacterId: string;
  nppId: string;
  kind: InterpersonalCommitmentKind;
  terms: string;
  turn: number;
  dueTurn: number;
  initiatedBy?: "player" | "npp";
}):
  | { ok: true; commitment: InterpersonalCommitment; commitments: InterpersonalCommitment[] }
  | { ok: false; error: string } {
  validateCommitments(input.commitments, input.ownerCharacterId, input.nppId);
  if (!input.id || input.id.length > 80) return { ok: false, error: "Invalid commitment id" };
  if (input.commitments.some((row) => row.id === input.id))
    return { ok: false, error: "Commitment id already exists" };
  if (!Number.isSafeInteger(input.turn) || input.turn < 1)
    return { ok: false, error: "Invalid turn" };
  if (
    !Number.isSafeInteger(input.dueTurn) ||
    input.dueTurn <= input.turn ||
    input.dueTurn > input.turn + COMMITMENT_WINDOW
  )
    return { ok: false, error: "Commitment due turn is outside the allowed window" };
  const terms = input.terms.trim();
  if (!terms || terms.length > 280)
    return { ok: false, error: "Commitment terms must be 1 to 280 characters" };
  if (!INTERPERSONAL_COMMITMENT_KINDS.includes(input.kind))
    return { ok: false, error: "Unknown commitment kind" };
  if (
    input.commitments.filter((row) => row.status === "offered" || row.status === "accepted")
      .length >= ACTIVE_COMMITMENT_LIMIT
  )
    return { ok: false, error: "Too many active commitments with this politician" };
  const commitment: InterpersonalCommitment = {
    id: input.id,
    ownerCharacterId: input.ownerCharacterId,
    nppId: input.nppId,
    kind: input.kind,
    terms,
    ...(input.initiatedBy ? { initiatedBy: input.initiatedBy } : {}),
    status: "offered",
    offeredTurn: input.turn,
    dueTurn: input.dueTurn,
  };
  return {
    ok: true,
    commitment,
    commitments: [...input.commitments, commitment].slice(-COMMITMENT_LIMIT),
  };
}

export function respondInterpersonalCommitment(input: {
  commitments: readonly InterpersonalCommitment[];
  id: string;
  ownerCharacterId: string;
  nppId: string;
  accept: boolean;
  turn: number;
}):
  | { ok: true; commitment: InterpersonalCommitment; commitments: InterpersonalCommitment[] }
  | { ok: false; error: string } {
  validateCommitments(input.commitments, input.ownerCharacterId, input.nppId);
  const current = input.commitments.find((row) => row.id === input.id);
  if (!current) return { ok: false, error: "Commitment not found" };
  if (current.status !== "offered")
    return { ok: false, error: "Commitment is not awaiting a response" };
  if (!Number.isSafeInteger(input.turn) || input.turn < current.offeredTurn)
    return { ok: false, error: "Invalid response turn" };
  const commitment: InterpersonalCommitment = {
    ...current,
    status: input.accept ? "accepted" : "refused",
    respondedTurn: input.turn,
  };
  return {
    ok: true,
    commitment,
    commitments: input.commitments.map((row) => (row.id === input.id ? commitment : row)),
  };
}

export function resolveInterpersonalCommitment(input: {
  commitments: readonly InterpersonalCommitment[];
  id: string;
  ownerCharacterId: string;
  nppId: string;
  fulfilled: boolean;
  turn: number;
}):
  | {
      ok: true;
      commitment: InterpersonalCommitment;
      commitments: InterpersonalCommitment[];
      scoreDelta: { trust: number; affinity: number };
      memoryKind: "commitment_fulfilled" | "commitment_breached";
    }
  | { ok: false; error: string } {
  validateCommitments(input.commitments, input.ownerCharacterId, input.nppId);
  const current = input.commitments.find((row) => row.id === input.id);
  if (!current) return { ok: false, error: "Commitment not found" };
  if (current.status !== "accepted") return { ok: false, error: "Commitment is not active" };
  if (
    !Number.isSafeInteger(input.turn) ||
    input.turn < (current.respondedTurn ?? current.offeredTurn)
  )
    return { ok: false, error: "Invalid resolution turn" };
  const memoryKind = input.fulfilled ? "commitment_fulfilled" : "commitment_breached";
  const commitment: InterpersonalCommitment = {
    ...current,
    status: input.fulfilled ? "fulfilled" : "breached",
    resolvedTurn: input.turn,
  };
  return {
    ok: true,
    commitment,
    commitments: input.commitments.map((row) => (row.id === input.id ? commitment : row)),
    scoreDelta: input.fulfilled ? { trust: 2, affinity: 1 } : { trust: -4, affinity: -3 },
    memoryKind,
  };
}

/** A player or NPC can withdraw an open or accepted commitment before it resolves. */
export function withdrawInterpersonalCommitment(input: {
  commitments: readonly InterpersonalCommitment[];
  id: string;
  ownerCharacterId: string;
  nppId: string;
  turn: number;
}):
  | { ok: true; commitment: InterpersonalCommitment; commitments: InterpersonalCommitment[] }
  | { ok: false; error: string } {
  validateCommitments(input.commitments, input.ownerCharacterId, input.nppId);
  const current = input.commitments.find((row) => row.id === input.id);
  if (!current) return { ok: false, error: "Commitment not found" };
  if (current.status !== "offered" && current.status !== "accepted")
    return { ok: false, error: "Only an open or accepted commitment can be withdrawn" };
  if (!Number.isSafeInteger(input.turn) || input.turn < current.offeredTurn)
    return { ok: false, error: "Invalid withdrawal turn" };
  const commitment: InterpersonalCommitment = {
    ...current,
    status: "withdrawn",
    resolvedTurn: input.turn,
  };
  return {
    ok: true,
    commitment,
    commitments: input.commitments.map((row) => (row.id === input.id ? commitment : row)),
  };
}

/** Accepted commitments that pass their due turn are breaches, never silent expiry. */
export function advanceInterpersonalCommitments(input: {
  commitments: readonly InterpersonalCommitment[];
  ownerCharacterId: string;
  nppId: string;
  turn: number;
}) {
  validateCommitments(input.commitments, input.ownerCharacterId, input.nppId);
  if (!Number.isSafeInteger(input.turn) || input.turn < 1) throw new Error("Invalid turn");
  const breachedIds: string[] = [];
  const commitments = input.commitments.map((row) => {
    if (row.status !== "accepted" || row.dueTurn >= input.turn) return row;
    breachedIds.push(row.id);
    return { ...row, status: "breached" as const, resolvedTurn: row.dueTurn };
  });
  return {
    commitments,
    breachedIds,
    scoreDelta: { trust: -4 * breachedIds.length, affinity: -3 * breachedIds.length },
  };
}

/** The native attempt ledger owns replay; this bounded view is never its replacement. */
export function rememberInterpersonalEvent(input: {
  ownerCharacterId: string;
  nppId: string;
  turn: number;
  memoryLimit: number;
  memories: readonly InterpersonalMemory[];
  event: InterpersonalMemory;
  alreadyApplied: boolean;
}) {
  if (
    !input.ownerCharacterId ||
    !input.nppId ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1 ||
    !Number.isSafeInteger(input.memoryLimit) ||
    input.memoryLimit < 1
  )
    throw new Error("Invalid native interpersonal context");
  const owned = (memory: InterpersonalMemory) =>
    memory.ownerCharacterId === input.ownerCharacterId && memory.nppId === input.nppId;
  if (!owned(input.event) || input.memories.some((memory) => !owned(memory)))
    throw new Error("Interpersonal memory ownership changed");
  if (
    input.memories.some(
      (memory) =>
        !memory.receiptId ||
        !Number.isSafeInteger(memory.turn) ||
        memory.turn < 1 ||
        memory.turn > input.turn ||
        !Number.isSafeInteger(memory.expiresAfterTurn) ||
        memory.expiresAfterTurn < memory.turn
    )
  )
    throw new Error("Invalid prior interpersonal memory");
  if (
    !input.event.receiptId ||
    input.event.turn !== input.turn ||
    !Number.isSafeInteger(input.event.expiresAfterTurn) ||
    input.event.expiresAfterTurn < input.turn
  )
    throw new Error("Invalid interpersonal event receipt");
  const memories = input.memories.filter((memory) => memory.expiresAfterTurn >= input.turn);
  if (input.alreadyApplied || memories.some((memory) => memory.receiptId === input.event.receiptId))
    return { applied: false, memories: memories.slice(-input.memoryLimit) };
  return { applied: true, memories: [...memories, { ...input.event }].slice(-input.memoryLimit) };
}
