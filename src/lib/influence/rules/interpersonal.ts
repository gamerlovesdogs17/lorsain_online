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

export interface InterpersonalMemory {
  receiptId: string;
  ownerCharacterId: string;
  nppId: string;
  turn: number;
  expiresAfterTurn: number;
  kind: "interaction" | "commitment_fulfilled" | "commitment_breached";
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
