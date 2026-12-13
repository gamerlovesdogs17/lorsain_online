/**
 * Policy-driven NPC bill selection (multiplayer adaptation of chooseIntroduce).
 */
import {
  LEGISLATIVE_PROVISIONS,
  assessBillConstitutionality,
  constitutionalityRejection,
  foundingOptionId,
  policyItemForProvision,
  proposalOptionsFor,
  type LegislativeProvisionDefinition,
  type LegislativeProvisionOption,
} from "@lorsain/content/legislature";

export type NpcIdeology = Record<string, number>;

export type NpcIntroduceContext = {
  politicianId: string;
  ideology: NpcIdeology;
  ambition: number;
  legislationSkill: number;
  issueSalience: Record<string, number>;
  partyPlatformIssueIds: string[];
  governingAgendaIssueIds: string[];
  /** provisionId -> current optionId */
  currentProvisionOptions: Record<string, string>;
  /** Open bill titles / provisionIds already on the docket */
  openProvisionIds: Set<string>;
  openTitleKeys: Set<string>;
  activeBillCount: number;
  maxActiveBills: number;
  seed: string;
  /** Active agent goals that bias sponsorship */
  goals?: string[];
  memoryValence?: number;
  /** Skip stochastic propensity gate (integrity / explicit forced intro). */
  forceProposal?: boolean;
};

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function seedNum(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function axisForIssue(issueId: string): string {
  if (issueId.includes("LABOR") || issueId.includes("TAX") || issueId.includes("WELFARE") || issueId.includes("HOUSING")) {
    return "economic";
  }
  if (issueId.includes("CRIME") || issueId.includes("POLIC") || issueId.includes("SECURITY")) {
    return "authority";
  }
  if (issueId.includes("TRADE") || issueId.includes("FOREIGN") || issueId.includes("IMMIGR")) {
    return "globalism";
  }
  if (issueId.includes("CLIMATE") || issueId.includes("ENVIRON")) {
    return "environment";
  }
  return "social";
}

function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function optionScore(
  ideology: NpcIdeology,
  issueId: string,
  option: LegislativeProvisionOption,
  rng: () => number,
): number {
  const axis = axisForIssue(issueId);
  const v = ideology[axis] ?? ideology.economic ?? 0;
  const effects = option.dimensionEffects;
  let fit = v * option.direction;
  if (effects && Object.keys(effects).length > 0) {
    const entries = Object.entries(effects) as Array<[string, number]>;
    fit =
      entries.reduce((sum, [effectAxis, effect]) => sum + (ideology[effectAxis] ?? 0) * effect, 0) /
      entries.length;
  }
  return fit * option.magnitude + rng() * 0.08;
}

/**
 * Choose a catalogue policy item for an NPC to introduce, or null if propensity fails / caps hit.
 */
export function chooseNpcIntroduce(ctx: NpcIntroduceContext): {
  provisionId: string;
  optionId: string;
  issueId: string;
  billTitle: string;
  change: string;
  direction: number;
  magnitude: number;
  fiscalImpact: number | null;
} | null {
  if (ctx.activeBillCount >= ctx.maxActiveBills) return null;

  const rng = mulberry32(seedNum(`${ctx.seed}:${ctx.politicianId}:introduce`));
  const definitions = [...LEGISLATIVE_PROVISIONS].sort((a, b) => a.id.localeCompare(b.id));
  if (!definitions.length) return null;

  const seekingOffice = ctx.goals?.includes("seek_office");
  const seekingInfluence = ctx.goals?.includes("increase_influence");
  const weighted = definitions.map((definition) => {
    let weight = 0.2 + (ctx.issueSalience[definition.issueId] ?? 0.25);
    if (ctx.partyPlatformIssueIds.includes(definition.issueId)) weight += 0.35;
    if (ctx.governingAgendaIssueIds.includes(definition.issueId)) weight += 0.4;
    if (ctx.openProvisionIds.has(definition.id)) weight *= 0.05;
    // Ambitious NPCs with office/influence goals prefer salient party-platform issues
    if (seekingOffice && ctx.partyPlatformIssueIds.includes(definition.issueId)) weight += 0.25;
    if (seekingInfluence) weight += Math.max(0, ctx.memoryValence ?? 0) * 0.05;
    if (ctx.ambition > 0.65) weight *= 1.1;
    return { definition, weight };
  });
  const total = weighted.reduce((sum, row) => sum + row.weight, 0);
  let pick = rng() * total;
  let definition: LegislativeProvisionDefinition = weighted.at(-1)!.definition;
  for (const row of weighted) {
    pick -= row.weight;
    if (pick <= 0) {
      definition = row.definition;
      break;
    }
  }

  const axis = axisForIssue(definition.issueId);
  const v = ctx.ideology[axis] ?? ctx.ideology.economic ?? 0;
  const propensity =
    0.12 + Math.abs(v) * 0.26 + ctx.ambition * 0.2 + ctx.legislationSkill * 0.18;
  if (!ctx.forceProposal && rng() > propensity) return null;

  const currentId =
    ctx.currentProvisionOptions[definition.id] ?? foundingOptionId(definition.id) ?? null;
  const alternatives = proposalOptionsFor(definition.id).filter((option) => {
    if (option.founding) return false;
    if (currentId && option.id === currentId) return false;
    const item = policyItemForProvision(definition.id, option.id);
    if (!item) return false;
    const assessment = assessBillConstitutionality([item]);
    if (constitutionalityRejection(assessment)) return false;
    if (ctx.openTitleKeys.has(titleKey(option.billTitle))) return false;
    return true;
  });
  if (!alternatives.length) return null;

  const selected = alternatives
    .map((option) => ({
      option,
      score: optionScore(ctx.ideology, definition.issueId, option, rng),
    }))
    .sort((a, b) => b.score - a.score || a.option.id.localeCompare(b.option.id))[0]?.option;
  if (!selected) return null;

  const item = policyItemForProvision(definition.id, selected.id);
  if (!item) return null;

  return {
    provisionId: definition.id,
    optionId: selected.id,
    issueId: item.issueId,
    billTitle: selected.billTitle,
    change: selected.change,
    direction: item.direction,
    magnitude: item.magnitude,
    fiscalImpact: item.fiscalImpact,
  };
}
