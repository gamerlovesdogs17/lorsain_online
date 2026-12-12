/**
 * Named political positions for Terena's 16 canonical issues.
 * Internal storage remains −1..+1; player-facing display is −10..+10 (×10).
 * Labels follow each issue's low→high direction from terena_issues.json.
 */
import { CANON_ISSUES, type CanonIssue } from "./issues";

export type NamedStance = {
  /** Integer display value on −10..+10 */
  display: number;
  label: string;
};

export type BroadDimensionId = "economic" | "social" | "foreign" | "institutional";

export type BroadOrientation = {
  id: BroadDimensionId;
  name: string;
  /** Internal −1..+1 average (null if insufficient coverage) */
  value: number | null;
  display: number | null;
  label: string;
  explanation: string;
  /** How many weighted issues are set vs expected for this dimension. */
  coverage: { set: number; total: number };
  /**
   * True when some positions exist but coverage is below the dimension threshold.
   * Provisional labels must not be treated as settled classifications.
   */
  provisional: boolean;
};

/**
 * Minimum fraction of weighted issues that must be set before a dimension is
 * considered established (not provisional / not "not enough").
 *
 * Documented Phase 6.1 thresholds:
 * - economic: ≥50% of weighted issues (typically 3 of 6)
 * - social: ≥2 of 3
 * - foreign: ≥2 of 3
 * - institutional: ≥2 of 4
 */
export const ORIENTATION_COVERAGE_THRESHOLDS: Record<BroadDimensionId, { minSet: number; minFraction: number }> = {
  economic: { minSet: 3, minFraction: 0.5 },
  social: { minSet: 2, minFraction: 0.5 },
  foreign: { minSet: 2, minFraction: 0.5 },
  institutional: { minSet: 2, minFraction: 0.5 },
};

/**
 * Central direction map: multiply the stored issue value by this sign when
 * contributing to a broad dimension. Positive means the issue's +pole pulls
 * toward the dimension's positive (reform / progressive / left / hard-deterrent)
 * end of the orientation scale.
 *
 * Canonical audits (Phase 6.1):
 * - ISS_EXEC: + = greater presidential discretion → centralized executive → invert on institutional
 * - ISS_POLICING: + = punitive → traditionalist social → invert on social
 * - ISS_TRADE: + = protection → contributes toward interventionist/left economic (no invert)
 * - ISS_DECENT: + = provincial autonomy → reform/decentralized institutional (no invert)
 * - All others: stored +pole aligns with the positive orientation pole for their dimension
 */
export const ISSUE_ORIENTATION_SIGN: Partial<
  Record<string, Partial<Record<BroadDimensionId, number>>>
> = {
  ISS_POLICING: { social: -1 },
  ISS_EXEC: { institutional: -1 },
};

export function orientationSign(issueId: string, dimension: BroadDimensionId): number {
  const s = ISSUE_ORIENTATION_SIGN[issueId]?.[dimension];
  return s == null || !Number.isFinite(s) ? 1 : s;
}

/** Display = internal × 10. Does not mutate stored precision. */
export function toDisplayScale(internal: number): number {
  return internal * 10;
}

export function toInternalScale(display: number): number {
  return display / 10;
}

export function formatSignedDisplay(display: number | null | undefined): string {
  if (display == null || !Number.isFinite(display)) return "—";
  const rounded = Math.round(display * 10) / 10;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

/** Snap a stored internal value to the nearest named display option for UI selection. */
export function nearestDisplayOption(internal: number, options: NamedStance[]): number {
  const display = toDisplayScale(internal);
  let best = options[0]?.display ?? 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const o of options) {
    const d = Math.abs(o.display - display);
    if (d < bestDist) {
      bestDist = d;
      best = o.display;
    }
  }
  return best;
}

export function labelForDisplay(issueId: string, display: number): string {
  const opts = STANCE_OPTIONS[issueId] ?? [];
  const hit = opts.find((o) => o.display === display);
  if (hit) return hit.label;
  const nearest = nearestDisplayOption(toInternalScale(display), opts);
  return opts.find((o) => o.display === nearest)?.label ?? "Unspecified position";
}

export function labelForInternal(issueId: string, internal: number): string {
  return labelForDisplay(issueId, nearestDisplayOption(internal, STANCE_OPTIONS[issueId] ?? []));
}

function span(labels: [string, string, string, string, string, string, string, string, string, string, string]): NamedStance[] {
  const displays = [-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10] as const;
  return displays.map((display, i) => ({ display, label: labels[i]! }));
}

/**
 * Full integer-capable menus: eleven named rungs spanning −10..+10.
 * Intermediate stored values (e.g. 0.72) keep precision in DB; UI snaps to nearest rung for the control.
 */
