export type NpcCoalitionAmendmentConcern = "cost" | "scope" | "review";

export interface CoalitionPolicyOptionLike {
  id?: unknown;
  name?: unknown;
  explanation?: unknown;
  effectDirection?: unknown;
  economic?: unknown;
  social?: unknown;
}

export interface CoalitionProvisionAmendmentPlan {
  provisionIndex: number;
  legislationTypeId: string;
  from: {
    optionId: string;
    name: string;
    explanation?: string;
    effectDirection: number;
    economic: number;
    social: number;
  };
  to: {
    optionId: string;
    name: string;
    explanation?: string;
    effectDirection: number;
    economic: number;
    social: number;
  };
}

function finiteNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function optionSnapshot(
  option: CoalitionPolicyOptionLike,
  optionId: string
): CoalitionProvisionAmendmentPlan["from"] {
  const name =
    typeof option.name === "string" && option.name.trim() ? option.name.trim() : optionId;
  return {
    optionId,
    name,
    ...(typeof option.explanation === "string" && option.explanation.trim()
      ? { explanation: option.explanation.trim() }
      : {}),
    effectDirection: finiteNumber(option.effectDirection),
    economic: finiteNumber(option.economic),
    social: finiteNumber(option.social),
  };
}

/** A smaller absolute policy signal is a more moderate rung on an authored ladder. */
function optionIntensity(option: CoalitionPolicyOptionLike): number {
  return (
    Math.abs(finiteNumber(option.economic)) +
    Math.abs(finiteNumber(option.social)) +
    Math.abs(finiteNumber(option.effectDirection))
  );
}

/**
 * Pick a compatible, more moderate policy option for a coalition amendment.
 * Review-only concerns and non-ladder provisions keep their provisions.
 */
export function planNpcCoalitionProvisionAmendment(input: {
  concern: NpcCoalitionAmendmentConcern;
  provisions: readonly unknown[] | undefined;
  optionsByTypeId: Record<string, readonly CoalitionPolicyOptionLike[] | undefined>;
}): CoalitionProvisionAmendmentPlan | null {
  if (input.concern === "review") return null;
  const provisions = input.provisions ?? [];
  for (let index = 0; index < provisions.length; index++) {
    const raw = provisions[index];
    if (!raw || typeof raw !== "object") continue;
    const provision = raw as Record<string, unknown>;
    if (provision.type != null && provision.type !== "policy") continue;
    if (provision.proposedRate != null) continue;
    const legislationTypeId =
      typeof provision.legislationTypeId === "string" ? provision.legislationTypeId : "";
    const currentOptionId =
      typeof provision.policyOptionId === "string" ? provision.policyOptionId : "";
    if (!legislationTypeId || !currentOptionId || currentOptionId.startsWith("rate:")) continue;
    const options = (input.optionsByTypeId[legislationTypeId] ?? []).filter(
      (option): option is CoalitionPolicyOptionLike & { id: string } =>
        Boolean(option) && typeof option === "object" && typeof option.id === "string"
    );
    if (options.length < 2) continue;
    const currentIndex = options.findIndex((option) => option.id === currentOptionId);
    if (currentIndex < 0) continue;
    const current = options[currentIndex]!;
    const intensity = optionIntensity(current);
    const currentLawId =
      typeof provision.currentPolicyOptionIdSnapshot === "string"
        ? provision.currentPolicyOptionIdSnapshot
        : null;
    const candidates = options
      .map((option, optionIndex) => ({
        option,
        optionIndex,
        intensity: optionIntensity(option),
      }))
      .filter(
        (row) =>
          row.option.id !== currentOptionId &&
          row.option.id !== currentLawId &&
          row.intensity < intensity
      )
      .sort(
        (a, b) =>
          b.intensity - a.intensity ||
          Math.abs(a.optionIndex - currentIndex) - Math.abs(b.optionIndex - currentIndex) ||
          a.optionIndex - b.optionIndex
      );
    const target = candidates[0];
    if (!target) continue;
    return {
      provisionIndex: index,
      legislationTypeId,
      from: optionSnapshot(current, currentOptionId),
      to: optionSnapshot(target.option, target.option.id),
    };
  }
  return null;
}
