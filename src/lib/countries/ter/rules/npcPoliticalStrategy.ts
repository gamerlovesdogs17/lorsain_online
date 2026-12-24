import {
  platformAxisVector,
  platformStance,
  type BillSignal,
  type PlatformPositions,
} from "@/lib/countries/ter/politics/rules";

const NON_PARTY_IDS = new Set(["independent", "nonpartisan"]);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function shortText(value: string, max: number): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 3).trimEnd()}...`;
}

/** Native axis projection of a stored party platform, or null without positions. */
export function terenaPlatformAxis(
  positions: Readonly<Record<string, number>> | null | undefined
): { economic: number; social: number } | null {
  if (!positions || Object.keys(positions).length === 0) return null;
  const axis = platformAxisVector(positions);
  return {
    economic: Math.round(clamp(axis.economic, -5, 5) * 100) / 100,
    social: Math.round(clamp(axis.social, -5, 5) * 100) / 100,
  };
}

/** Compatibility of two platforms, -1 (opposed) to 1 (aligned). */
export function terenaPlatformCompatibility(
  a: Readonly<Record<string, number>> | null | undefined,
  b: Readonly<Record<string, number>> | null | undefined
): number {
  const left = terenaPlatformAxis(a);
  const right = terenaPlatformAxis(b);
  if (!left || !right) return 0;
  const leftMagnitude = Math.hypot(left.economic, left.social);
  const rightMagnitude = Math.hypot(right.economic, right.social);
  if (leftMagnitude < 0.01 || rightMagnitude < 0.01) return 0;
  const dot =
    (left.economic * right.economic + left.social * right.social) /
    (leftMagnitude * rightMagnitude);
  return Math.round(clamp(dot, -1, 1) * 100) / 100;
}

export interface NpcPresidentialDecisionInput {
  billTitle: string;
  platform: PlatformPositions;
  signal: BillSignal | null;
  votesFor: number;
  votesAgainst: number;
  totalSeats: number;
  overrideFraction: number;
  approval: number;
  stubbornness: number;
}

export interface NpcPresidentialDecisionPlan {
  decision: "sign" | "veto";
  alignment: number;
  overrideRisk: boolean;
  reason: string;
  vetoMessage?: string;
}

/**
 * Bounded NPC presidential decision on an enrolled bill. A bill without a
 * clear platform conflict is signed. A conflict leads to a veto only when the
 * Assembly is short of the override threshold or the President has enough
 * approval and resolve to accept a fight.
 */
export function planNpcPresidentialDecision(
  input: NpcPresidentialDecisionInput
): NpcPresidentialDecisionPlan {
  const totalSeats = Math.max(0, Math.floor(finite(input.totalSeats)));
  const votesFor = Math.max(0, finite(input.votesFor));
  const votesAgainst = Math.max(0, finite(input.votesAgainst));
  const fraction = clamp(finite(input.overrideFraction, 2 / 3), 0.5, 1);
  const overrideSeats = Math.ceil(fraction * totalSeats);
  const overrideRisk = totalSeats > 0 && votesFor >= overrideSeats;
  const stance = input.signal ? platformStance(input.platform, input.signal) : null;
  const alignment = stance?.alignment ?? 0;
  if (!input.signal || alignment >= -0.12) {
    return {
      decision: "sign",
      alignment,
      overrideRisk,
      reason: input.signal
        ? "The bill does not conflict with the governing platform."
        : "The bill carries no clear policy signal.",
    };
  }
  const approval = clamp(finite(input.approval, 50), 0, 100);
  const stubbornness = clamp(finite(input.stubbornness, 50), 0, 100);
  const vetoScore =
    -alignment * 100 + (approval - 50) * 0.4 + (stubbornness - 50) * 0.3 - (overrideRisk ? 25 : 0);
  if (vetoScore < 15) {
    return {
      decision: "sign",
      alignment,
      overrideRisk,
      reason: "Opposition is not strong enough to justify a veto fight.",
    };
  }
  const title = shortText(input.billTitle || "this bill", 140);
  const closeVote = votesFor - votesAgainst <= Math.max(1, Math.floor(totalSeats * 0.08));
  const vetoMessage = shortText(
    closeVote
      ? `I am returning ${title} because it passed by a narrow margin and conflicts with the policy direction on which this presidency was elected.`
      : `I am returning ${title} because its policy direction conflicts with the platform on which this presidency was elected.`,
    280
  );
  return {
    decision: "veto",
    alignment,
    overrideRisk,
    reason: "The bill conflicts with the governing platform.",
    vetoMessage:
      vetoMessage.length >= 10
        ? vetoMessage
        : "The President returned this bill for further review by the Assembly.",
  };
}

export interface NpcCoSponsorshipInput {
  sponsorParty: string;
  partnerParty: string;
  sponsorPlatform: Readonly<Record<string, number>> | null | undefined;
  partnerPlatform: Readonly<Record<string, number>> | null | undefined;
  partnerSeats: number;
  existingCoSponsorParties: readonly string[];
  sponsorHasMajority: boolean;
}

export interface NpcCoSponsorshipPlan {
  eligible: boolean;
  alignment: number;
  reason: string;
}

/** Whether a partner party should add its name to a live government or opposition bill. */
export function planNpcCoSponsorship(input: NpcCoSponsorshipInput): NpcCoSponsorshipPlan {
  const alignment = terenaPlatformCompatibility(input.sponsorPlatform, input.partnerPlatform);
  if (
    !input.sponsorParty ||
    !input.partnerParty ||
    input.sponsorParty === input.partnerParty ||
    NON_PARTY_IDS.has(input.partnerParty) ||
    NON_PARTY_IDS.has(input.sponsorParty)
  ) {
    return { eligible: false, alignment, reason: "Party is not eligible to co-sponsor." };
  }
  if (Math.floor(finite(input.partnerSeats)) <= 0) {
    return { eligible: false, alignment, reason: "Partner has no seated Assembly members." };
  }
  if (input.existingCoSponsorParties.includes(input.partnerParty)) {
    return { eligible: false, alignment, reason: "Partner already co-sponsors this bill." };
  }
  const threshold = input.sponsorHasMajority ? 0.6 : 0.35;
  if (alignment < threshold) {
    return { eligible: false, alignment, reason: "Partner platform is too far from the sponsor." };
  }
  return {
    eligible: true,
    alignment,
    reason: "Partner platform is close enough to join the bill.",
  };
}

export interface NpcBargainAmendment {
  title: string;
  text: string;
}

/** Committee amendment offered by an NPC reviewer or a bargaining co-sponsor. */
export function proposeNpcCommitteeAmendment(input: {
  billTitle: string;
  committeeName: string;
  partyName: string;
  concern: "cost" | "scope" | "review";
}): NpcBargainAmendment {
  const title = shortText(`Committee amendment on ${input.billTitle}`, 120);
  const concernText =
    input.concern === "cost"
      ? "limit the spending commitment to the funds identified in the current fiscal framework and require the finance ministry to publish an updated cost statement before the next fiscal year"
      : input.concern === "scope"
        ? "narrow the coverage of the bill to the groups named in its summary and leave any wider change to separate legislation"
        : "require the ministry responsible for the bill to report to the Assembly after two years on how the measure works in practice";
  const text = shortText(
    `${input.partyName} proposes that the ${input.committeeName} recommend amending ${input.billTitle} to ${concernText}.`,
    800
  );
  return { title, text };
}

/** Deterministic amendment concern from a committee name and bill title. */
export function chooseNpcAmendmentConcern(
  committeeName: string,
  billTitle: string
): "cost" | "scope" | "review" {
  const text = `${committeeName} ${billTitle}`.toLowerCase();
  if (text.includes("finance") || text.includes("budget") || text.includes("tax")) return "cost";
  if (text.includes("scope") || text.includes("powers") || text.includes("emergency")) {
    return "scope";
  }
  return "review";
}
