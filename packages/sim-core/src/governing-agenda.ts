/**
 * Governing agenda computation — adapted from A House Divided
 * `src/lib/nppAutonomy/governingAgenda.ts` @ 10b65b6c.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 *
 * Terena adaptation: ISS_* / policy lever domains instead of AHD metric domains;
 * simplified archetype weights; pure function for Postgres metadata persistence.
 */

export type AgendaDirection = "raise" | "lower" | "hold";

export type GoverningAgendaItem = {
  /** Policy domain / issue family (e.g. welfare, labor, climate, defense). */
  domain: string;
  direction: AgendaDirection;
  /** 0–1 priority weight */
  priority: number;
  crisis?: boolean;
};

export type GoverningArchetype = "reformist" | "consolidator" | "crisis_manager" | "ideologue";

export type GoverningAgenda = {
  items: GoverningAgendaItem[];
  archetype: GoverningArchetype;
  computedTick: number;
  /** Canonical ISS_* issue ids the government emphasises (for bill bias). */
  issueIds: string[];
};

export type GoverningAgendaInputs = {
  /** Axis ideology −1…1 */
  ideology: { economic?: number; social?: number; authority?: number; green?: number };
  /** Domain → pressure −1 (needs cut) … +1 (needs raise); unset ignored */
  conditions?: Record<string, number>;
  /** Domain → electoral mandate −1…1 */
  mandate?: Record<string, number>;
  crises?: Record<string, number>;
  ambition?: number;
  computedTick: number;
};

const DOMAIN_ISSUE_MAP: Record<string, string[]> = {
  welfare: ["ISS_WELFARE", "ISS_HOUSING"],
  labor: ["ISS_LABOR"],
  ownership: ["ISS_OWNERSHIP"],
  climate: ["ISS_CLIMATE"],
  liberty: ["ISS_LIBERTY", "ISS_POLICING"],
  immigration: ["ISS_IMMIGRATION"],
  defense: ["ISS_DEFENSE"],
  reform: ["ISS_REFORM", "ISS_EXEC"],
  foreign: ["ISS_CONCORD", "ISS_VASKARA"],
};

function deriveArchetype(input: GoverningAgendaInputs): GoverningArchetype {
  const crisisMax = Math.max(0, ...Object.values(input.crises ?? { _: 0 }));
  if (crisisMax >= 0.55) return "crisis_manager";
  const ambition = input.ambition ?? 0.5;
  const econ = input.ideology.economic ?? 0;
  if (ambition >= 0.75 && Math.abs(econ) >= 0.45) return "ideologue";
  if (ambition >= 0.65) return "reformist";
  return "consolidator";
}

function addMass(
  masses: Map<string, { raise: number; lower: number }>,
  domain: string,
  direction: "raise" | "lower",
  weight: number,
) {
  if (!(weight > 0) || !domain) return;
  const cur = masses.get(domain) ?? { raise: 0, lower: 0 };
  cur[direction] += weight;
  masses.set(domain, cur);
}

/**
 * Pure governing agenda. Heavier of raise/lower wins per domain; top items kept.
 */
export function computeGoverningAgenda(input: GoverningAgendaInputs): GoverningAgenda {
  const archetype = deriveArchetype(input);
  const masses = new Map<string, { raise: number; lower: number }>();

  const econ = input.ideology.economic ?? 0;
  const social = input.ideology.social ?? 0;
  const green = input.ideology.green ?? 0;
  const authority = input.ideology.authority ?? 0;

  // Ideology masses (AHD-style competing raise/lower)
  if (econ > 0.15) {
    addMass(masses, "welfare", "raise", Math.abs(econ) * 0.9);
    addMass(masses, "labor", "raise", Math.abs(econ) * 0.7);
  } else if (econ < -0.15) {
    addMass(masses, "welfare", "lower", Math.abs(econ) * 0.85);
    addMass(masses, "ownership", "raise", Math.abs(econ) * 0.5); // private ownership lean
  }
  if (social > 0.2) addMass(masses, "liberty", "raise", Math.abs(social) * 0.6);
  if (social < -0.2) addMass(masses, "liberty", "lower", Math.abs(social) * 0.5);
  if (green > 0.15) addMass(masses, "climate", "raise", Math.abs(green) * 0.85);
  if (green < -0.15) addMass(masses, "climate", "lower", Math.abs(green) * 0.6);
  if (authority > 0.25) addMass(masses, "defense", "raise", Math.abs(authority) * 0.55);
  if (authority < -0.2) addMass(masses, "reform", "raise", Math.abs(authority) * 0.45);

  for (const [domain, pressure] of Object.entries(input.conditions ?? {})) {
    if (!Number.isFinite(pressure) || pressure === 0) continue;
    addMass(masses, domain, pressure > 0 ? "raise" : "lower", Math.abs(pressure));
  }
  for (const [domain, m] of Object.entries(input.mandate ?? {})) {
    if (!Number.isFinite(m) || m === 0) continue;
    addMass(masses, domain, m > 0 ? "raise" : "lower", Math.abs(m) * 1.1);
  }
  for (const [domain, sev] of Object.entries(input.crises ?? {})) {
    if (!(sev > 0)) continue;
    addMass(masses, domain, "raise", sev * 1.4);
  }

  const items: GoverningAgendaItem[] = [];
  for (const [domain, m] of masses) {
    const direction: AgendaDirection =
      m.raise === m.lower ? "hold" : m.raise > m.lower ? "raise" : "lower";
    const priority = Math.min(1, Math.max(m.raise, m.lower));
    if (priority < 0.12 || direction === "hold") continue;
    items.push({
      domain,
      direction,
      priority: Number(priority.toFixed(3)),
      crisis: (input.crises?.[domain] ?? 0) >= 0.4,
    });
  }
  items.sort((a, b) => b.priority - a.priority || a.domain.localeCompare(b.domain));
  const top = items.slice(0, 6);

  // Archetype tweaks
  if (archetype === "consolidator") {
    for (const it of top) it.priority = Number((it.priority * 0.85).toFixed(3));
  } else if (archetype === "reformist") {
    for (const it of top) if (it.direction === "raise") it.priority = Number(Math.min(1, it.priority * 1.1).toFixed(3));
  }

  const issueIds = [
    ...new Set(top.flatMap((it) => DOMAIN_ISSUE_MAP[it.domain] ?? [])),
  ];

  return {
    items: top,
    archetype,
    computedTick: input.computedTick,
    issueIds,
  };
}

/** Whether a bill/issue aligns with agenda (for sponsorship bias). */
export function agendaAlignmentScore(
  agenda: GoverningAgenda | null | undefined,
  issueIds: readonly string[],
): number {
  if (!agenda?.issueIds?.length || !issueIds.length) return 0;
  const set = new Set(agenda.issueIds);
  let hits = 0;
  for (const id of issueIds) if (set.has(id)) hits += 1;
  return hits / Math.max(1, agenda.issueIds.length);
}