export const STANCE_OPTIONS: Record<string, NamedStance[]> = {
  ISS_LABOR: span([
    "Maximum employer flexibility",
    "Strong employer discretion",
    "Employer-oriented labor policy",
    "Firm-level bargaining preference",
    "Light-touch workplace rules",
    "Mixed bargaining framework",
    "Supported workplace representation",
    "Expanded collective bargaining",
    "Strong collective bargaining",
    "Sectoral bargaining preference",
    "Universal sectoral bargaining",
  ]),
  ISS_WELFARE: span([
    "Minimal welfare state",
    "Low-tax residual safety net",
    "Targeted residual welfare",
    "Means-tested social provision",
    "Moderate public services",
    "Balanced tax-and-spend settlement",
    "Expanded social insurance",
    "Broad universal services",
    "High-tax universal provision",
    "Comprehensive social democracy",
    "Maximum public social guarantee",
  ]),
  ISS_OWNERSHIP: span([
    "Maximum private ownership",
    "Private-sector primacy",
    "Market-led strategic sectors",
    "Light public stakes only",
    "Selective public utilities",
    "Mixed ownership economy",
    "Expanded public utilities",
    "Strategic public ownership",
    "Broad public industrial stakes",
    "Dominant public ownership",
    "Maximum public ownership",
  ]),
  ISS_TRADE: span([
    "Maximum open trade",
    "Open-competition preference",
    "Liberal trade posture",
    "Open markets with safeguards",
    "Cautious openness",
    "Balanced trade policy",
    "Managed trade preference",
    "Strategic industrial protection",
    "Strong protection for key sectors",
    "Heavy industrial steering",
    "Maximum protection / autarkic tilt",
  ]),
  ISS_HOUSING: span([
    "Maximum local restriction",
    "Strong property protection",
    "Localist housing control",
    "Restrictive zoning preference",
    "Incremental local supply",
    "Balanced housing settlement",
    "National supply incentives",
    "Zoning reform preference",
    "Aggressive national supply push",
    "Mandatory densification agenda",
    "Maximum national supply mandate",
  ]),
  ISS_CLIMATE: span([
    "Maximum fossil flexibility",
    "Slow transition preference",
    "Gradual market-led transition",
    "Limited climate outlays",
    "Cautious decarbonization",
    "Balanced energy transition",
    "Accelerated public investment",
    "Rapid decarbonization preference",
    "Strong climate-first agenda",
    "Aggressive green industrial policy",
    "Maximum rapid decarbonization",
  ]),
  ISS_LIBERTY: span([
    "Maximum state discretion",
    "Order-first civil framework",
    "Public-order preference",
    "Security-tilted liberties",
    "Qualified rights protections",
    "Balanced liberty settlement",
    "Strengthened rights review",
    "Strong individual-rights tilt",
    "Rights-first civil framework",
    "Expansive civil liberties",
    "Maximum individual-rights protection",
  ]),
  ISS_IMMIGRATION: span([
    "Maximum restrictions",
    "Hard restrictionist policy",
    "Restrictionist",
    "Tight enforcement preference",
    "Controlled low intake",
    "Balanced immigration policy",
    "Managed openness",
    "Integration-oriented",
    "High-intake integration agenda",
    "Broad openness preference",
    "Maximum openness",
  ]),
  ISS_POLICING: span([
    "Maximum rehabilitation focus",
    "Oversight-first justice",
    "Rehabilitation preference",
    "Community-policing tilt",
    "Balanced justice reform",
    "Mixed crime response",
    "Tougher sentencing tilt",
    "Punitive preference",
    "Police-discretion emphasis",
    "Hardline public-order agenda",
    "Maximum punitive policing",
  ]),
  ISS_DECENT: span([
    "Maximum centralization",
    "Strong centre preference",
    "Centralized administration",
    "National-standards first",
    "Limited provincial room",
    "Balanced centre–province settlement",
    "Expanded provincial discretion",
    "Decentralization preference",
    "Strong provincial autonomy",
    "Confederal tilt",
    "Maximum provincial autonomy",
  ]),
  ISS_EXEC: span([
    "Maximum legislative supremacy",
    "Tight Assembly checks",
    "Strong legislative checks",
    "Constrained presidency",
    "Cautious executive room",
    "Balanced separation of powers",
    "Expanded presidential initiative",
    "Strong presidential discretion",
    "Executive-led agenda preference",
    "Dominant presidency",
    "Maximum presidential discretion",
  ]),
  ISS_REFORM: span([
    "Maximum status quo",
    "Minimal institutional change",
    "Status-quo preference",
    "Cautious ethics updates",
    "Incremental transparency",
    "Balanced reform agenda",
    "Expanded ethics rules",
    "Strong transparency agenda",
    "Deep electoral reform",
    "Systemic anti-corruption push",
    "Maximum transparency and reform",
  ]),
  ISS_CONCORD: span([
    "Maximum strategic autonomy",
    "Distant Concord posture",
    "Autonomy-first foreign policy",
    "Selective Concord cooperation",
    "Cautious alignment",
    "Balanced Concord engagement",
    "Closer Concord coordination",
    "Deep Concord integration preference",
    "Strong alliance solidarity",
    "Near-full Concord alignment",
    "Maximum Concord integration",
  ]),
  ISS_VASKARA: span([
    "Maximum accommodation",
    "Broad détente preference",
    "Détente",
    "Engagement-first posture",
    "Cautious engagement",
    "Balanced engagement",
    "Harder bargaining posture",
    "Deterrence",
    "Strong deterrence and sanctions",
    "Hard containment preference",
    "Maximum deterrence",
  ]),
  ISS_DEFENSE: span([
    "Maximum demilitarization tilt",
    "Deep defence cuts",
    "Lower military burden",
    "Lean peacetime force",
    "Cautious readiness",
    "Balanced defence posture",
    "Modernization preference",
    "Higher readiness agenda",
    "Strong force expansion",
    "Heavy militarization tilt",
    "Maximum readiness and modernization",
  ]),
  ISS_COURTS: span([
    "Maximum politicized Court",
    "Partisan appointment preference",
    "Politicized framing accepted",
    "Political Court influence",
    "Soft partisan pressure",
    "Balanced judicial settlement",
    "Stronger appointment restraint",
    "Institutional independence tilt",
    "Formal nonpartisanship preference",
    "Hardened judicial insulation",
    "Maximum institutional independence",
  ]),
};

