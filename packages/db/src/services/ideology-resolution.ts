/**
 * Authoritative ideology resolution for humans and NPCs.
 *
 * Humans: `politician_policy_positions` only (profile settings, ISS_*).
 * NPCs: ISS_* policy positions when set; else axis ideology from
 *       npc_agent_profiles / npcTraits (canon starting figures use axes).
 * Never invents unset issues or axes as 0 / centrism.
 */
import { eq, inArray } from "drizzle-orm";
import { CANON_ISSUE_IDS } from "@lorsain/content/issues";
import {
  ideologyCompatibility,
  ideologyDistanceOverlapping,
  ideologyFromIssuePositions,
  normalizeStanceValue,
  type IssueStanceVector,
} from "@lorsain/sim-core";
import type { Database } from "../index";
import { npcAgentProfiles, politicianPolicyPositions, politicians } from "../schema";

const IDEOLOGY_AXES = [
  "economic",
  "social",
  "authority",
  "green",
  "nationalism",
  "globalism",
] as const;

export type AxisIdeology = Partial<Record<(typeof IDEOLOGY_AXES)[number], number>>;

export type ResolvedIdeology = {
  politicianId: string;
  isNpc: boolean;
  /** Only ISS_* issues with an authoritative set value */
  positions: IssueStanceVector;
  /**
   * Axis lean for NPC evaluators / cross-form comparison.
   * Prefer derived-from-ISS_* when issue evidence exists; else stored NPC axes.
   * Empty when neither source has evidence.
   */
  axes: AxisIdeology;
  source: "policy_positions" | "npc_agent_profile" | "npc_traits" | "mixed" | "empty";
  setIssueCount: number;
  setAxisCount: number;
};

function fromPolicyRows(
  rows: { issueId: string; position: string | number }[],
): IssueStanceVector {
  const out: IssueStanceVector = {};
  for (const r of rows) {
    if (!CANON_ISSUE_IDS.includes(r.issueId)) continue;
    const v = normalizeStanceValue(Number(r.position));
    if (v != null) out[r.issueId] = v;
  }
  return out;
}

/** Extract only canonical ISS_* keys — never treat axes as issues. */
function fromJsonIssues(raw: unknown): IssueStanceVector {
  if (!raw || typeof raw !== "object") return {};
  const out: IssueStanceVector = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!CANON_ISSUE_IDS.includes(k)) continue;
    const n = normalizeStanceValue(typeof v === "number" ? v : Number(v));
    if (n != null) out[k] = n;
  }
  return out;
}

/** Extract only known ideology axes — never invent missing axes. */
function fromJsonAxes(raw: unknown): AxisIdeology {
  if (!raw || typeof raw !== "object") return {};
  const out: AxisIdeology = {};
  for (const axis of IDEOLOGY_AXES) {
    const v = (raw as Record<string, unknown>)[axis];
    const n = normalizeStanceValue(typeof v === "number" ? v : Number(v));
    if (n != null) out[axis] = n;
  }
  return out;
}

function mergePrefer(
  preferred: IssueStanceVector,
  fallback: IssueStanceVector,
): IssueStanceVector {
  return { ...fallback, ...preferred };
}

function mergeAxesPrefer(preferred: AxisIdeology, fallback: AxisIdeology): AxisIdeology {
  return { ...fallback, ...preferred };
}

function emptyResolved(politicianId: string, isNpc: boolean): ResolvedIdeology {
  return {
    politicianId,
    isNpc,
    positions: {},
    axes: {},
    source: "empty",
    setIssueCount: 0,
    setAxisCount: 0,
  };
}

function finalizeNpc(
  politicianId: string,
  policy: IssueStanceVector,
  profileRaw: unknown,
  traitsRaw: unknown,
): ResolvedIdeology {
  const fromProfileIssues = fromJsonIssues(profileRaw);
  const fromTraitsIssues = fromJsonIssues(traitsRaw);
  const fromProfileAxes = fromJsonAxes(profileRaw);
  const fromTraitsAxes = fromJsonAxes(traitsRaw);

  let issues = mergePrefer(fromProfileIssues, fromTraitsIssues);
  issues = mergePrefer(policy, issues);

  // Axes: prefer derived from ISS_* when present; else stored profile/traits axes
  const derived = ideologyFromIssuePositions(issues) as AxisIdeology;
  let axes =
    Object.keys(derived).length > 0
      ? derived
      : mergeAxesPrefer(fromProfileAxes, fromTraitsAxes);

  const hasPolicy = Object.keys(policy).length > 0;
  const hasProfile =
    Object.keys(fromProfileIssues).length > 0 || Object.keys(fromProfileAxes).length > 0;
  const hasTraits =
    Object.keys(fromTraitsIssues).length > 0 || Object.keys(fromTraitsAxes).length > 0;
  let source: ResolvedIdeology["source"] = "empty";
  if (hasPolicy && (hasProfile || hasTraits)) source = "mixed";
  else if (hasPolicy) source = "policy_positions";
  else if (hasProfile) source = "npc_agent_profile";
  else if (hasTraits) source = "npc_traits";

  return {
    politicianId,
    isNpc: true,
    positions: issues,
    axes,
    source,
    setIssueCount: Object.keys(issues).length,
    setAxisCount: Object.keys(axes).length,
  };
}

