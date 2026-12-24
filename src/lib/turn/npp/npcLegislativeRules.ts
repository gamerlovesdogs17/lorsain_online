import { platformStance, type BillSignal } from "@/lib/countries/ter/politics/rules";

export type NpcWhipChoice = "support" | "oppose" | "abstain";

export interface NpcWhipRecommendationInput {
  platform: Readonly<Record<string, number>>;
  signal: BillSignal | null;
  institutionalLoyalty: number;
  stubbornness: number;
  existing?: NpcWhipChoice | null;
  partyId?: string | null;
  coalitionPartners?: readonly string[];
}

export interface NpcWhipRecommendationPlan {
  recommendation: NpcWhipChoice;
  changed: boolean;
  alignment: number;
  strength: number;
  reason: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function planNpcWhipRecommendation(
  input: NpcWhipRecommendationInput
): NpcWhipRecommendationPlan {
  if (input.partyId && input.coalitionPartners?.includes(input.partyId)) {
    return {
      recommendation: "support",
      changed: (input.existing ?? null) !== "support",
      alignment: 1,
      strength: 1,
      reason: "Coalition partner on the bill",
    };
  }
  if (!input.signal) {
    return {
      recommendation: "abstain",
      changed: input.existing != null && input.existing !== "abstain",
      alignment: 0,
      strength: 0,
      reason: "No clear policy signal",
    };
  }
  const stance = platformStance({ ...input.platform }, input.signal);
  const loyalty = clamp(finite(input.institutionalLoyalty, 50), 0, 100);
  const stubbornness = clamp(finite(input.stubbornness, 50), 0, 100);
  const discipline = loyalty / 100;
  const threshold = 0.12 + (1 - discipline) * 0.15 + (stubbornness / 100) * 0.05;
  const recommendation: NpcWhipChoice =
    stance.alignment > threshold ? "support" : stance.alignment < -threshold ? "oppose" : "abstain";
  return {
    recommendation,
    changed: (input.existing ?? null) !== recommendation,
    alignment: stance.alignment,
    strength: stance.strength,
    reason:
      recommendation === "abstain"
        ? "Party position is not strong enough for a whip"
        : `Party platform ${recommendation}s the bill`,
  };
}