export const BROAD_DIMENSIONS: {
  id: BroadDimensionId;
  name: string;
  /** Issue weights for derived summary (must sum conceptually; normalized at runtime). */
  weights: Partial<Record<string, number>>;
  orientations: { max: number; label: string; explanation: string }[];
}[] = [
  {
    id: "economic",
    name: "Economic",
    weights: {
      ISS_LABOR: 1.1,
      ISS_WELFARE: 1.2,
      ISS_OWNERSHIP: 1.1,
      ISS_TRADE: 0.7,
      ISS_HOUSING: 0.6,
      ISS_CLIMATE: 0.5,
    },
    orientations: [
      { max: -0.7, label: "Market liberal", explanation: "Strong preference for private markets, residual welfare, and employer flexibility." },
      { max: -0.35, label: "Liberal market", explanation: "Market-led economy with a limited social floor." },
      { max: -0.1, label: "Welfare capitalist", explanation: "Private ownership with meaningful social insurance." },
      { max: 0.15, label: "Mixed economy", explanation: "Balanced public–private settlement on ownership and provision." },
      { max: 0.45, label: "Social democrat", explanation: "Broad public services and strong collective bargaining." },
      { max: 0.75, label: "Democratic socialist", explanation: "Strategic public ownership and expansive social provision." },
      { max: 1.01, label: "Socialist", explanation: "Maximum public ownership and universal social guarantees." },
    ],
  },
  {
    id: "social",
    name: "Social",
    weights: {
      ISS_LIBERTY: 1.1,
      ISS_IMMIGRATION: 1,
      ISS_POLICING: 1,
      // Policing high = punitive; invert contribution so progressive social sits with liberty/openness
    },
    orientations: [
      { max: -0.55, label: "Traditionalist", explanation: "Order, enforcement, and restrictive social authority." },
      { max: -0.25, label: "Conservative", explanation: "Security-leaning civil order with tighter immigration." },
      { max: 0.1, label: "Centrist", explanation: "Balanced civil liberties, integration, and crime response." },
      { max: 0.4, label: "Liberal", explanation: "Rights-forward civil framework with managed openness." },
      { max: 1.01, label: "Progressive", explanation: "Strong liberties, openness, and rehabilitation-first justice." },
    ],
  },
  {
    id: "foreign",
    name: "Foreign policy",
    weights: {
      ISS_CONCORD: 1,
      ISS_VASKARA: 1.1,
      ISS_DEFENSE: 0.9,
    },
    orientations: [
      { max: -0.55, label: "Accommodationist", explanation: "Autonomy from Concord, détente with Vaskara, lighter defence burden." },
      { max: -0.2, label: "Selective engagement", explanation: "Cautious Concord ties and conditional engagement abroad." },
      { max: 0.2, label: "Balanced engagement", explanation: "Steady Concord cooperation with measured deterrence." },
      { max: 0.55, label: "Deterrence-oriented", explanation: "Harder Vaskara posture and stronger readiness." },
      { max: 1.01, label: "Hard deterrent", explanation: "Deep Concord alignment, maximum deterrence, high readiness." },
    ],
  },
  {
    id: "institutional",
    name: "Institutional governance",
    weights: {
      ISS_DECENT: 0.9,
      ISS_EXEC: 1,
      ISS_REFORM: 1.1,
      ISS_COURTS: 1,
    },
    orientations: [
      { max: -0.5, label: "Centralized executive", explanation: "Strong centre and presidency; limited reform urgency." },
      { max: -0.15, label: "Institutional conservative", explanation: "Status-quo leaning checks and appointments." },
      { max: 0.2, label: "Balanced constitutionalist", explanation: "Shared powers with moderate transparency reforms." },
      { max: 0.55, label: "Reform constitutionalist", explanation: "Stronger checks, transparency, and judicial insulation." },
      { max: 1.01, label: "Radical reformer", explanation: "Maximum transparency, decentralization, and institutional overhaul." },
    ],
  },
];