function finalizeHuman(politicianId: string, policy: IssueStanceVector): ResolvedIdeology {
  const axes = ideologyFromIssuePositions(policy) as AxisIdeology;
  return {
    politicianId,
    isNpc: false,
    positions: policy,
    axes,
    source: Object.keys(policy).length ? "policy_positions" : "empty",
    setIssueCount: Object.keys(policy).length,
    setAxisCount: Object.keys(axes).length,
  };
}

export async function resolvePoliticianIdeology(
  db: Database,
  politicianId: string,
): Promise<ResolvedIdeology> {
  const [pol] = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      npcTraits: politicians.npcTraits,
    })
    .from(politicians)
    .where(eq(politicians.id, politicianId))
    .limit(1);
  if (!pol) return emptyResolved(politicianId, false);

  const posRows = await db
    .select({
      issueId: politicianPolicyPositions.issueId,
      position: politicianPolicyPositions.position,
    })
    .from(politicianPolicyPositions)
    .where(eq(politicianPolicyPositions.politicianId, politicianId));
  const policy = fromPolicyRows(posRows);

  if (!pol.isNpc) return finalizeHuman(politicianId, policy);

  const [profile] = await db
    .select({ ideology: npcAgentProfiles.ideology })
    .from(npcAgentProfiles)
    .where(eq(npcAgentProfiles.politicianId, politicianId))
    .limit(1);
  const traitsIdeo = (pol.npcTraits as { ideology?: unknown } | null)?.ideology;
  return finalizeNpc(politicianId, policy, profile?.ideology, traitsIdeo);
}

export async function resolvePoliticianIdeologies(
  db: Database,
  politicianIds: string[],
): Promise<Map<string, ResolvedIdeology>> {
  const map = new Map<string, ResolvedIdeology>();
  const ids = [...new Set(politicianIds.filter(Boolean))];
  if (!ids.length) return map;

  const pols = await db
    .select({
      id: politicians.id,
      isNpc: politicians.isNpc,
      npcTraits: politicians.npcTraits,
    })
    .from(politicians)
    .where(inArray(politicians.id, ids));

  const posRows = await db
    .select({
      politicianId: politicianPolicyPositions.politicianId,
      issueId: politicianPolicyPositions.issueId,
      position: politicianPolicyPositions.position,
    })
    .from(politicianPolicyPositions)
    .where(inArray(politicianPolicyPositions.politicianId, ids));

  const policyBy = new Map<string, IssueStanceVector>();
  for (const r of posRows) {
    const cur = policyBy.get(r.politicianId) ?? {};
    const v = normalizeStanceValue(Number(r.position));
    if (v != null && CANON_ISSUE_IDS.includes(r.issueId)) cur[r.issueId] = v;
    policyBy.set(r.politicianId, cur);
  }

  const profiles = await db
    .select({
      politicianId: npcAgentProfiles.politicianId,
      ideology: npcAgentProfiles.ideology,
    })
    .from(npcAgentProfiles)
    .where(inArray(npcAgentProfiles.politicianId, ids));
  const profileBy = Object.fromEntries(profiles.map((p) => [p.politicianId, p.ideology]));

  for (const pol of pols) {
    const policy = policyBy.get(pol.id) ?? {};
    if (!pol.isNpc) {
      map.set(pol.id, finalizeHuman(pol.id, policy));
      continue;
    }
    const traitsIdeo = (pol.npcTraits as { ideology?: unknown } | null)?.ideology;
    map.set(pol.id, finalizeNpc(pol.id, policy, profileBy[pol.id], traitsIdeo));
  }
  return map;
}

/** Distance using only overlapping set ISS_* issues; null if incomparable. */
export function compareIdeologies(a: IssueStanceVector, b: IssueStanceVector) {
  return ideologyDistanceOverlapping(a, b, CANON_ISSUE_IDS);
}

export function compareIdeologyCompatibility(a: IssueStanceVector, b: IssueStanceVector) {
  return ideologyCompatibility(a, b, CANON_ISSUE_IDS);
}

/**
 * Compare two resolved ideologies.
 * Prefer ISS_* overlap; else overlapping axis lean (human ISS_* projected via finalize).
 * Returns null when no shared evidence — callers must not invent centrism.
 */
export function compareResolvedIdeologyCompatibility(
  a: ResolvedIdeology,
  b: ResolvedIdeology,
): { compatibility: number; comparedIssues: number; mode: "issues" | "axes" } | null {
  const issueCompat = ideologyCompatibility(a.positions, b.positions, CANON_ISSUE_IDS);
  if (issueCompat && issueCompat.comparedIssues > 0) {
    return { ...issueCompat, mode: "issues" };
  }
  const axisCompat = ideologyCompatibility(
    a.axes as IssueStanceVector,
    b.axes as IssueStanceVector,
    IDEOLOGY_AXES as unknown as readonly string[],
  );
  if (axisCompat && axisCompat.comparedIssues > 0) {
    return { ...axisCompat, mode: "axes" };
  }
  return null;
}

/**
 * Axis lean for legislative/executive NPC evaluators.
 * Derived only from set ISS_* positions when available.
 */
export function axisLeanFromIssueStances(positions: IssueStanceVector) {
  return ideologyFromIssuePositions(positions);
}

/** Prefer resolved axes (already derived or stored); never invent. */
export function legislativeIdeologyAxes(resolved: ResolvedIdeology): AxisIdeology {
  return resolved.axes;
}