export function deriveBroadOrientations(
  positions: Record<string, number | null | undefined>,
): BroadOrientation[] {
  return BROAD_DIMENSIONS.map((dim) => {
    const weightEntries = Object.entries(dim.weights).filter(([, w]) => (w ?? 0) > 0);
    const total = weightEntries.length;
    let num = 0;
    let den = 0;
    let set = 0;
    for (const [issueId, w] of weightEntries) {
      const raw = positions[issueId];
      if (raw == null || !Number.isFinite(raw)) continue;
      set += 1;
      const sign = orientationSign(issueId, dim.id);
      num += Number(raw) * sign * (w ?? 0);
      den += w ?? 0;
    }

    const threshold = ORIENTATION_COVERAGE_THRESHOLDS[dim.id];
    const fractionOk = total > 0 && set / total >= threshold.minFraction;
    const countOk = set >= threshold.minSet;
    const established = set > 0 && fractionOk && countOk;
    const provisional = set > 0 && !established;

    if (set === 0 || den <= 0) {
      return {
        id: dim.id,
        name: dim.name,
        value: null,
        display: null,
        label: "Not enough positions set",
        explanation: `Set at least ${threshold.minSet} of ${total} ${dim.name.toLowerCase()} issues (missing values are not treated as neutral).`,
        coverage: { set, total },
        provisional: false,
      };
    }

    const value = Math.max(-1, Math.min(1, num / den));
    const band =
      dim.orientations.find((o) => value <= o.max) ?? dim.orientations[dim.orientations.length - 1]!;
    const baseLabel = band.label;
    return {
      id: dim.id,
      name: dim.name,
      value,
      display: toDisplayScale(value),
      label: provisional ? `Provisional ${baseLabel}` : baseLabel,
      explanation: provisional
        ? `${band.explanation} Based on ${set} of ${total} positions — provisional until coverage reaches ${threshold.minSet}.`
        : band.explanation,
      coverage: { set, total },
      provisional,
    };
  });
}

/**
 * Preset that fills issues from a broad-dimension target vector (−1..+1).
 * Uses the same ISSUE_ORIENTATION_SIGN map as deriveBroadOrientations so presets
 * and summaries cannot diverge on direction.
 */
export function positionsFromBroadPreset(
  preset: Partial<Record<BroadDimensionId, number>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const issue of CANON_ISSUES) {
    const dims = issueDimensionToBroad(issue);
    let acc = 0;
    let n = 0;
    for (const d of dims) {
      const v = preset[d];
      if (v == null || !Number.isFinite(v)) continue;
      // Inverse of orientation contribution: stored = target * sign
      acc += v * orientationSign(issue.id, d);
      n += 1;
    }
    if (n > 0) out[issue.id] = Math.max(-1, Math.min(1, acc / n));
  }
  return out;
}

function issueDimensionToBroad(issue: CanonIssue): BroadDimensionId[] {
  switch (issue.dimension) {
    case "economic":
      return ["economic"];
    case "economic-social":
      return ["economic", "social"];
    case "social":
      return ["social"];
    case "foreign":
      return ["foreign"];
    case "institutional":
      return ["institutional"];
    default:
      return ["economic"];
  }
}

export function issuesGroupedForUi(): { id: string; title: string; issues: CanonIssue[] }[] {
  return [
    { id: "economic", title: "Economic policy", issues: CANON_ISSUES.filter((i) => i.dimension === "economic" || i.dimension === "economic-social") },
    { id: "social", title: "Social policy", issues: CANON_ISSUES.filter((i) => i.dimension === "social") },
    { id: "foreign", title: "Foreign and security policy", issues: CANON_ISSUES.filter((i) => i.dimension === "foreign") },
    { id: "institutional", title: "Institutions and constitution", issues: CANON_ISSUES.filter((i) => i.dimension === "institutional") },
  ];
}
